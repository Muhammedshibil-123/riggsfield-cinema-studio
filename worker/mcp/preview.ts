/**
 * MCP Apps view (ui:// resource) that shows generations as media cards inside
 * the chat. It is attached to `generate` and `get_generation`: a running
 * generation shows a placeholder that polls `check_generations` itself and
 * turns into the image or video player when the provider is done.
 */

/** Bump the version when the HTML changes, so hosts drop their cached copy. */
export const preview = {
  uri: "ui://ai-film-studio/generation-card-v6.html",
  name: "Ai FIlm Studio generation card",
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
export const PREVIEW_TOOLS = new Set(["generate", "get_generation","list_story_references","capture_last_frame"])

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
body{display:flex;flex-direction:column;gap:10px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text)}
main:empty{display:none}
main{display:flex;flex-direction:column;gap:10px}
#references:not([hidden]){display:grid;gap:10px;margin:0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
#references .note{margin:0;overflow-wrap:anywhere}
#references input,#references select{width:100%;min-width:0;padding:7px;color:var(--text);background:var(--stage);border:1px solid var(--line);border-radius:6px}
.ref-actions{display:flex;flex-wrap:wrap;gap:8px}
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
<body><main aria-live="polite"><p class="note">Loading…</p></main><section id="references" aria-label="Story references" hidden></section>
<script>
"use strict";
const root = document.querySelector("main");
const referencePanel = document.querySelector("#references");
const ICONS = {
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
};
const POLL_MS = 6000, POLL_LIMIT_MS = 20 * 60 * 1000;

/* ---- host bridge (JSON-RPC over postMessage) ---- */
let nextId = 1;
const waiting = new Map();
function post(message) { parent.postMessage(Object.assign({ jsonrpc: "2.0" }, message), "*"); }
function request(method, params, timeout = 60000) {
  const id = nextId++;
  post({ id, method, params: params || {} });
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    setTimeout(() => { if (waiting.delete(id)) reject(new Error("Claude did not confirm the request.")); }, timeout);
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
  const refs = el("button", "", "References");
  refs.setAttribute("aria-controls", "references");
  refs.onclick = async () => {
    if (!referencePanel.hidden) {
      referencePanel.hidden = true;
      return;
    }
    refs.disabled = true;
    refs.textContent = "Opening…";
    try {
      const result = await request("tools/call", {
        name: "list_story_references",
        arguments: row.folder_id ? { project_id: row.folder_id } : {},
      }, 15000);
      if (!Array.isArray(result?.structuredContent?.references)) {
        throw new Error(result?.content?.[0]?.text || "Could not load references.");
      }
      showReferences(result.structuredContent, true);
    } catch (error) {
      article.append(el("p", "note", error?.message || "Could not open references."));
    } finally {
      refs.disabled = false;
      refs.textContent = "References";
    }
  };
  bar.append(open, save, refs);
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

let capturing = false;
async function captureFrame(job) {
  if(capturing)return;
  capturing=true;
  const note=el("p","note","Preparing continuity frame…");
  root.replaceChildren(note);
  const video=document.createElement("video");
  video.crossOrigin="anonymous";video.muted=true;video.playsInline=true;
  function waitFor(event,start){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(false),20000);
      function finish(ok){clearTimeout(timer);video.removeEventListener(event,ready);video.removeEventListener("error",fail);ok?resolve():reject(new Error("Video frame unavailable. Upload a frame from the library instead."));}
      function ready(){finish(true);} function fail(){finish(false);}
      video.addEventListener(event,ready);video.addEventListener("error",fail);start();
    });
  }
  try {
    await waitFor("loadedmetadata",()=>{video.src=job.url;});
    await waitFor("seeked",()=>{video.currentTime=Math.max(0,video.duration-0.001);});
    const canvas=document.createElement("canvas"), scale=Math.min(1,1024/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
    const args={name:job.name,provider:job.provider,category:"frame",content_type:"image/jpeg",data:canvas.toDataURL("image/jpeg",0.85).split(",")[1]};
    if(job.project_id)args.project_id=job.project_id;
    const saved=await request("tools/call",{name:"upload_story_reference",arguments:args});
    if(saved.isError)throw new Error(saved.content?.[0]?.text||"Frame upload failed.");
    note.textContent="Saved continuity frame: "+job.name;
  } catch(error){note.textContent=error.message||"Could not capture the frame.";}
  finally{video.removeAttribute("src");video.load();}
}

