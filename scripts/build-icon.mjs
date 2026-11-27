/**
 * Renders src/renderer/src/assets/icon.svg into build/icon.png and
 * build/icon.icns. Run with `pnpm icon` (needs macOS for `iconutil`).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

const root = join(import.meta.dirname, '..')
const svg = readFileSync(join(root, 'src/renderer/src/assets/icon.svg'), 'utf8')
const buildDir = join(root, 'build')
const iconset = join(buildDir, 'icon.iconset')

app.dock?.hide()
app.whenReady().then(render).catch((error) => {
  console.error(error)
  app.exit(1)
})

async function render() {
  const window = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true },
  })
  window.webContents.setFrameRate(1)
  const html = `<html><body style="margin:0;background:transparent">${svg}</body></html>`
  const painted = new Promise((resolve) => window.webContents.once('paint', (_event, _dirty, image) => resolve(image)))
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  const image = (await painted).resize({ width: 1024, height: 1024, quality: 'best' })

  rmSync(iconset, { recursive: true, force: true })
  mkdirSync(iconset, { recursive: true })
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const px = size * scale
      const name = scale === 1 ? `icon_${size}x${size}.png` : `icon_${size}x${size}@2x.png`
      writeFileSync(join(iconset, name), image.resize({ width: px, height: px, quality: 'best' }).toPNG())
    }
  }
  writeFileSync(join(buildDir, 'icon.png'), image.toPNG())
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', join(buildDir, 'icon.icns')])
  rmSync(iconset, { recursive: true, force: true })
  console.log('Wrote build/icon.png and build/icon.icns')
  app.quit()
}
