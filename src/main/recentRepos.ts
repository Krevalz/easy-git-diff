import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const MAX_RECENT = 12

export interface RecentEntry {
  readonly root: string
  readonly openedAt: number
}

/** Most-recently-opened repository roots, persisted as JSON. */
export class RecentRepos {
  constructor(private readonly file: string) {}

  async list(): Promise<RecentEntry[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'))
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap(toEntry).filter((entry) => existsSync(entry.root))
    } catch {
      return []
    }
  }

  async add(root: string): Promise<void> {
    const rest = (await this.list()).filter((entry) => entry.root !== root)
    await this.save([{ root, openedAt: Date.now() }, ...rest].slice(0, MAX_RECENT))
  }

  async forget(root: string): Promise<void> {
    await this.save((await this.list()).filter((entry) => entry.root !== root))
  }

  private async save(entries: readonly RecentEntry[]): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file, JSON.stringify(entries, null, 2))
  }
}

function toEntry(value: unknown): RecentEntry[] {
  if (typeof value === 'string') return [{ root: value, openedAt: 0 }] // pre-0.2 format
  if (typeof value !== 'object' || value === null) return []
  const { root, openedAt } = value as Record<string, unknown>
  return typeof root === 'string' && typeof openedAt === 'number' ? [{ root, openedAt }] : []
}