function showReferences(data, canClose) {
    const file = el("input");
    file.type = "file";
    file.accept = "image/png,image/jpeg,image/webp,image/gif";
    file.setAttribute("aria-label", "Reference image");
    const name = el("input");
    name.placeholder = "Reference name";
    name.maxLength = 160;
    name.setAttribute("aria-label", "Reference name");
    function select(label, options) {
      const node = el("select");
      node.setAttribute("aria-label", label);
      for (const value of options) node.append(el("option", "", value));
      return node;
    }
    const category = select("Reference type", ["character", "prop", "location", "frame"]);
    const provider = select("Upload provider", ["vivix", "higgsfield"]);
    const upload = el("button", "primary", "Upload reference");
    const page = el("button", "", "Open library");
    const note = el("p", "note", "Choose an image to upload.");
    note.setAttribute("role", "status");
    const list = el("div");
    const addToList = (sheet) => list.append(el("p", "note", sheet.category + " · " + sheet.name));
    for (const sheet of data.references) addToList(sheet);
    page.onclick = () => {
      request("ui/open-link", { url: data.upload_page }, 5000).catch(() => {
        note.textContent = "Open this address in your browser: " + data.upload_page;
      });
    };
    file.onchange = () => {
      const image = file.files?.[0];
      if (image && !name.value.trim()) name.value = image.name.replace(/\\.[^.]+$/, "").slice(0, 160);
      note.textContent = image ? "Selected " + image.name : "Choose an image to upload.";
    };
    upload.onclick = async () => {
      const image = file.files?.[0];
      if (!image) { note.textContent = "Choose an image first."; return; }
      const label = name.value.trim() || image.name.replace(/\\.[^.]+$/, "").slice(0, 160);
      if (image.size > 1048576) { note.textContent = "This file exceeds 1 MB. Use Open library to upload it."; return; }
      upload.disabled = true;
      upload.textContent = "Uploading…";
      note.textContent = "Sending " + image.name + " to " + provider.value + "…";
      try {
        const encoded = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(new Error("Could not read the image."));
          reader.onabort = () => reject(new Error("Reading the image was cancelled."));
          reader.readAsDataURL(image);
        });
        const args = { data: encoded, content_type: image.type, name: label, category: category.value, provider: provider.value };
        if (data.project_id) args.project_id = data.project_id;
        const result = await request("tools/call", { name: "upload_story_reference", arguments: args }, 30000);
        if (result?.isError) throw new Error(result.content?.[0]?.text || "Upload failed.");
        const saved = result?.structuredContent;
        if (!saved?.id) throw new Error("Claude did not return a saved reference ID.");
        addToList(saved);
        note.textContent = "Saved " + saved.name + ". Claude can now find it by name.";
        file.value = "";
        name.value = "";
      } catch (error) {
        note.textContent = (error?.message || "Upload could not be confirmed.") + " Check the library before retrying.";
      } finally {
        upload.disabled = false;
        upload.textContent = "Upload reference";
      }
    };
    const actions = el("div", "ref-actions");
    actions.append(upload, page);
    if (canClose) {
      const close = el("button", "", "Close");
      close.onclick = () => { referencePanel.hidden = true; };
      actions.append(close);
    }
    referencePanel.replaceChildren(name, category, provider, file, actions, note, list);
    referencePanel.hidden = false;
}

function fromToolResult(params) {
  const data = params && params.structuredContent;
  if (!data) { root.replaceChildren(el("p", "note", (params && params.content && params.content[0] && params.content[0].text) || "Preview unavailable.")); return; }
  if (params.isError) { root.replaceChildren(el("p", "note", (params.content && params.content[0] && params.content[0].text) || "Something went wrong.")); return; }
  if (data.capture) { void captureFrame(data.capture); return; }
  if (Array.isArray(data.references)) {
    if (!order.length) root.replaceChildren();
    showReferences(data, order.length > 0);
    return;
  }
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
  const height = Math.max(1, Math.ceil(document.body.getBoundingClientRect().height));
  if (height !== lastHeight) { lastHeight = height; notify("ui/notifications/size-changed", { height }); }
}).observe(document.body);

request("ui/initialize", {
  appInfo: { name: "Ai FIlm Studio generation card", version: "2.0.0" },
  appCapabilities: {},
  protocolVersion: "2026-01-26",
}).then((result) => {
  applyContext(result && result.hostContext);
  notify("ui/notifications/initialized");
}).catch(() => notify("ui/notifications/initialized"));
</script></body></html>`
