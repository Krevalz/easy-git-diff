/**
 * The IPC contract between main and renderer — the single source of truth for
 * channel names and payload types. Main implements it, preload exposes it.
 *
 * Note: no channel takes a repository path. Main resolves the repository from
 * the window that sent the request, so a renderer can only read its own repo.
 */
import type { DiffRequest, DiffResult, RecentRepo, RefList, RepoSession, Revision } from './domain'

export interface FileRequest {
  readonly revision: Revision
  /** Repository-relative path. */
  readonly path: string
}

export interface InvokeContract {
  'session:get': { args: []; result: RepoSession | null }
  'session:open-dialog': { args: []; result: RepoSession | null }
  'session:open-path': { args: [path: string]; result: RepoSession | null }
  'session:recent': { args: []; result: RecentRepo[] }
  'session:forget-recent': { args: [root: string]; result: void }
  'window:is-fullscreen': { args: []; result: boolean }
  'repo:refs': { args: []; result: RefList }
  'repo:diff': { args: [request: DiffRequest]; result: DiffResult }
  /** File contents split into lines, or `null` if the file doesn't exist at that revision. */
  'repo:file-lines': { args: [request: FileRequest]; result: string[] | null }
  /** File contents as a data URL (for image previews), or `null`. */
  'repo:file-data-url': { args: [request: FileRequest]; result: string | null }
}

export interface EventContract {
  /** Something in the repository (refs, index, working tree) changed on disk. */
  'repo:changed': []
  /** The window entered or left fullscreen (traffic lights hide in fullscreen). */
  'window:fullscreen-changed': [fullscreen: boolean]
}

export type InvokeChannel = keyof InvokeContract
export type EventChannel = keyof EventContract

/** Errors cross IPC as values so the renderer gets clean messages. */
export type IpcResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

/** The API surface the renderer sees on `window.api`. */
export interface RendererApi {
  invoke<C extends InvokeChannel>(channel: C, ...args: InvokeContract[C]['args']): Promise<InvokeContract[C]['result']>
  on<C extends EventChannel>(channel: C, listener: (...args: EventContract[C]) => void): () => void
  /** Absolute path of a file/folder dropped onto the window. */
  pathForFile(file: File): string
}

export const INVOKE_CHANNELS = [
  'session:get',
  'session:open-dialog',
  'session:open-path',
  'session:recent',
  'session:forget-recent',
  'window:is-fullscreen',
  'repo:refs',
  'repo:diff',
  'repo:file-lines',
  'repo:file-data-url',
] as const satisfies readonly InvokeChannel[]

export const EVENT_CHANNELS = ['repo:changed', 'window:fullscreen-changed'] as const satisfies readonly EventChannel[]

// Compile-time guarantee that the runtime channel lists cover the whole contract.
type AssertNever<T extends never> = T
export type _AllInvokeChannelsListed = AssertNever<Exclude<InvokeChannel, (typeof INVOKE_CHANNELS)[number]>>
export type _AllEventChannelsListed = AssertNever<Exclude<EventChannel, (typeof EVENT_CHANNELS)[number]>>
