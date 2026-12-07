import { useCallback, useEffect, useState } from "react"
import { Check, Copy, Loader2, Plug } from "lucide-react"

import type { McpTokenCreated } from "@shared/api"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api, errorText } from "@/lib/api"
import { supabase } from "@/lib/supabase"

type TokenRow = { id: string; name: string; created_at: string; last_used_at: string | null }

/**
 * MCP connector tokens. Each token is secret: whoever has it can
 * use this account's keys from Claude, so it is shown once and can be revoked.
 */
export function ConnectorSettings() {
  const [tokens, setTokens] = useState<TokenRow[] | null>(null)
  const [name, setName] = useState("Claude")
  const [created, setCreated] = useState<McpTokenCreated | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error: failed } = await supabase()
      .from("mcp_tokens")
      .select("id, name, created_at, last_used_at")
      .order("created_at", { ascending: false })
    if (failed) setError(failed.message)
    else setTokens(data as TokenRow[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      setCreated(await api<McpTokenCreated>("/api/mcp-tokens", { json: { name } }))
      await load()
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    setError(null)
    const { error: failed } = await supabase().from("mcp_tokens").delete().eq("id", id)
    if (failed) setError(failed.message)
    if (created?.id === id) setCreated(null)
    await load()
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setError("Could not copy. Select the token and copy it by hand.")
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-q-body-sm-medium">
          <Plug className="size-4" /> MCP connector
        </span>
        <span className="text-q-caption-sm-regular text-q-text-secondary">
          Connect to {window.location.origin}/mcp in a client that supports an Authorization header. Set it to Bearer followed by a space and your token. The client can spend provider credits and manage your library and settings.
        </span>
      </div>

      {created ? (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <span className="text-q-caption-sm-medium">
            Copy this token now. It is shown only once and works like a password.
          </span>
          <div className="flex items-center gap-2">
            <Input readOnly value={created.token} aria-label="Connector token" onFocus={(e) => e.target.select()} />
            <Button size="icon" variant="outline" aria-label="Copy token" onClick={() => void copy(created.token)}>
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Input
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          aria-label="Connector name"
          placeholder="Name, e.g. Claude phone"
        />
        <Button size="lg" disabled={busy} onClick={() => void create()}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          New token
        </Button>
      </div>

      {tokens && tokens.length > 0 ? (
        <ul className="flex flex-col divide-y divide-white/5 rounded-lg border border-q-border-default">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-q-body-sm-medium">{t.name}</span>
                <span className="text-q-caption-sm-regular text-q-text-secondary">
                  Made {new Date(t.created_at).toLocaleDateString()} ·{" "}
                  {t.last_used_at ? `last used ${new Date(t.last_used_at).toLocaleDateString()}` : "not used yet"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void revoke(t.id)}
                className="text-q-caption-sm-medium text-q-text-secondary hover:text-q-state-error-fg"
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? <p className="text-q-caption-sm-regular text-q-state-error-fg">{error}</p> : null}
    </section>
  )
}
