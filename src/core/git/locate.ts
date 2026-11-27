import { accessSync, constants } from 'node:fs'

/**
 * GUI apps on macOS don't inherit the shell's PATH, so look in the usual
 * install locations before falling back to whatever PATH resolves.
 */
const CANDIDATES = ['/opt/homebrew/bin/git', '/usr/local/bin/git', '/usr/bin/git']

export function locateGit(): string {
  for (const candidate of CANDIDATES) {
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // try next
    }
  }
  return 'git'
}
