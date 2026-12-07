import { currentUserId, supabase } from "@/lib/supabase"

import { check, reportWriteError } from "./sync-errors"

/** Columns of the `user_settings` row; each store owns one. */
export type SettingsColumn = "preferences" | "model_settings" | "active" | "favorites"

const pending = new Map<SettingsColumn, unknown>()
let timer: ReturnType<typeof setTimeout> | null = null
let saving: Promise<void> | null = null

/** Queues a column for saving. Quick changes (sliders, typing) are sent together. */
export function saveSetting(column: SettingsColumn, value: unknown): void {
  pending.set(column, value)
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void flush(), 500)
}

/** True while a change to `column` has not reached the database: a live
    update from another tab must not overwrite what the user just did. */
export function isSettingPending(column: SettingsColumn): boolean {
  return pending.has(column) || inFlight.has(column)
}

const inFlight = new Set<SettingsColumn>()

async function flush(): Promise<void> {
  timer = null
  if (saving) await saving
  if (!pending.size) return
  const patch = Object.fromEntries(pending)
  const columns = [...pending.keys()]
  pending.clear()
  for (const c of columns) inFlight.add(c)
  saving = (async () => {
    try {
      const userId = await currentUserId()
      check(
        await supabase()
          .from("user_settings")
          .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      )
    } catch (caught) {
      reportWriteError(caught, "Could not save your settings")
    } finally {
      for (const c of columns) inFlight.delete(c)
      saving = null
    }
  })()
  await saving
}

/** Drops queued writes (signing out). */
export function clearPendingSettings(): void {
  if (timer) clearTimeout(timer)
  timer = null
  pending.clear()
}
