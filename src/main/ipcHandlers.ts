import { ipcMain } from 'electron'
import { extname } from 'node:path'
import type { GitRepository } from '../core/git/repository'
import type { DiffRequest } from '../shared/domain'
import {
  INVOKE_CHANNELS,
  type FileRequest,
  type InvokeChannel,
  type InvokeContract,
  type IpcResult,
} from '../shared/ipc'
import type { AppWindow } from './appWindow'
import type { RecentRepos } from './recentRepos'
import type { WindowManager } from './windowManager'

type Handlers = {
  [C in InvokeChannel]: (window: AppWindow, ...args: unknown[]) => Promise<InvokeContract[C]['result']>
}

const MAX_TEXT_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_BYTES = 25 * 1024 * 1024

const IMAGE_MIME: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
}

export function registerIpcHandlers(windows: WindowManager, recent: RecentRepos): void {
  const handlers: Handlers = {
    'session:get': async (window) => window.session,
    'session:open-dialog': (window) => windows.openWithDialog(window),
    'session:open-path': (window, path) => windows.openPath(asString(path, 'path'), window),
    'session:recent': () => recent.list(),
    'repo:refs': (window) => requireRepo(window).listRefs(),
    'repo:diff': (window, request) => requireRepo(window).diff(asDiffRequest(request)),
    'repo:file-lines': async (window, request) => {
      const { revision, path } = asFileRequest(request)
      const data = await requireRepo(window).readFile(revision, path)
      if (!data) return null
      if (data.length > MAX_TEXT_BYTES) throw new Error('File too large to expand')
      const lines = data.toString('utf8').split('\n')
      if (lines.at(-1) === '') lines.pop()
      return lines
    },
    'repo:file-data-url': async (window, request) => {
      const { revision, path } = asFileRequest(request)
      const mime = IMAGE_MIME[extname(path).toLowerCase()]
      if (!mime) return null
      const data = await requireRepo(window).readFile(revision, path)
      if (!data || data.length > MAX_IMAGE_BYTES) return null
      return `data:${mime};base64,${data.toString('base64')}`
    },
  }

  for (const channel of INVOKE_CHANNELS) {
    ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<IpcResult<unknown>> => {
      const window = windows.fromWebContents(event.sender)
      if (!window) return { ok: false, error: 'Unknown window' }
      try {
        return { ok: true, value: await handlers[channel](window, ...args) }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    })
  }
}

function requireRepo(window: AppWindow): GitRepository {
  const repo = window.repository
  if (!repo) throw new Error('No repository is open in this window')
  return repo
}

// --- Input validation: the renderer is typed, but IPC payloads are untrusted. ---

function asString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`Invalid ${name}`)
  return value
}

function asBoolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`Invalid ${name}`)
  return value
}

function asRecord(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error(`Invalid ${name}`)
  return value as Record<string, unknown>
}

function asDiffRequest(value: unknown): DiffRequest {
  const r = asRecord(value, 'diff request')
  return {
    base: asString(r['base'], 'base'),
    compare: asString(r['compare'], 'compare'),
    includeWorkingTree: asBoolean(r['includeWorkingTree'], 'includeWorkingTree'),
    ignoreWhitespace: asBoolean(r['ignoreWhitespace'], 'ignoreWhitespace'),
  }
}

function asFileRequest(value: unknown): FileRequest {
  const r = asRecord(value, 'file request')
  const revision = asRecord(r['revision'], 'revision')
  const path = asString(r['path'], 'path')
  if (revision['kind'] === 'worktree') return { revision: { kind: 'worktree' }, path }
  if (revision['kind'] === 'commit') return { revision: { kind: 'commit', sha: asString(revision['sha'], 'sha') }, path }
  throw new Error('Invalid revision')
}
