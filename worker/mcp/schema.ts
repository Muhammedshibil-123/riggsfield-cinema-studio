/** The JSON Schema subset the tools use, plus a validator for it. */
export type JsonSchema =
  | { type: "string"; description?: string; enum?: readonly string[]; minLength?: number; maxLength?: number; format?: "uuid" }
  | { type: "number" | "integer"; description?: string; minimum?: number; maximum?: number }
  | { type: "boolean"; description?: string }
  | { type: "null" }
  | { type: "array"; description?: string; items: JsonSchema; minItems?: number; maxItems?: number }
  | {
      type: "object"
      description?: string
      properties: Record<string, JsonSchema>
      required?: readonly string[]
      additionalProperties?: boolean | JsonSchema
    }
  | { anyOf: readonly JsonSchema[]; description?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class ValidationError extends Error {}

export function validate(schema: JsonSchema, value: unknown, path = "arguments"): void {
  if ("anyOf" in schema) {
    const errors: string[] = []
    for (const option of schema.anyOf) {
      try {
        validate(option, value, path)
        return
      } catch (caught) {
        errors.push((caught as Error).message)
      }
    }
    throw new ValidationError(errors[0] ?? `${path} is invalid`)
  }
  switch (schema.type) {
    case "null":
      if (value !== null) throw new ValidationError(`${path} must be null`)
      return
    case "string":
      if (typeof value !== "string") throw new ValidationError(`${path} must be a string`)
      if (schema.enum && !schema.enum.includes(value))
        throw new ValidationError(`${path} must be one of: ${schema.enum.join(", ")}`)
      if (schema.minLength !== undefined && value.length < schema.minLength)
        throw new ValidationError(`${path} is too short`)
      if (schema.maxLength !== undefined && value.length > schema.maxLength)
        throw new ValidationError(`${path} is too long (max ${schema.maxLength})`)
      if (schema.format === "uuid" && !UUID.test(value))
        throw new ValidationError(`${path} must be an id (uuid)`)
      return
    case "number":
    case "integer":
      if (typeof value !== "number" || !Number.isFinite(value))
        throw new ValidationError(`${path} must be a number`)
      if (schema.type === "integer" && !Number.isInteger(value))
        throw new ValidationError(`${path} must be a whole number`)
      if (schema.minimum !== undefined && value < schema.minimum)
        throw new ValidationError(`${path} must be at least ${schema.minimum}`)
      if (schema.maximum !== undefined && value > schema.maximum)
        throw new ValidationError(`${path} must be at most ${schema.maximum}`)
      return
    case "boolean":
      if (typeof value !== "boolean") throw new ValidationError(`${path} must be true or false`)
      return
    case "array":
      if (!Array.isArray(value)) throw new ValidationError(`${path} must be a list`)
      if (schema.minItems !== undefined && value.length < schema.minItems)
        throw new ValidationError(`${path} needs at least ${schema.minItems} item(s)`)
      if (schema.maxItems !== undefined && value.length > schema.maxItems)
        throw new ValidationError(`${path} allows at most ${schema.maxItems} items`)
      value.forEach((item, i) => validate(schema.items, item, `${path}[${i}]`))
      return
    case "object": {
      if (value === null || typeof value !== "object" || Array.isArray(value))
        throw new ValidationError(`${path} must be an object`)
      const record = value as Record<string, unknown>
      for (const key of schema.required ?? [])
        if (record[key] === undefined) throw new ValidationError(`${path}.${key} is required`)
      for (const [key, item] of Object.entries(record)) {
        if (item === undefined) continue
        const property = schema.properties[key]
        if (property) validate(property, item, `${path}.${key}`)
        else if (schema.additionalProperties === false)
          throw new ValidationError(`${path}.${key} is not a known field`)
        else if (typeof schema.additionalProperties === "object")
          validate(schema.additionalProperties, item, `${path}.${key}`)
      }
      return
    }
  }
}

/* Small builders keep tool definitions readable. */
export const s = {
  string: (description: string, extra: Partial<Extract<JsonSchema, { type: "string" }>> = {}): JsonSchema => ({
    type: "string",
    description,
    ...extra,
  }),
  id: (description: string): JsonSchema => ({ type: "string", format: "uuid", description }),
  nullableId: (description: string): JsonSchema => ({
    anyOf: [{ type: "string", format: "uuid" }, { type: "null" }],
    description,
  }),
  int: (description: string, minimum?: number, maximum?: number): JsonSchema => ({
    type: "integer",
    description,
    ...(minimum !== undefined ? { minimum } : {}),
    ...(maximum !== undefined ? { maximum } : {}),
  }),
  number: (description: string, minimum?: number, maximum?: number): JsonSchema => ({
    type: "number",
    description,
    ...(minimum !== undefined ? { minimum } : {}),
    ...(maximum !== undefined ? { maximum } : {}),
  }),
  bool: (description: string): JsonSchema => ({ type: "boolean", description }),
  enum: (description: string, values: readonly string[]): JsonSchema => ({ type: "string", enum: values, description }),
  ids: (description: string): JsonSchema => ({
    type: "array",
    items: { type: "string", format: "uuid" },
    minItems: 1,
    maxItems: 100,
    description,
  }),
  object: (
    properties: Record<string, JsonSchema>,
    required: readonly string[] = [],
    description?: string
  ): JsonSchema => ({
    type: "object",
    properties,
    required,
    additionalProperties: false,
    ...(description ? { description } : {}),
  }),
}
