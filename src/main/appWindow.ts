import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import type { GitRepository } from '../core/git/repository'
import type { RepoSession } from '../shared/domain'
import type { EventChannel, EventContract } from '../shared/ipc'
import { isInside, RepoWatcher } from './watcher'

/**
 * One window, showing at most one repository. Owns that repository's watcher.
 */
export class AppWindow {
  readonly browserWindow: BrowserWindow
  private repo: GitRepository | null = null
  private watcher: RepoWatcher | null = null

  constructor(onClosed: (window: AppWindow) => void) {
    this.browserWindow = new BrowserWindow({
      width: 1440,
      height: 920,
      minWidth: 720,
      minHeight: 480,
      show: false,
      title: 'Easy Git Diff',
      backgroundColor: '#0d1117',
      // Our own title bar: hide the native one but keep the traffic lights,
      // vertically centred in the 52px toolbar.
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 19 },
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })

    const { webContents } = this.browserWindow
    webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url)
      return { action: 'deny' }
    })
    webContents.on('will-navigate', (event, url) => {
      if (url !== webContents.getURL()) event.preventDefault()
    })

    this.browserWindow.once('ready-to-show', () => this.browserWindow.show())
    this.browserWindow.on('enter-full-screen', () => this.send('window:fullscreen-changed', true))
    this.browserWindow.on('leave-full-screen', () => this.send('window:fullscreen-changed', false))
    this.browserWindow.on('closed', () => {
      this.watcher?.dispose()
      onClosed(this)
    })

    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) void this.browserWindow.loadURL(devUrl)
    else void this.browserWindow.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }

  get repository(): GitRepository | null {
    return this.repo
  }

  get session(): RepoSession | null {
    return this.repo ? { root: this.repo.root, name: this.repo.name } : null
  }

  async attach(repo: GitRepository): Promise<void> {
    this.watcher?.dispose()
    this.repo = repo
    this.browserWindow.setTitle(repo.name)
    this.browserWindow.setRepresentedFilename(repo.root)

    const gitDirs = await repo.gitDirectories().catch(() => [])
    this.watcher = new RepoWatcher({
      targets: [
        { dir: repo.root, kind: 'worktree' },
        ...gitDirs.filter((dir) => !isInside(repo.root, dir)).map((dir) => ({ dir, kind: 'gitdir' as const })),
      ],
      withoutIgnored: (paths) => repo.withoutIgnored(paths),
      onChange: () => this.send('repo:changed'),
    })
  }

  send<C extends EventChannel>(channel: C, ...args: EventContract[C]): void {
    if (!this.browserWindow.isDestroyed()) this.browserWindow.webContents.send(channel, ...args)
  }

  focus(): void {
    if (this.browserWindow.isMinimized()) this.browserWindow.restore()
    this.browserWindow.focus()
  }
}
