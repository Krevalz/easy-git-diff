import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const MAX_RECENT = 10

/** Most-recently-opened repository roots, persisted as JSON. */
export class RecentRepos {
  constructor(private readonly file: string) {}

  async list(): Promise<string[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'))
      if (!Array.isArray(parsed)) return []
      return parsed.filter((p): p is string => typeof p === 'string' && existsSync(p))
    } catch {
      return []
    }
  }

  async add(root: string): Promise<void> {
    const next = [root, ...(await this.list()).filter((p) => p !== root)].slice(0, MAX_RECENT)
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file, JSON.stringify(next, null, 2))
  }
}
