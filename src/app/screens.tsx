import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Shown while the app reads the session and the account's data. */
export function Splash({ label = "Loading…" }: { label?: string }) {
  return (
    <main className="flex min-h-svh items-center justify-center gap-2 bg-background text-q-body-sm-regular text-q-text-secondary">
      <Loader2 className="size-4 animate-spin" /> {label}
    </main>
  )
}

export function ErrorScreen({ message, onRetry, onLogout }: { message: string; onRetry?: () => void; onLogout?: () => Promise<void> }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <p className="text-q-body-sm-medium text-foreground">Something went wrong</p>
        <p className="text-q-body-sm-regular text-q-text-secondary">{message}</p>
        <Button variant="outline" onClick={onRetry ?? (() => window.location.reload())}>
          Try again
        </Button>
        {onLogout && <Button variant="outline" onClick={onLogout}>Log out</Button>}
      </div>
    </main>
  )
}
