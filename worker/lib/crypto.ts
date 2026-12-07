import { HttpError } from "./errors"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

let cached: { secret: string; key: CryptoKey } | null = null

async function aesKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32)
    throw new HttpError(500, "KEYS_ENCRYPTION_SECRET is missing or too short.")
  if (cached?.secret === secret) return cached.key
  const raw = await crypto.subtle.digest("SHA-256", encoder.encode(secret))
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ])
  cached = { secret, key }
  return key
}

/** AES-GCM. `context` is bound into the ciphertext, so a value copied to
    another user's row or provider will not decrypt. */
export async function encryptText(
  secret: string,
  plaintext: string,
  context: string
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(context) },
    await aesKey(secret),
    encoder.encode(plaintext)
  )
  return { ciphertext: toBase64(new Uint8Array(sealed)), iv: toBase64(iv) }
}

export async function decryptText(
  secret: string,
  ciphertext: string,
  iv: string,
  context: string
): Promise<string> {
  const opened = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: fromBase64(iv),
      additionalData: encoder.encode(context),
    },
    await aesKey(secret),
    fromBase64(ciphertext)
  )
  return decoder.decode(opened)
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text))
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

export function randomToken(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `${prefix}${toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`
}

function toBase64(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}
