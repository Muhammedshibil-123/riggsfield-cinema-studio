import "./helpers/resolve.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (!specifier.startsWith(".")) throw error;
      if (error.code === "ERR_UNSUPPORTED_DIR_IMPORT") return nextResolve(`${specifier}/index.ts`, context);
      if (error.code === "ERR_MODULE_NOT_FOUND") return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { getModel, parseSettings } = await import("../shared/catalog/index.ts");
const { toPlatform } = await import("../shared/catalog/to-platform.ts");
const { createVivixClient } = await import("../worker/providers/vivix.ts");

const item = (url, role) => ({ id: url, url, role });
function plane(id, text, media = {}, settings = {}) {
  const model = getModel(id);
  return toPlatform({ model: id, prompt: { text }, media, settings: parseSettings(model, settings) });
}

test("Vivix W1.2 maps text, frames and references", () => {
  const t = plane("vivix-w1.2", "a cat", {}, { speed: "Fast", duration: 8 });
  assert.equal(t.path, "vivix-w1.2-fast");
  assert.equal(t.body.duration, 8);
  assert.equal(t.body.prompt, "a cat");
  const f = plane("vivix-w1.2", "go", { start: [item("https://x/a.png", "start")] });
  assert.equal(f.body.first_frame_image, "https://x/a.png");
  const r = plane("vivix-w1.2", "go", { reference: [item("https://x/b.png", "reference")] });
  assert.deepEqual(r.body.ref_images, [{ url: "https://x/b.png" }]);
});

test("new Higgsfield models pick the right endpoint", () => {
  assert.equal(plane("kling-4", "x").path, "kling-video/v4.0/text-to-video");
  assert.equal(plane("kling-4", "x", { start: [item("https://x/a", "start")] }).path, "kling-video/v4.0/image-to-video");
  assert.equal(plane("kling-4-flash", "x", { reference: [item("https://x/a", "reference")] }).path, "kling-video/v4.0-flash/reference-to-video");
  assert.equal(plane("kling-4-edit", "x", { source: [item("https://x/v", "source")] }).path, "kling-video/v4.0/video-edit");
  assert.equal(plane("magi-2", "x").path, "sand/magi-2/text-to-video");
  assert.equal(plane("seedream-5-pro", "x", { reference: [item("https://x/a", "reference")] }).path, "bytedance/seedream/v5.0/pro/edit");
  assert.equal(plane("kling-image-4", "x").path, "kling-image/v4.0/text-to-image");
  assert.equal(plane("genjutsu-swap", "", { source: [item("https://x/v", "source")], reference: [item("https://x/a", "reference")] }).path, "higgsfield/genjutsu/object-swap/v1.0");
  assert.equal(plane("minimax-h3-lite", "x").path, "minimax/h3-lite/text-to-video");
  assert.equal(plane("cinema-studio-4", "x").path, "higgsfield/cinema-studio/4.0");
});

test("Vivix client sends Bearer auth, unwraps job ids and maps statuses", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/v1/videos/jobs")) return new Response(JSON.stringify({ code: 0, data: { results: [{ job_id: "job_1", status: "queued" }] } }));
    return new Response(JSON.stringify({ code: 0, data: { job_id: "job_1", status: "succeeded", video_url: "https://v/out.mp4" } }));
  });
  const c = createVivixClient("k1");
  const q = await c.submit("vivix-w1.2", { prompt: "x", duration: 5 });
  assert.equal(q.requestId, "vivix:job_1");
  assert.equal(calls[0].init.headers.Authorization, "Bearer k1");
  assert.equal(calls[0].url, "https://api.vivix.ai/v1/videos/jobs");
  const s = await c.status(q.requestId);
  assert.equal(s.status, "completed");
  assert.equal(s.video.url, "https://v/out.mp4");
});
