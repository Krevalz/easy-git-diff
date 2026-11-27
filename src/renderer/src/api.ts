import type { RendererApi } from '../../shared/ipc'

declare global {
  interface Window {
    /** Exposed by the preload script. The renderer's only door to the outside. */
    readonly api: RendererApi
  }
}

export const api: RendererApi = window.api

/** Normalizes unknown rejection values into display strings. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
