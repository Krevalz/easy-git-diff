import { BrowserWindow, dialog, type WebContents } from 'electron'
import { GitRepository } from '../core/git/repository'
import type { RepoSession } from '../shared/domain'
import { AppWindow } from './appWindow'
import type { RecentRepos } from './recentRepos'

/**
 * Tracks windows and enforces "one window per repository".
 */
export class WindowManager {
  private readonly windows = new Set<AppWindow>()

  constructor(private readonly recent: RecentRepos) {}

  createWindow(): AppWindow {
    const window = new AppWindow((closed) => this.windows.delete(closed))
    this.windows.add(window)
    return window
  }

  fromWebContents(webContents: WebContents): AppWindow | undefined {
    for (const window of this.windows) {
      if (window.browserWindow.webContents === webContents) return window
    }
    return undefined
  }

  focused(): AppWindow | undefined {
    const focused = BrowserWindow.getFocusedWindow()
    return [...this.windows].find((window) => window.browserWindow === focused)
  }

  /** Shows a folder picker and opens the chosen repository. */
  async openWithDialog(requester: AppWindow | undefined): Promise<RepoSession | null> {
    const options = { title: 'Open Repository', properties: ['openDirectory' as const] }
    const result = requester
      ? await dialog.showOpenDialog(requester.browserWindow, options)
      : await dialog.showOpenDialog(options)
    const path = result.filePaths[0]
    if (result.canceled || !path) return null
    return this.openPath(path, requester)
  }

  /**
   * Opens `path` in the requesting window if it's empty, otherwise in a new
   * window. Returns the session only when it was attached to `requester`.
   * Throws if `path` isn't a repository.
   */
  async openPath(path: string, requester: AppWindow | undefined): Promise<RepoSession | null> {
    const repo = await GitRepository.open(path)
    await this.recent.add(repo.root)

    const existing = [...this.windows].find((window) => window.repository?.root === repo.root)
    if (existing) {
      existing.focus()
      return existing === requester ? existing.session : null
    }

    const target = requester && !requester.repository ? requester : this.createWindow()
    await target.attach(repo)
    if (target !== requester) return null
    return target.session
  }
}
