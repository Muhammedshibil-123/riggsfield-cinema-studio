/*
 * Serves /local-media/<id> from this browser's IndexedDB (see
 * src/lib/local-media.ts). Uploaded reference files and Google results live
 * only here; nothing is fetched from the network for these addresses.
 */
const DB_NAME = "studio-local-media"
const DB_VERSION = 1
const FILES = "files"
const PREFIX = "/local-media/"

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return
  if (event.request.method !== "GET" && event.request.method !== "HEAD") return
  event.respondWith(serve(decodeURIComponent(url.pathname.slice(PREFIX.length)), event.request))
})

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES)
      if (!db.objectStoreNames.contains("remote")) db.createObjectStore("remote")
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readFile(id) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(FILES, "readonly").objectStore(FILES).get(id)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error)
  })
}

async function serve(id, request) {
  let file
  try {
    file = await readFile(id)
  } catch {
    file = null
  }
  if (!file || !file.blob)
    return new Response("This file is saved only in the browser that made it.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    })

  const blob = file.blob
  const type = file.type || blob.type || "application/octet-stream"
  const base = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store" }

  // Video players ask for byte ranges (Safari requires them).
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "")
  if (range && (range[1] || range[2])) {
    const size = blob.size
    let start = range[1] ? Number(range[1]) : size - Number(range[2])
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    start = Math.max(0, start)
    end = Math.min(end, size - 1)
    if (start > end)
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } })
    return new Response(request.method === "HEAD" ? null : blob.slice(start, end + 1, type), {
      status: 206,
      headers: {
        ...base,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    })
  }
  return new Response(request.method === "HEAD" ? null : blob, {
    status: 200,
    headers: { ...base, "Content-Length": String(blob.size) },
  })
}
