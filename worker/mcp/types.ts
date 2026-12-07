import type { JsonSchema } from "./schema"

export type ToolContext = {
  env: Env
  userId: string
  /** Website address, for links in answers. */
  origin: string
}

export type ToolAnnotations = {
  title?: string
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

export type Tool = {
  name: string
  title: string
  description: string
  inputSchema: Extract<JsonSchema, { type: "object" }>
  annotations: ToolAnnotations
  run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<unknown>
}

export function defineTool<A extends Record<string, unknown>>(tool: {
  name: string
  title: string
  description: string
  inputSchema: JsonSchema
  annotations?: ToolAnnotations
  run: (ctx: ToolContext, args: A) => Promise<unknown>
}): Tool {
  if (!("type" in tool.inputSchema) || tool.inputSchema.type !== "object")
    throw new Error(`Tool ${tool.name} needs an object schema`)
  return {
    ...tool,
    inputSchema: tool.inputSchema,
    annotations: { title: tool.title, ...tool.annotations },
    run: tool.run as Tool["run"],
  }
}
