/// <reference types="electron-vite/node" />
interface ImportMetaEnv {
  readonly MAIN_VITE_AKOUO_OFFICIAL?: string // '1' in the official release builds: plan limits apply
  readonly MAIN_VITE_AKOUO_API?: string // akouo's server, for testing
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
