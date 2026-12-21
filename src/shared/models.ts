import type { ModelInfo } from './types'

// Speech models for the on-device engine. They download from a public model host and are saved
// in akouo's data folder under akouo's own file names (localFile).
export const MODEL_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/'

export const MODEL_CATALOG: ModelInfo[] = [
  { id: 'tiny', name: 'Tiny', file: 'ggml-tiny.bin', sizeMB: 75, multilingual: true, speed: 5, accuracy: 1 },
  { id: 'base', name: 'Base', file: 'ggml-base.bin', sizeMB: 142, multilingual: true, speed: 5, accuracy: 2 },
  { id: 'base.en', name: 'Base (English only)', file: 'ggml-base.en.bin', sizeMB: 142, multilingual: false, speed: 5, accuracy: 2 },
  { id: 'small', name: 'Small', file: 'ggml-small.bin', sizeMB: 466, multilingual: true, speed: 4, accuracy: 3 },
  { id: 'small.en', name: 'Small (English only)', file: 'ggml-small.en.bin', sizeMB: 466, multilingual: false, speed: 4, accuracy: 3 },
  { id: 'medium', name: 'Medium', file: 'ggml-medium.bin', sizeMB: 1530, multilingual: true, speed: 2, accuracy: 4 },
  {
    id: 'large-v3-turbo-q5_0',
    name: 'Large v3 Turbo (compressed)',
    file: 'ggml-large-v3-turbo-q5_0.bin',
    sizeMB: 574,
    multilingual: true,
    speed: 3,
    accuracy: 5,
    recommended: true
  },
  { id: 'large-v3-turbo', name: 'Large v3 Turbo', file: 'ggml-large-v3-turbo.bin', sizeMB: 1620, multilingual: true, speed: 3, accuracy: 5 },
  { id: 'large-v3', name: 'Large v3', file: 'ggml-large-v3.bin', sizeMB: 3100, multilingual: true, speed: 1, accuracy: 5 }
]

export function localFile(m: ModelInfo): string {
  return `akouo-speech-${m.id}.bin`
}

export function findModel(id: string): ModelInfo | undefined {
  return MODEL_CATALOG.find((m) => m.id === id)
}
