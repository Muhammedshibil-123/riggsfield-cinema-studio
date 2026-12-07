/**
 * MCP Apps view (ui:// resource) that shows generations as media cards inside
 * the chat. It is attached to `generate` and `get_generation`: a running
 * generation shows a placeholder that polls `check_generations` itself and
 * turns into the image or video player when the provider is done.
 */

/** Bump the version when the HTML changes, so hosts drop their cached copy. */
export const preview = {
  uri: "ui://riggsfield/generation-card-v2.html",
  name: "Riggsfield generation card",
  description: "Shows generated images and videos in the chat.",
  mimeType: "text/html;profile=mcp-app",
}

/** Hosts the result links can come from (img/media CSP of the view). */
export const previewResourceDomains = [
  "https://*.vivix.ai",
  "https://*.higgsfield.ai",
  "https://*.cloudfront.net",
  "https://*.amazonaws.com",
  "https://*.googleusercontent.com",
  "https://*.googleapis.com",
]

/** Tools whose result is drawn with the card. */
export const PREVIEW_TOOLS = new Set(["generate", "get_generation"])

export const previewMeta = { ui: { resourceUri: preview.uri }, "ui/resourceUri": preview.uri }

export const previewHtml = /* html */ `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;
  --bg:light-dark(#f4f4f2,#1c1c1c);--panel:light-dark(#fff,#262626);--line:light-dark(#0000001a,#ffffff17);
  --text:light-dark(#151515,#f2f2f2);--muted:light-dark(#6b6b6b,#a3a3a3);--stage:light-dark(#e9e9e6,#121212);
  --accent:#d8ff3a;--accent-text:#141414;--danger:light-dark(#b42318,#ff8a80)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;background:transparent}
body{font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text)}
main{display:flex;flex-direction:column;gap:10px}
.card{background:var(--bg);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.stage{position:relative;display:flex;justify-content:center;background:var(--stage);min-height:120px}
.stage img,.stage video{display:block;max-width:100%;max-height:460px;object-fit:contain}
.wait{width:100%;max-height:420px;display:grid;place-items:center;gap:6px;color:var(--muted);text-align:center;padding:16px;
  background:linear-gradient(100deg,transparent 30%,light-dark(#ffffff99,#ffffff0d) 50%,transparent 70%) 0 0/250% 100%,var(--stage);
  animation:shine 1.6s linear infinite}
.wait b{color:var(--text);font-weight:600}
.fail{padding:28px 16px;color:var(--danger);text-align:center;overflow-wrap:anywhere}
@keyframes shine{to{background-position:-250% 0,0 0}}
.bar{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--panel);border-top:1px solid var(--line)}
.icon{flex:none;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:var(--stage);color:var(--muted)}
.icon svg{width:16px;height:16px}
.meta{flex:1;min-width:0}.meta b,.meta small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta b{font-weight:600}.meta small{color:var(--muted);font-size:11.5px}
button{font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;border-radius:8px;padding:6px 12px;border:1px solid var(--line);
  background:var(--stage);color:var(--text);white-space:nowrap}
button.primary{background:var(--accent);color:var(--accent-text);border-color:transparent}
button:disabled{opacity:.5;cursor:default}
.prompt{margin:0;padding:10px 12px 12px;background:var(--panel);color:var(--muted);max-height:76px;overflow:auto;
  white-space:pre-wrap;overflow-wrap:anywhere}
.note{color:var(--muted);padding:4px 2px}
</style></head>
<body><main aria-live="polite"><p class="note">Loading…</p></main>
<script>
"use strict";
const root = document.querySelector("main");
const ICONS = {
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
};
const POLL_MS = 6000, POLL_LIMIT_MS = 20 * 60 * 1000;

/* ---- host bridge (JSON-RPC over postMessage) ---- */
let nextId = 1;
const waiting = new Map();
function post(message) { parent.postMessage(Object.assign({ jsonrpc: "2.0" }, message), "*"); }
function request(method, params) {
  const id = nextId++;
  post({ id, method, params: params || {} });
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    setTimeout(() => { if (waiting.delete(id)) reject(new Error("timeout")); }, 60000);
  });
}
function notify(method, params) { post({ method, params: params || {} }); }
function openLink(url) { request("ui/open-link", { url }).catch(() => {}); }
function applyContext(ctx) { if (ctx && (ctx.theme === "light" || ctx.theme === "dark")) document.documentElement.dataset.theme = ctx.theme; }

/* ---- state ---- */
const rows = new Map();   // generation id -> row
const order = [];
let pollTimer = 0, pollStart = 0, pollFailures = 0, pollNote = "";

function isHttps(url) { return typeof url === "string" && /^https:\\/\\//i.test(url); }
function settingsLine(row) {
  const s = row.settings || {};
  const bits = [row.model_label || row.model];
  const ratio = s.aspectRatio || s.aspect_ratio;
  if (ratio) bits.push(ratio);
  if (s.resolution || s.quality) bits.push(s.resolution || s.quality);
  if (s.duration) bits.push(s.duration + "s");
  return bits.filter(Boolean).join(" · ");
}
function ratioOf(row) {
  const r = String((row.settings || {}).aspectRatio || (row.settings || {}).aspect_ratio || "");
  const m = r.match(/^(\\d+(?:\\.\\d+)?)[:x](\\d+(?:\\.\\d+)?)$/);
  return m ? m[1] + " / " + m[2] : row.type === "video" ? "16 / 9" : "1 / 1";
}
function elapsed(row) {
  const t = Date.parse(row.created_at || "");
  if (!t) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function card(row, url) {
  const kind = row.type === "video" ? "video" : "image";
  const article = el("article", "card");
  const stage = el("div", "stage");
  if (url) {
    const media = document.createElement(kind === "video" ? "video" : "img");
    if (kind === "video") { media.controls = true; media.playsInline = true; media.preload = "metadata"; media.loop = true; }
    else { media.alt = row.prompt || "Generated image"; media.loading = "lazy"; }
    media.src = url;
    media.onerror = () => { stage.replaceChildren(el("div", "fail", "Could not load the preview here. Use Open to view it.")); };
    stage.append(media);
  } else if (row.status === "running") {
    const wait = el("div", "wait");
    wait.style.aspectRatio = ratioOf(row);
    const since = el("span", "");
    since.dataset.since = row.id;
    wait.append(el("b", "", "Generating " + kind + "…"), since);
    stage.append(wait);
  } else {
    stage.append(el("div", "fail", row.error || (row.status === "completed" ? "Result saved only in the browser that made it." : "Generation " + (row.status || "unavailable"))));
  }
  article.append(stage);

  const bar = el("div", "bar");
  const icon = el("span", "icon"); icon.innerHTML = ICONS[kind];
  const meta = el("div", "meta");
  meta.append(el("b", "", row.prompt || row.model_label || "Generation"), el("small", "", settingsLine(row)));
  bar.append(icon, meta);
  const open = el("button", "", "Open"), save = el("button", "primary", "Download");
  open.disabled = save.disabled = !url;
  open.onclick = save.onclick = () => openLink(url);
  bar.append(open, save);
  article.append(bar);
  if (row.prompt) article.append(el("p", "prompt", row.prompt));
  return article;
}

/* Cards are rebuilt only when a generation changes, so a playing video keeps playing. */
const built = new Map(); // generation id -> { key, nodes }
function render() {
  const cards = [];
  for (const id of order) {
    const row = rows.get(id);
    const urls = (row.results || []).filter(isHttps);
    const key = row.status === "running" ? "running|" + pollNote : [row.status, row.error || "", urls.join(" ")].join("|");
    let entry = built.get(id);
    if (!entry || entry.key !== key) {
      entry = { key, nodes: urls.length ? urls.map((url) => card(row, url)) : [card(row, null)] };
      built.set(id, entry);
    }
    cards.push(...entry.nodes);
  }
  const next = cards.length ? cards : [el("p", "note", "No generations to show.")];
  if (next.length !== root.children.length || next.some((node, i) => root.children[i] !== node)) root.replaceChildren(...next);
  tick();
}

function tick() {
  for (const span of root.querySelectorAll("[data-since]")) {
    const row = rows.get(span.dataset.since);
    if (row) span.textContent = elapsed(row) + (pollNote ? " · " + pollNote : "");
  }
}

function upsert(list) {
  for (const row of list || []) {
    if (!row || !row.id) continue;
    if (!rows.has(row.id)) order.push(row.id);
    rows.set(row.id, Object.assign({}, rows.get(row.id), row));
  }
  render();
  schedulePoll();
}

function running() { return order.filter((id) => rows.get(id).status === "running"); }

function schedulePoll() {
  clearTimeout(pollTimer);
  if (!running().length) return;
  if (!pollStart) pollStart = Date.now();
  if (Date.now() - pollStart > POLL_LIMIT_MS) { pollNote = "taking long, ask Claude to check"; render(); return; }
  pollTimer = setTimeout(poll, POLL_MS);
}

async function poll() {
  const ids = running();
  if (!ids.length) return;
  try {
    const result = await request("tools/call", { name: "check_generations", arguments: { ids } });
    const data = result && result.structuredContent;
    if (!data || !Array.isArray(data.generations)) throw new Error("no data");
    pollFailures = 0; pollNote = "";
    upsert(data.generations);
  } catch {
    pollFailures++;
    if (pollFailures >= 4) { pollNote = "live updates unavailable, ask Claude to check"; render(); return; }
    render(); schedulePoll();
  }
}

/* Keep the elapsed timer moving between polls. */
setInterval(tick, 1000);

function fromToolResult(params) {
  const data = params && params.structuredContent;
  if (!data) { root.replaceChildren(el("p", "note", (params && params.content && params.content[0] && params.content[0].text) || "Preview unavailable.")); return; }
  if (params.isError) { root.replaceChildren(el("p", "note", (params.content && params.content[0] && params.content[0].text) || "Something went wrong.")); return; }
  if (Array.isArray(data.generations)) upsert(data.generations);
  else if (Array.isArray(data.started)) upsert(data.started.map((s) => ({ id: s.id, model_label: s.model, status: s.status })));
  else if (data.id) upsert([data]);
  else root.replaceChildren(el("p", "note", "No generations to show."));
}

addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const m = event.data;
  if (!m || m.jsonrpc !== "2.0") return;
  if (m.id != null && !m.method) {
    const w = waiting.get(m.id);
    if (w) { waiting.delete(m.id); m.error ? w.reject(m.error) : w.resolve(m.result); }
    return;
  }
  switch (m.method) {
    case "ui/notifications/tool-input": {
      const a = (m.params && m.params.arguments) || {};
      if (!order.length && a.prompt) root.replaceChildren(el("p", "note", "Starting: " + a.prompt));
      break;
    }
    case "ui/notifications/tool-result": fromToolResult(m.params); break;
    case "ui/notifications/tool-cancelled": if (!order.length) root.replaceChildren(el("p", "note", "Cancelled.")); break;
    case "ui/notifications/host-context-changed": applyContext(m.params); break;
    case "ui/resource-teardown": clearTimeout(pollTimer); post({ id: m.id, result: {} }); break;
    case "ping": post({ id: m.id, result: {} }); break;
    default: if (m.id != null) post({ id: m.id, error: { code: -32601, message: "Method not found" } });
  }
});

let lastHeight = 0;
new ResizeObserver(() => {
  const height = Math.ceil(document.documentElement.scrollHeight);
  if (height !== lastHeight) { lastHeight = height; notify("ui/notifications/size-changed", { height }); }
}).observe(document.body);

request("ui/initialize", {
  appInfo: { name: "Riggsfield generation card", version: "2.0.0" },
  appCapabilities: {},
  protocolVersion: "2026-01-26",
}).then((result) => {
  applyContext(result && result.hostContext);
  notify("ui/notifications/initialized");
}).catch(() => notify("ui/notifications/initialized"));
</script></body></html>`
