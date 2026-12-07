import type { ModelEntry } from "../types"

export const cinemaStudio4: ModelEntry = {
  id: "cinema-studio-4",
  surface: "video",
  label: "Cinema Studio 4.0",
  roles: {},
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: ["16:9", "9:16", "1:1"], default: "16:9" },
    duration: { type: "range", min: 4, max: 30, default: 5 },
    generateAudio: { type: "boolean", default: true },
  },
  icon: "higgsfield",
  order: 15,
  toPlatform: (plane) => ({
    path: "higgsfield/cinema-studio/4.0",
    body: {
      prompt: plane.prompt.text.trim(),
      duration: plane.settings.duration,
      resolution: "720p",
      aspect_ratio: plane.settings.aspectRatio,
      generate_audio: plane.settings.generateAudio,
    },
  }),
}

const models = [cinemaStudio4]
export default models
