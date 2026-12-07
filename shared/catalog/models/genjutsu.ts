import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

/** Genjutsu and Genjutsu Light: restyle a source video with reference images. */
function mapGenjutsu(plane: GenerationPlane, path: string): PlatformRequest {
  const refs = urls(plane, "reference")
  if (!refs.length) throw new Error("Add at least one reference image.")
  return {
    path,
    body: {
      prompt: plane.prompt.text.trim(),
      video_url: urls(plane, "source")[0],
      image_urls: refs,
      resolution: plane.settings.resolution,
    },
  }
}

const settings = {
  resolution: { type: "enum", values: ["720p", "1080p"], default: "720p" },
} as const satisfies ModelEntry["settings"]

function genjutsu(
  id: string,
  label: string,
  path: string,
  order: number
): ModelEntry {
  return {
    id,
    surface: "video",
    label,
    roles: { source: 1, reference: 4 },
    requiredRoles: ["source"],
    settings,
    icon: "higgsfield",
    order,
    toPlatform: (plane) => mapGenjutsu(plane, path),
  }
}

const models = [
  genjutsu("genjutsu-motion", "Genjutsu Motion Transfer", "higgsfield/genjutsu/motion-transfer/v1.0", 60),
  genjutsu("genjutsu-swap", "Genjutsu Object Swap", "higgsfield/genjutsu/object-swap/v1.0", 61),
  genjutsu("genjutsu-light-motion", "Genjutsu Light Motion Transfer", "higgsfield/genjutsu-light/motion-transfer/v1.0", 62),
  genjutsu("genjutsu-light-swap", "Genjutsu Light Object Swap", "higgsfield/genjutsu-light/object-swap/v1.0", 63),
]
export default models
