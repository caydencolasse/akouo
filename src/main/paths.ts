import { app } from 'electron'
import { join } from 'node:path'

// Folder with programs bundled next to the app (filled by `npm run setup:whisper`).
export function resourcesBin(): string {
  return app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'bin')
}
