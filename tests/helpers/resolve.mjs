import { registerHooks } from "node:module"

/* Lets Node load the project's TypeScript the way Vite does: extensionless
   imports, folder index files and the `@shared/` alias. Import this first. */
const sharedRoot = new URL("../../shared/", import.meta.url).href

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@shared/")) specifier = sharedRoot + specifier.slice("@shared/".length)
    const relative = specifier.startsWith(".") || specifier.startsWith("file:")
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (!relative) throw error
      if (error.code === "ERR_UNSUPPORTED_DIR_IMPORT") return nextResolve(`${specifier}/index.ts`, context)
      if (error.code === "ERR_MODULE_NOT_FOUND") return nextResolve(`${specifier}.ts`, context)
      throw error
    }
  },
})
