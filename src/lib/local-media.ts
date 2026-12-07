import { LOCAL_URL_PREFIX, type Provider } from "@shared/api"

/**
 * Files kept only in this browser: uploaded reference files and Google
 * results. They live in IndexedDB and are shown at `/local-media/<id>`, which
 * public/local-media-sw.js answers from the same database. Nothing here is
 * sent to our server; if the browser's data is cleared, the files are gone.
 *
 * Keep DB_NAME, DB_VERSION and the store names in step with the service worker.
 */
const DB_NAME = "studio-local-media"
const DB_VERSION = 1
const FILES = "files"
/** Provider copies of a local file: `${id}|${provider}` → https URL, so a
    reference is uploaded to each provider once, not on every Generate. */
const REMOTE = "remote"

export type LocalFile = { blob: Blob; name: string; type: string; createdAt: number }

let opening: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES)
      if (!db.objectStoreNames.contains(REMOTE)) db.createObjectStore(REMOTE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      opening = null
      reject(req.error ?? new Error("This browser blocked local file storage."))
    }
  })
  return opening
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const req = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(req ? req.result : undefined)
    tx.onabort = () => reject(tx.error ?? new Error("Local storage failed."))
    tx.onerror = () => reject(tx.error ?? new Error("Local storage failed."))
  })
}

export function isLocalUrl(url: string): boolean {
  return url.startsWith(LOCAL_URL_PREFIX)
}

function idOf(url: string): string {
  return decodeURIComponent(url.slice(LOCAL_URL_PREFIX.length))
}

/** Saves a file in this browser and returns its `/local-media/<id>` address. */
export async function saveLocalFile(blob: Blob, name = "file"): Promise<string> {
  const id = crypto.randomUUID()
  const file: LocalFile = { blob, name, type: blob.type, createdAt: Date.now() }
  try {
    await run(FILES, "readwrite", (s) => s.put(file, id))
  } catch (caught) {
    throw new Error(
      caught instanceof DOMException && caught.name === "QuotaExceededError"
        ? "This browser is out of storage space. Delete some uploads and try again."
        : "Could not save the file in this browser."
    )
  }
  return `${LOCAL_URL_PREFIX}${id}`
}

export async function readLocalFile(url: string): Promise<LocalFile | null> {
  if (!isLocalUrl(url)) return null
  return ((await run<LocalFile>(FILES, "readonly", (s) => s.get(idOf(url)))) ?? null) as LocalFile | null
}

export async function deleteLocalFiles(urls: readonly string[]): Promise<void> {
  const ids = urls.filter(isLocalUrl).map(idOf)
  if (!ids.length) return
  await run(FILES, "readwrite", (s) => {
    for (const id of ids) s.delete(id)
  })
}

export async function getRemoteCopy(url: string, provider: Provider): Promise<string | null> {
  return ((await run<string>(REMOTE, "readonly", (s) => s.get(`${idOf(url)}|${provider}`))) ??
    null) as string | null
}

export async function setRemoteCopy(url: string, provider: Provider, remote: string): Promise<void> {
  await run(REMOTE, "readwrite", (s) => s.put(remote, `${idOf(url)}|${provider}`))
}

/**
 * Starts the service worker that serves `/local-media/*` and waits (briefly)
 * until it controls this page, so local files load on the first visit too.
 * Where service workers are off (some private modes, embedded browsers), the
 * page swaps those addresses for in-memory links itself.
 */
export async function startLocalMedia(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) throw new Error("no service worker support")
    await navigator.serviceWorker.register("/local-media-sw.js", { scope: "/" })
    if (!navigator.serviceWorker.controller)
      await Promise.race([
        new Promise<void>((resolve) =>
          navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true })
        ),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ])
    if (navigator.serviceWorker.controller) return
  } catch (caught) {
    console.warn("[local-media] service worker not available; using in-page links:", caught)
  }
  rewriteLocalSources()
}

const objectUrls = new Map<string, Promise<string | null>>()

/** An in-memory link for a local file (the fallback path). */
function objectUrlFor(url: string): Promise<string | null> {
  let found = objectUrls.get(url)
  if (!found) {
    found = readLocalFile(url)
      .then((file) => (file ? URL.createObjectURL(file.blob) : null))
      .catch(() => null)
    objectUrls.set(url, found)
  }
  return found
}

/** Watches the page and points every <img>/<video>/<source> that uses a
    `/local-media/` address at the file's in-memory link instead. */
function rewriteLocalSources(): void {
  const fix = (el: Element) => {
    for (const attr of ["src", "poster"]) {
      const value = el.getAttribute(attr)
      if (!value || !isLocalUrl(value)) continue
      void objectUrlFor(value).then((blobUrl) => {
        if (blobUrl && el.getAttribute(attr) === value) {
          el.setAttribute(attr, blobUrl)
          if (el instanceof HTMLSourceElement) (el.parentElement as HTMLMediaElement | null)?.load?.()
        }
      })
    }
  }
  const scan = (root: ParentNode) => {
    if (root instanceof Element) fix(root)
    root.querySelectorAll?.("img, video, source").forEach(fix)
  }
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") fix(record.target as Element)
      else record.addedNodes.forEach((node) => node instanceof Element && scan(node))
    }
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["src", "poster"],
  })
  scan(document)
}
