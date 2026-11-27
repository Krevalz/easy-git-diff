import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { registerIpcHandlers } from './ipcHandlers'
import { installMenu } from './menu'
import { RecentRepos } from './recentRepos'
import { WindowManager } from './windowManager'

app.whenReady().then(() => {
  // Packaged builds get the icon from the bundle; show it in the Dock during development too.
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'build/icon.png'))

  const recent = new RecentRepos(join(app.getPath('userData'), 'recent-repos.json'))
  const windows = new WindowManager(recent)

  registerIpcHandlers(windows, recent)
  installMenu(windows)
  windows.createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) windows.createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
