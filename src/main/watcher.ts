import { watch, type FSWatcher } from 'node:fs'
import { isAbsolute, relative } from 'node:path'

/** Paths inside the git directory whose changes affect what we display. */
const RELEVANT_GIT_PATH = /^(HEAD|index|packed-refs|refs\/.*)$/

export interface WatchTarget {
  readonly dir: string
  readonly kind: 'worktree' | 'gitdir'
}

export interface RepoWatcherOptions {
  readonly targets: readonly WatchTarget[]
  /** Removes git-ignored paths (repository-relative) from a batch. */
  readonly withoutIgnored: (paths: readonly string[]) => Promise<string[]>
  readonly onChange: () => void
  readonly debounceMs?: number
}

/**
 * Watches the working tree and git directory, batching events and dropping
 * noise (object writes, lock files, ignored build output) before notifying.
 */
export class RepoWatcher {
  private readonly watchers: FSWatcher[] = []
  private pendingWorktree = new Set<string>()
  private pendingGit = false
  private timer: NodeJS.Timeout | null = null
  private disposed = false

  constructor(private readonly options: RepoWatcherOptions) {
    for (const target of options.targets) {
      try {
        const watcher = watch(target.dir, { recursive: true }, (_event, filename) => {
          if (filename) this.record(target, filename.toString())
        })
        watcher.on('error', () => watcher.close())
        this.watchers.push(watcher)
      } catch {
        // Unwatchable directory: auto-refresh degrades, the app still works.
      }
    }
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    for (const watcher of this.watchers) watcher.close()
  }

  private record(target: WatchTarget, filename: string): void {
    const path = filename.split('\\').join('/')
    if (target.kind === 'gitdir') {
      if (isRelevantGitPath(path)) this.pendingGit = true
    } else if (path === '.git' || path.startsWith('.git/')) {
      if (isRelevantGitPath(path.slice(5))) this.pendingGit = true
    } else {
      this.pendingWorktree.add(path)
    }
    this.schedule()
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.options.debounceMs ?? 300)
  }

  private async flush(): Promise<void> {
    const gitChanged = this.pendingGit
    const worktreePaths = [...this.pendingWorktree]
    this.pendingGit = false
    this.pendingWorktree = new Set()

    let relevant = gitChanged
    if (!relevant && worktreePaths.length > 0) {
      try {
        relevant = (await this.options.withoutIgnored(worktreePaths)).length > 0
      } catch {
        relevant = true
      }
    }
    if (relevant && !this.disposed) this.options.onChange()
  }
}

function isRelevantGitPath(path: string): boolean {
  return !path.endsWith('.lock') && RELEVANT_GIT_PATH.test(path)
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return !rel.startsWith('..') && !isAbsolute(rel)
}
