import { referenceTools } from "./references"
import type { Tool } from "../types"
import { folderTools } from "./folders"
import { generationTools } from "./generations"
import { modelTools } from "./models"
import { settingsTools } from "./settings"

export const TOOLS: readonly Tool[] = [
  ...generationTools,
  ...referenceTools,
  ...folderTools,
  ...modelTools,
  ...settingsTools,
]

export const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]))
