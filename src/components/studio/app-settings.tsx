import { useState } from "react"
import { LogOut, Settings } from "lucide-react"

import { toast } from "./toaster"
import { errorText } from "@/lib/api"
import { signOut, useAuth } from "@/auth/use-auth"
import { ConnectorSettings } from "@/components/studio/connector-settings"

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DEFAULT_INR_PER_USD,
  formatMoney,
  usePreferences,
  type Currency,
} from "@/lib/studio/preferences"

/** Floating gear in the bottom-right corner: app-wide preferences. */
export function AppSettingsButton({ compact = false }: { compact?: boolean }) {
  const currency = usePreferences((s) => s.currency)
  const inrPerUsd = usePreferences((s) => s.inrPerUsd)
  const setCurrency = usePreferences((s) => s.setCurrency)
  const setInrPerUsd = usePreferences((s) => s.setInrPerUsd)
  const [rateDraft, setRateDraft] = useState("")
  const email = useAuth((s) => s.session?.user.email)

  return (
    <Dialog onOpenChange={(open) => open && setRateDraft(String(inrPerUsd))}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label="Settings"
            title="Settings"
            className={`${compact ? "shrink-0" : "fixed right-4 bottom-4 z-40"} flex size-11 items-center justify-center rounded-full border border-white/10 bg-sidebar text-muted-foreground shadow-lg transition-colors hover:bg-white/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
          >
            <Settings className="size-5" />
          </button>
        }
      />
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Saved in your account, on every device.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-q-body-sm-medium">Account</span>
                <span className="truncate text-q-caption-sm-regular text-q-text-secondary">
                  {email ?? "Signed in"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void signOut().catch((error) => toast(errorText(error)))}
                className="flex items-center gap-1.5 text-q-caption-sm-medium text-q-text-secondary hover:text-foreground"
              >
                <LogOut className="size-4" /> Sign out
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-q-body-sm-medium">Currency</span>
                <span className="text-q-caption-sm-regular text-q-text-secondary">
                  Used for cost estimates on Generate.
                </span>
              </div>
              <Tabs
                variant="segmented"
                shape="pill"
                value={currency}
                onValueChange={(v) => setCurrency(v as Currency)}
              >
                <TabsList>
                  <TabsTrigger value="INR">₹ INR</TabsTrigger>
                  <TabsTrigger value="USD">$ USD</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <label className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-q-body-sm-medium">Exchange rate</span>
                <span className="text-q-caption-sm-regular text-q-text-secondary">
                  Rupees per 1 US dollar.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-q-body-sm-medium text-q-text-secondary">
                  ₹
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="0.01"
                  className="w-24"
                  aria-label="Rupees per US dollar"
                  value={rateDraft}
                  onChange={(e) => {
                    setRateDraft(e.target.value)
                    const next = Number(e.target.value)
                    if (Number.isFinite(next) && next > 0) setInrPerUsd(next)
                  }}
                  onBlur={() => setRateDraft(String(inrPerUsd))}
                />
              </div>
            </label>
            <button
              type="button"
              className="self-start text-q-caption-sm-medium text-q-text-secondary underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => {
                setInrPerUsd(DEFAULT_INR_PER_USD)
                setRateDraft(String(DEFAULT_INR_PER_USD))
              }}
            >
              Reset to ₹{DEFAULT_INR_PER_USD}
            </button>

            <p className="rounded-lg bg-white/5 p-3 text-q-caption-sm-regular text-q-text-secondary">
              Higgsfield costs use its list prices; “from” means the cheapest
              mode, so higher resolutions can cost more. Vivix uses the Mini
              pack ($9.90 for 3,300 credits) at its credits per second for
              each speed. {formatMoney(1, "USD", inrPerUsd)} ={" "}
              {formatMoney(1, "INR", inrPerUsd)}.
            </p>

            <a href="/references" className="block underline">Characters, props and reference uploads</a>
            <ConnectorSettings />
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
