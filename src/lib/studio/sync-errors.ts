import { toast } from "@/components/studio/toaster"
import { errorText } from "@/lib/api"

let reload: (() => void) | null = null

/** sync.ts registers how to re-read everything from Supabase. */
export function onReloadRequest(fn: (() => void) | null): void {
  reload = fn
}

/** A save failed: tell the user and re-read the saved state so the screen is truthful. */
export function reportWriteError(caught: unknown, what = "Could not save the change"): void {
  console.error("[sync]", caught)
  toast(`${what}: ${errorText(caught)}`, "error")
  reload?.()
}

/** Throws Supabase's error, if any. */
export function check<T extends { error: { message: string } | null }>(result: T): T {
  if (result.error) throw new Error(result.error.message)
  return result
}
