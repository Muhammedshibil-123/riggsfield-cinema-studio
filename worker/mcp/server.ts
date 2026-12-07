import { APP_NAME } from "../../shared/branding"
/**
 * MCP server over Streamable HTTP, stateless: every POST carries one JSON-RPC
 * message (or a batch) and gets a plain JSON answer. No sessions, no SSE, so
 * it runs on a free Worker with almost no CPU.
 */
import { errorMessage, HttpError } from "../lib/errors"
import { PREVIEW_TOOLS, preview, previewHtml, previewMeta, previewResourceDomains } from "./preview"
import { ValidationError, validate } from "./schema"
import { TOOLS, TOOLS_BY_NAME } from "./tools"
import type { ToolContext } from "./types"

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]
const SERVER_INFO = { name: "riggsfield-cinema-studio", title: APP_NAME, version: "1.0.0" }
const INSTRUCTIONS = `Controls ${APP_NAME}: create images and videos with their own saved API keys, organise results in projects and folders, and change settings.
- For a story or multi-shot film, break the script into shots, identify recurring cast, props and settings, then list_story_references. Generate missing character sheets and prop/location stills first, wait for completion and save_story_reference. Use the same saved reference_ids on each relevant shot. Offer the upload_page for user artwork. For continuity use capture_last_frame on the prior result and look up the saved frame by name, or use a supplied last frame or prepare a shot image using the saved sheets. Estimate the costs before a batch.
- generate returns at once and shows a live card in the chat that turns into the image or video when it is ready; do not poll for the user. Call check_generations only when you need the status or result links yourself. get_generation shows an earlier result as a card again.
- Each generation costs money on the user's provider account. Confirm before many or expensive runs (estimate_cost helps).
- Ask before delete_generations_forever or delete_folder.
- API keys are added on the website only.`

type JsonRpcRequest = {
  jsonrpc: "2.0"
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } }

const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601

export async function handleMcp(request: Request, ctx: ToolContext): Promise<Response> {
  if (request.method === "GET" || request.method === "DELETE")
    return new Response(null, { status: 405, headers: { Allow: "POST" } })
  if (request.method !== "POST") return new Response(null, { status: 405 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json(rpcError(null, PARSE_ERROR, "Body must be JSON."), 400)
  }

  const messages = Array.isArray(body) ? body : [body]
  const answers: JsonRpcResponse[] = []
  for (const message of messages) {
    const answer = await handleMessage(message, ctx)
    if (answer) answers.push(answer)
  }
  if (!answers.length) return new Response(null, { status: 202 })
  return json(Array.isArray(body) ? answers : answers[0])
}

async function handleMessage(message: unknown, ctx: ToolContext): Promise<JsonRpcResponse | null> {
  if (!isRequest(message)) return rpcError(null, INVALID_REQUEST, "Not a JSON-RPC 2.0 message.")
  // Notifications and client answers to server requests need no reply.
  if (message.id === undefined || typeof message.method !== "string") return null
  const id = message.id

  switch (message.method) {
    case "initialize": {
      const asked = message.params?.protocolVersion
      const protocolVersion =
        typeof asked === "string" && SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0]
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { resources: {}, tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      }
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} }
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOLS.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: tool.annotations,
            ...(tool.name === "upload_story_reference" ? { _meta: { ui: { visibility: ["app"] } } } : {}),
            ...(PREVIEW_TOOLS.has(tool.name) ? { _meta: previewMeta } : {}),
          })),
        },
      }
    case "tools/call":
      return { jsonrpc: "2.0", id, result: await callTool(message.params, ctx) }
    case "resources/list":
      return { jsonrpc: "2.0", id, result: { resources: [preview] } }
    case "resources/read":
      if (message.params?.uri !== preview.uri) return rpcError(id, -32002, "Unknown resource.")
      return {
        jsonrpc: "2.0",
        id,
        result: {
          contents: [
            {
              uri: preview.uri,
              mimeType: preview.mimeType,
              text: previewHtml,
              _meta: { ui: { csp: { resourceDomains: previewResourceDomains }, prefersBorder: false } },
            },
          ],
        },
      }
    case "resources/templates/list":
      return { jsonrpc: "2.0", id, result: { resourceTemplates: [] } }
    case "prompts/list":
      return { jsonrpc: "2.0", id, result: { prompts: [] } }
    default:
      return rpcError(id, METHOD_NOT_FOUND, `Unknown method ${message.method}`)
  }
}

async function callTool(params: Record<string, unknown> | undefined, ctx: ToolContext) {
  const name = params?.name
  const tool = typeof name === "string" ? TOOLS_BY_NAME.get(name) : undefined
  if (!tool) return toolError(`Unknown tool ${String(name)}.`)
  const args = (params?.arguments ?? {}) as Record<string, unknown>
  try {
    validate(tool.inputSchema, args)
  } catch (caught) {
    if (caught instanceof ValidationError) return toolError(caught.message)
    throw caught
  }
  try {
    const result = await tool.run(ctx, args)
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      ...(result && typeof result === "object" && !Array.isArray(result)
        ? { structuredContent: result }
        : {}),
    }
  } catch (caught) {
    if (caught instanceof HttpError && caught.status < 500) return toolError(caught.message)
    console.error("[mcp]", tool.name, errorMessage(caught))
    return toolError(
      caught instanceof HttpError ? caught.message : "Something went wrong on the server. Try again."
    )
  }
}

function toolError(message: string) {
  return { content: [{ type: "text", text: message }], isError: true }
}

function rpcError(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } }
}

function isRequest(value: unknown): value is JsonRpcRequest {
  return (
    value !== null &&
    typeof value === "object" &&
    (value as { jsonrpc?: unknown }).jsonrpc === "2.0" &&
    (typeof (value as { method?: unknown }).method === "string" ||
      // A client response to a server request; ignored.
      ("result" in (value as object) || "error" in (value as object)))
  )
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}
