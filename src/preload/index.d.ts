import type { AkuouApi } from './index'

declare global {
  interface Window {
    akuou: AkuouApi
  }
}
