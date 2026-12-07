/** Provider statuses that never change again. */
export const TERMINAL_STATUSES = new Set(["completed", "failed", "nsfw", "canceled"])

export type ProviderResult = {
  status: string
  images?: Array<{ url: string }>
  video?: { url: string }
  error?: unknown
}

/** Turns a terminal provider status into the saved result: links or a reason. */
export function settleResult(
  result: ProviderResult
): { status: "completed"; urls: string[] } | { status: "failed"; error: string } {
  const urls = [
    ...(result.images?.map((i) => i.url) ?? []),
    ...(result.video ? [result.video.url] : []),
  ]
  if (result.status === "completed" && urls.length > 0) return { status: "completed", urls }
  const error =
    result.status === "nsfw"
      ? "Blocked by the content filter"
      : result.status === "canceled"
        ? "Canceled"
        : (describeError(result.error) ?? "The generation did not produce media")
  return { status: "failed", error }
}

export function describeError(error: unknown): string | undefined {
  if (typeof error === "string") return error
  if (error && typeof error === "object") {
    const detail =
      (error as { detail?: unknown; message?: unknown }).detail ??
      (error as { message?: unknown }).message
    if (typeof detail === "string") return detail
  }
  return undefined
}

/** Parses "16:9" / "9:16" / "1:1" style values; 1 when unknown. */
export function aspectFromSettings(settings: Record<string, unknown>): number {
  const raw = settings.aspect_ratio ?? settings.aspectRatio ?? settings.ratio
  if (typeof raw !== "string") return 1
  const [w, h] = raw.split(/[:x/]/).map(Number)
  return w && h ? w / h : 1
}
