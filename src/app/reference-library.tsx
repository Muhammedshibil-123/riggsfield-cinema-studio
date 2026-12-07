import { useEffect, useState, type FormEvent } from "react"
import { requireUploadContentType } from "@shared/upload-contract"
import { supabase, currentUserId } from "@/lib/supabase"
import { MAX_UPLOAD_BYTES, sendToHiggsfield, sendToVivix } from "@/lib/studio/uploads"

type Sheet = { id: string; name: string; category: string; url: string }
const field = "rounded-lg border border-white/20 bg-background px-3 py-2"

export function ReferenceLibrary() {
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    async function load() {
      const [refs, folders] = await Promise.all([
        supabase().from("story_references").select("id,name,category,url").order("name"),
        supabase().from("projects").select("id,name").is("parent_id", null).order("name"),
      ])
      if (!active) return
      if (refs.error || folders.error) throw new Error((refs.error || folders.error)!.message)
      setSheets(refs.data ?? [])
      setProjects(folders.data ?? [])
    }
    void load().catch((error) => active && setMessage(String(error)))
    return () => {
      active = false
    }
  }, [])
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setMessage("")
    try {
      const file = data.get("file")
      const name = String(data.get("name") ?? "").trim()
      if (
        !name ||
        !(file instanceof File) ||
        !file.type.startsWith("image/") ||
        !file.size ||
        file.size > MAX_UPLOAD_BYTES
      )
        throw new Error("Choose a name and a supported image under 95 MB.")
      const userId = await currentUserId()
      const type = requireUploadContentType(file.type)
      const url =
        data.get("provider") === "vivix"
          ? await sendToVivix(file, type, file.name)
          : await sendToHiggsfield(file, type)
      const result = await supabase()
        .from("story_references")
        .insert({
          user_id: userId,
          project_id: data.get("project") || null,
          name,
          category: data.get("category"),
          url,
        })
        .select("id,name,category,url")
        .single()
      if (result.error) throw new Error(result.error.message)
      setSheets((old) => [...old, result.data])
      form.reset()
      setMessage("Reference saved. Claude can now find it by name.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="mx-auto h-dvh max-w-3xl overflow-y-auto px-4 py-8">
      <a href="/" className="underline">
        Back to Studio
      </a>
      <h1 className="my-5 text-2xl font-semibold">Story references</h1>
      <form onSubmit={upload} className="grid gap-3 rounded-xl border border-white/20 p-4">
        <input
          className={field}
          name="name"
          aria-label="Reference name"
          placeholder="Reference name"
          required
          maxLength={160}
        />
        <select className={field} name="project" aria-label="Project">
          <option value="">Shared across my projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className={field} name="category" aria-label="Reference type">
          {["character", "prop", "location", "frame"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <label>
          Upload using{" "}
          <select className={field} name="provider">
            <option value="vivix">Vivix</option>
            <option value="higgsfield">Higgsfield</option>
          </select>
        </label>
        <input type="file" name="file" aria-label="Reference image" accept="image/*" required />
        <button className={field} disabled={busy}>
          {busy ? "Uploading…" : "Upload reference"}
        </button>
      </form>
      <p role="status" className="my-3">
        {message}
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {sheets.map((sheet) => (
          <li key={sheet.id}>
            <img
              className="aspect-square w-full rounded-lg object-contain"
              loading="lazy"
              src={sheet.url}
              alt={sheet.name}
            />
            <strong>{sheet.name}</strong>
            <p>{sheet.category}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
