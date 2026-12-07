import { CircleCheck, CircleAlert, X } from "lucide-react"
import { create } from "zustand"

import { cn } from "@/lib/utils"

type Toast = { id: number; message: string; tone: "success" | "error" }

type ToastState = {
  toasts: Toast[]
  show: (message: string, tone?: Toast["tone"]) => void
  dismiss: (id: number) => void
}

let nextId = 1

const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  show: (message, tone = "success") => {
    const id = nextId++
    set({ toasts: [...get().toasts, { id, message, tone }].slice(-3) })
    window.setTimeout(() => get().dismiss(id), 3200)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))

/** Short confirmation in the top-left corner, e.g. "Folder created." */
export function toast(message: string, tone?: Toast["tone"]) {
  useToasts.getState().show(message, tone)
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  const dismiss = useToasts((s) => s.dismiss)
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 left-4 z-[100] flex flex-col gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex animate-in items-center gap-2.5 rounded-xl border border-white/10 bg-popover py-2.5 pr-2 pl-3 text-sm font-medium shadow-xl duration-200 fade-in-0 slide-in-from-top-2"
        >
          {t.tone === "error" ? (
            <CircleAlert className="size-4 text-destructive" />
          ) : (
            <CircleCheck className="size-4 text-primary" />
          )}
          <span className={cn(t.tone === "error" && "text-destructive")}>
            {t.message}
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            className="ml-1 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/8 hover:text-foreground"
            onClick={() => dismiss(t.id)}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
