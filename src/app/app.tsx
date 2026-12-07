import { useEffect, useState } from "react"

import { ReferenceLibrary } from "./reference-library"
import { SignIn } from "@/auth/sign-in"
import { signOut, useAuth } from "@/auth/use-auth"
import { StudioTemplate } from "@/layouts/studio"
import { errorText } from "@/lib/api"
import { startSync, stopSync } from "@/lib/studio/sync"

import { ErrorScreen, Splash } from "./screens"

type Load = { userId: string; state: "loading" | "ready" } | { userId: string; state: "error"; message: string }

/** Signed out → sign-in page. Signed in → load the account's data, then the studio. */
export function App() {
  const ready = useAuth((s) => s.ready)
  const userId = useAuth((s) => s.session?.user.id ?? null)
  const [load, setLoad] = useState<Load | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!userId) {
      stopSync()
      return
    }
    let alive = true
    setLoad({ userId, state: "loading" })
    startSync(userId)
      .then(() => alive && setLoad({ userId, state: "ready" }))
      .catch((caught: unknown) => alive && setLoad({ userId, state: "error", message: errorText(caught) }))
    return () => {
      alive = false
      stopSync()
    }
  }, [userId, attempt])

  if (!ready) return <Splash />
  if (!userId) return <SignIn />
  if (!load || load.userId !== userId || load.state === "loading") return <Splash label="Loading your studio…" />
  if (load.state === "error") return <ErrorScreen message={load.message} onLogout={async () => {
    try {
      await signOut()
    } catch (error) {
      setLoad({ userId, state: "error", message: errorText(error) })
    }
  }} onRetry={() => setAttempt((n) => n + 1)} />
  if (window.location.pathname === "/references") return <ReferenceLibrary key={userId} />
  return <StudioTemplate key={userId} />
}
