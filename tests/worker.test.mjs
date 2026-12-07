import "./helpers/resolve.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { encryptText, decryptText, randomToken, sha256Hex } = await import("../worker/lib/crypto.ts");
const { validate, ValidationError } = await import("../worker/mcp/schema.ts");
const { handleMcp } = await import("../worker/mcp/server.ts");
const { TOOLS } = await import("../worker/mcp/tools/index.ts");
const { createHiggsfieldClient } = await import("../worker/providers/higgsfield.ts");

const SECRET = "x".repeat(40);

test("API keys round-trip and are bound to their user and provider", async () => {
  const sealed = await encryptText(SECRET, "hf_secret_key", "user-1:higgsfield");
  assert.ok(!sealed.ciphertext.includes("hf_secret_key"));
  assert.equal(await decryptText(SECRET, sealed.ciphertext, sealed.iv, "user-1:higgsfield"), "hf_secret_key");
  await assert.rejects(() => decryptText(SECRET, sealed.ciphertext, sealed.iv, "user-2:higgsfield"));
  await assert.rejects(() => decryptText(SECRET, sealed.ciphertext, sealed.iv, "user-1:vivix"));
  await assert.rejects(() => encryptText("short", "x", "c"), /KEYS_ENCRYPTION_SECRET/);
});

test("connector tokens are random and only their hash is comparable", async () => {
  const a = randomToken("stc_");
  const b = randomToken("stc_");
  assert.match(a, /^stc_/);
  assert.notEqual(a, b);
  assert.equal(await sha256Hex(a), await sha256Hex(a));
  assert.match(await sha256Hex(a), /^[0-9a-f]{64}$/);
});

test("tool arguments are validated against their schemas", () => {
  const schema = {
    type: "object",
    properties: { name: { type: "string", minLength: 1 }, count: { type: "integer", minimum: 1, maximum: 4 } },
    required: ["name"],
    additionalProperties: false,
  };
  validate(schema, { name: "Ads", count: 2 });
  assert.throws(() => validate(schema, {}), ValidationError);
  assert.throws(() => validate(schema, { name: "Ads", count: 9 }), ValidationError);
  assert.throws(() => validate(schema, { name: "Ads", extra: true }), ValidationError);
});

function rpc(method, params, id = 1) {
  return new Request("https://studio.example/mcp/t", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
}
const ctx = { env: {}, userId: "00000000-0000-4000-8000-000000000000", origin: "https://studio.example" };

test("MCP server initializes and lists every tool with a schema", async () => {
  const init = await (await handleMcp(rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }), ctx)).json();
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.ok(init.result.capabilities.tools);
  const list = await (await handleMcp(rpc("tools/list", {}), ctx)).json();
  const names = list.result.tools.map((t) => t.name);
  assert.equal(names.length, TOOLS.length);
  for (const name of ["generate", "check_generations", "create_folder", "move_folder", "set_model_defaults", "update_preferences", "list_models"])
    assert.ok(names.includes(name), `missing tool ${name}`);
  for (const tool of list.result.tools) assert.equal(tool.inputSchema.type, "object");
});

test("MCP answers unknown methods and tools with errors, not crashes", async () => {
  const unknown = await (await handleMcp(rpc("nope/nothing", {}), ctx)).json();
  assert.equal(unknown.error.code, -32601);
  const badTool = await (await handleMcp(rpc("tools/call", { name: "does_not_exist", arguments: {} }), ctx)).json();
  assert.ok(badTool.error || badTool.result?.isError);
  const get = await handleMcp(new Request("https://studio.example/mcp/t", { method: "GET" }), ctx);
  assert.equal(get.status, 405);
});

test("model tools work without the database", async () => {
  const res = await (await handleMcp(rpc("tools/call", { name: "list_models", arguments: {} }), ctx)).json();
  assert.ok(!res.result.isError, JSON.stringify(res.result));
  assert.match(res.result.content[0].text, /vivix-w1\.2/);
});

test("Higgsfield uploads reject unsupported files before calling the provider", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const client = createHiggsfieldClient("test_key", "https://api.higgsfield.ai");
  for (const type of ["image/svg+xml", "text/html", ""]) await assert.rejects(() => client.createUpload(type), /Unsupported file type/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("story reference uploads and continuity tools are discoverable with their intended visibility", async () => {
  const res = await (await handleMcp(rpc("tools/list", {}), ctx)).json();
  const tools = Object.fromEntries(res.result.tools.map(tool => [tool.name, tool]));
  assert.deepEqual(tools.upload_story_reference._meta.ui.visibility, ["app"]);
  assert.ok(tools.list_story_references._meta.ui.resourceUri);
  assert.ok(tools.capture_last_frame._meta.ui.resourceUri);
  assert.ok(tools.generate.inputSchema.properties.reference_ids);
  assert.ok(tools.generate.inputSchema.properties.start_frame_id);
  const invalid = await (await handleMcp(rpc("tools/call", {name:"generate", arguments:{model_id:"test", reference_ids:["invalid"]}}),ctx)).json();
  assert.equal(invalid.result.isError,true);
});
