import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { KeyRound } from "lucide-react"

import { PROVIDERS, type KeyHints, type KeyStatus, type Provider } from "@shared/api"

import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/api"

export type { KeyStatus }

type KeysResponse = { status: KeyStatus; hints: KeyHints }

export function getKeyStatus(): Promise<KeysResponse> {
  return api<KeysResponse>("/api/keys")
}

const INFO: Record<Provider, { title: string; site: string; href: string; note?: string }> = {
  higgsfield: {
    title: "Higgsfield API key",
    site: "open.higgsfield.ai",
    href: "https://open.higgsfield.ai/api-keys",
  },
  vivix: {
    title: "Vivix API key",
    site: "platform.vivix.ai",
    href: "https://platform.vivix.ai/",
  },
  google: {
    title: "Google AI Studio API key",
    site: "aistudio.google.com",
    href: "https://aistudio.google.com/api-keys",
    note: "Gemini Omni video and Nano Banana Pro need billing set up on the key's project; the free tier does not include them.",
  },
}

/**
 * API key dialog with one section per provider. Keys are saved in the account,
 * encrypted on the server; the website only learns whether a key is set and
 * its last characters.
 */
export function KeyDialog({
  open,
  onOpenChange,
  status,
  onStatusChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: KeyStatus
  onStatusChange: (status: KeyStatus) => void
}) {
  const [hints, setHints] = useState<KeyHints>({})

  useEffect(() => {
    if (!open) return
    void getKeyStatus()
      .then((res) => {
        setHints(res.hints)
        onStatusChange(res.status)
      })
      .catch(() => {})
  }, [open, onStatusChange])

  const apply = (res: KeysResponse) => {
    setHints(res.hints)
    onStatusChange(res.status)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>
            <KeyRound className="mr-2 size-5 shrink-0 text-q-icon-secondary" /> API keys
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-5">
            <p className="text-q-body-sm-regular text-q-text-secondary">
              Saved once in your account, encrypted, and used on any device you sign in on. A key is only
              ever sent to its own provider. Vivix models use the Vivix key, Google models use the Google
              key, and all other models use the Higgsfield key.
            </p>
            {PROVIDERS.map((provider) => (
              <KeySection
                key={provider}
                provider={provider}
                configured={status[provider]}
                hint={hints[provider]}
                onSaved={apply}
              />
            ))}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

function KeySection({
  provider,
  configured,
  hint,
  onSaved,
}: {
  provider: Provider
  configured: boolean
  hint?: string
  onSaved: (res: KeysResponse) => void
}) {
  const info = INFO[provider]
  const [apiKey, setApiKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onSaved(await api<KeysResponse>(`/api/keys/${provider}`, { method: "PUT", json: { apiKey } }))
      setApiKey("")
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    setBusy(true)
    setError(null)
    try {
      onSaved(await api<KeysResponse>(`/api/keys/${provider}`, { method: "DELETE" }))
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border border-q-border-default p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-q-body-sm-medium">{info.title}</span>
        <span
          className={
            configured
              ? "text-q-caption-sm-medium text-primary"
              : "text-q-caption-sm-regular text-q-text-secondary"
          }
        >
          {configured ? `Saved${hint ? ` (…${hint})` : ""}` : "Not set"}
        </span>
      </div>
      <p className="text-q-caption-sm-regular text-q-text-secondary">
        Copy it from{" "}
        <a href={info.href} target="_blank" rel="noreferrer" className="text-q-text-link underline">
          {info.site}
        </a>{" "}
        and paste it as-is.{info.note ? ` ${info.note}` : ""}
      </p>
      <Input
        type="password"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        placeholder={configured ? "Paste a new key to replace it" : "Paste your API key"}
        aria-label={info.title}
        autoComplete="off"
        spellCheck={false}
        invalid={error != null}
      />
      {error ? <p className="text-q-caption-sm-regular text-q-state-error-fg">{error}</p> : null}
      <div className="flex items-center justify-end gap-3">
        {configured ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void clear()}
            className="text-q-caption-sm-medium text-q-text-secondary hover:text-q-text-primary disabled:opacity-50"
          >
            Remove
          </button>
        ) : null}
        <Button type="submit" size="sm" disabled={busy || !apiKey.trim()}>
          {configured ? "Replace" : "Save"}
        </Button>
      </div>
    </form>
  )
}
