import type { AkouoApi } from './index'

declare global {
  interface Window {
    akouo: AkouoApi
  }
}
