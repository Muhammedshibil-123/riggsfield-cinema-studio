import { fileURLToPath, URL } from "node:url"

import { cloudflare } from "@cloudflare/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

import { syncModels, watchModels } from "./scripts/sync-models.mjs"

/** Keeps shared/catalog/models.generated.ts in step with the model files. */
function modelCatalog(): Plugin {
  return {
    name: "model-catalog",
    buildStart() {
      syncModels()
    },
    configureServer() {
      watchModels()
    },
  }
}

export default defineConfig({
  plugins: [modelCatalog(), react(), tailwindcss(), cloudflare()],
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
})
