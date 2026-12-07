import { useState } from "react"
import type { FormEvent } from "react"
import { Loader2, Mail } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { errorText } from "@/lib/api"

import { APP_NAME } from "@shared/branding"
import { signInWithEmail, signInWithGoogle } from "./use-auth"

/** Sign-in page: Google, or a one-time link sent by email. */
export function SignIn() {
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState<"google" | "email" | null>(null)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const google = async () => {
    setBusy("google")
    setError(null)
    try {
      await signInWithGoogle()
    } catch (caught) {
      setError(errorText(caught))
      setBusy(null)
    }
  }

  const sendLink = async (event: FormEvent) => {
    event.preventDefault()
    setBusy("email")
    setError(null)
    try {
      await signInWithEmail(email)
      setSent(true)
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(null)
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-white/10 bg-sidebar p-6 shadow-xl">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-2xl font-semibold text-foreground">{APP_NAME}</h1>
          <a className="text-sm underline" href="/privacy.html">Privacy and storage</a>
          <p className="text-q-body-sm-regular text-q-text-secondary">
            Sign in to make images and videos with your own Higgsfield, Vivix and Google keys.
            Your folders, history and settings follow you to every device.
          </p>
        </div>

        <Button size="lg" className="h-10" disabled={busy !== null} onClick={() => void google()}>
          {busy === "google" ? <Loader2 className="animate-spin" /> : <GoogleMark />}
          Continue with Google
        </Button>

        <div className="flex items-center gap-3 text-q-caption-sm-regular text-q-text-secondary">
          <span className="h-px flex-1 bg-white/10" />
          or
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {sent ? (
          <p className="rounded-lg bg-white/5 p-3 text-q-body-sm-regular text-q-text-secondary">
            Check <span className="text-foreground">{email.trim()}</span> for a sign-in link. Open it on
            this device.
          </p>
        ) : (
          <form onSubmit={sendLink} className="flex flex-col gap-2">
            <Input
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              aria-label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              size="lg"
              className="h-10"
              disabled={busy !== null || !email.trim()}
            >
              {busy === "email" ? <Loader2 className="animate-spin" /> : <Mail />}
              Email me a sign-in link
            </Button>
          </form>
        )}

        {error ? <p className="text-q-caption-sm-regular text-q-state-error-fg">{error}</p> : null}
      </div>
    </main>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        fill="#4285F4"
        d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8Z"
      />
      <path
        fill="#34A853"
        d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z"
      />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9l3.7-2.8Z" />
      <path
        fill="#EA4335"
        d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z"
      />
    </svg>
  )
}
