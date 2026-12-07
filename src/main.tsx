import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./styles/fonts.css"
import "./styles/globals.css"

import { App } from "@/app/app"
import { ErrorScreen, Splash } from "@/app/screens"
import { watchAuth } from "@/auth/use-auth"
import { errorText } from "@/lib/api"
import { startLocalMedia } from "@/lib/local-media"
import { initSupabase } from "@/lib/supabase"

const root = createRoot(document.getElementById("root")!)
root.render(<Splash />)

async function boot() {
  try {
    await Promise.all([initSupabase(), startLocalMedia()])
    watchAuth()
    root.render(
      <StrictMode>
        <App />
      </StrictMode>
    )
  } catch (caught) {
    root.render(<ErrorScreen message={errorText(caught)} />)
  }
}

void boot()
