import { copyFile, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import type { DiffRequest, DiffResult, RefInfo, RefList, Revision } from '../../shared/domain'
import { classify } from '../diff/classify'
import { parseUnifiedDiff, type ParsedFileDiff } from '../diff/parse'
import { locateGit } from './locate'
import { GitError, GitRunner } from './runner'

export class NotARepositoryError extends Error {
  constructor(path: string) {
    super(`Not a git repository (or no working tree): ${path}`)
    this.name = 'NotARepositoryError'
  }
}

type Env = Readonly<Record<string, string>>

const SHA = /^[0-9a-f]{4,64}$/

/** Flags that pin `git diff` output to the format our parser expects. */
const DIFF_FLAGS = [
  'diff',
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--no-relative',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--find-renames',
  '--histogram',
  '--unified=3',
]

/**
 * Read-only view of a git repository. Every method maps to plain git plumbing
 * or porcelain reads; nothing here mutates the repository or its index.
 */
export class GitRepository {
  private constructor(
    readonly root: string,
    private readonly git: GitRunner,
  ) {}

  static async open(path: string, gitBinary: string = locateGit()): Promise<GitRepository> {
    let root: string
    try {
      root = (await new GitRunner(path, gitBinary).text(['rev-parse', '--show-toplevel'])).trim()
    } catch {
      throw new NotARepositoryError(path)
    }
    if (!root) throw new NotARepositoryError(path)
    return new GitRepository(root, new GitRunner(root, gitBinary))
  }

  get name(): string {
    return basename(this.root)
  }

  async listRefs(): Promise<RefList> {
    const [refsOut, currentOut, originHeadOut] = await Promise.all([
      this.git.text(['for-each-ref', '--format=%(refname)%00%(refname:short)%00%(symref)', 'refs/heads', 'refs/remotes']),
      this.git.text(['symbolic-ref', '--quiet', '--short', 'HEAD'], { okExitCodes: [0, 1, 128] }),
      this.git.text(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], { okExitCodes: [0, 1, 128] }),
    ])

    const refs: RefInfo[] = []
    for (const line of refsOut.split('\n')) {
      const [full, short, symref] = line.split('\0')
      if (!full || !short || symref) continue // skip blanks and symbolic refs like origin/HEAD
      refs.push({ name: short, kind: full.startsWith('refs/heads/') ? 'local' : 'remote' })
    }

    const currentBranch = currentOut.trim() || null
    return { refs, currentBranch, defaultBase: pickDefaultBase(refs, originHeadOut.trim() || null) }
  }

  /** Checked-out branch name, or `null` when HEAD is detached. */
  async currentBranch(): Promise<string | null> {
    const out = await this.git.text(['symbolic-ref', '--quiet', '--short', 'HEAD'], { okExitCodes: [0, 1, 128] })
    return out.trim() || null
  }

  async diff(request: DiffRequest): Promise<DiffResult> {
    const [baseSha, compareSha] = await Promise.all([this.resolveCommit(request.base), this.resolveCommit(request.compare)])
    const mergeBase = await this.mergeBase(baseSha, compareSha, request)

    const flags = request.ignoreWhitespace ? [...DIFF_FLAGS, '--ignore-all-space'] : DIFF_FLAGS
    let patch: string
    if (request.includeWorkingTree) {
      const headSha = await this.resolveCommit('HEAD')
      if (headSha !== compareSha) {
        throw new Error(`Uncommitted changes can only be included when "${request.compare}" is checked out.`)
      }
      patch = await this.withUntrackedAsIntentToAdd((env) => this.git.text([...flags, mergeBase, '--'], { env }))
    } else {
      patch = await this.git.text([...flags, mergeBase, compareSha, '--'])
    }

    let parsed = parseUnifiedDiff(patch)
    if (request.ignoreWhitespace) parsed = parsed.filter((file) => !isWhitespaceOnly(file))
    const generated = await this.generatedByAttributes(parsed.map((file) => file.id))

    return {
      request,
      mergeBase,
      oldRevision: { kind: 'commit', sha: mergeBase },
      newRevision: request.includeWorkingTree ? { kind: 'worktree' } : { kind: 'commit', sha: compareSha },
      files: classify(parsed, generated),
    }
  }

  /** Raw file contents at a revision, or `null` if it doesn't exist there. */
  async readFile(revision: Revision, path: string): Promise<Buffer | null> {
    const safePath = toSafeRelativePath(path)
    if (revision.kind === 'commit') {
      if (!SHA.test(revision.sha)) throw new Error(`Invalid revision: ${revision.sha}`)
      try {
        return await this.git.buffer(['cat-file', 'blob', `${revision.sha}:${safePath}`])
      } catch (error) {
        if (error instanceof GitError) return null
        throw error
      }
    }
    return this.readWorkingTreeFile(safePath)
  }

  /** Absolute git directory and common directory (they differ for linked worktrees). */
  async gitDirectories(): Promise<string[]> {
    const out = await this.git.text(['rev-parse', '--absolute-git-dir', '--git-common-dir'])
    const dirs = out.split('\n').filter(Boolean).map((dir) => resolve(this.root, dir))
    return [...new Set(dirs)]
  }

  /** Returns the subset of repository-relative paths that are not git-ignored. */
  async withoutIgnored(paths: readonly string[]): Promise<string[]> {
    if (paths.length === 0) return []
    const out = await this.git.text(['check-ignore', '--stdin', '-z'], {
      stdin: paths.join('\0'),
      okExitCodes: [0, 1],
    })
    const ignored = new Set(splitNul(out))
    return paths.filter((path) => !ignored.has(path))
  }

  private async resolveCommit(ref: string): Promise<string> {
    try {
      return (await this.git.text(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`])).trim()
    } catch {
      throw new Error(`Unknown revision: ${ref}`)
    }
  }

  private async mergeBase(baseSha: string, compareSha: string, request: DiffRequest): Promise<string> {
    try {
      return (await this.git.text(['merge-base', baseSha, compareSha])).trim()
    } catch {
      throw new Error(`"${request.base}" and "${request.compare}" have no common history.`)
    }
  }

  /**
   * Runs `fn` against a throwaway copy of the index in which untracked files
   * are marked intent-to-add, so a commit→worktree diff includes them (with
   * rename detection) while the real index is never touched.
   */
  private async withUntrackedAsIntentToAdd<T>(fn: (env: Env) => Promise<T>): Promise<T> {
    const indexPath = resolve(this.root, (await this.git.text(['rev-parse', '--git-path', 'index'])).trim())
    const dir = await mkdtemp(join(tmpdir(), 'easy-git-diff-'))
    const env: Env = { GIT_INDEX_FILE: join(dir, 'index'), GIT_LITERAL_PATHSPECS: '1' }
    try {
      await copyFile(indexPath, env.GIT_INDEX_FILE!).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error // no index yet is fine (fresh repo)
      })
      const untracked = splitNul(await this.git.text(['ls-files', '--others', '--exclude-standard', '-z'], { env }))
      if (untracked.length > 0) {
        await this.git.text(['add', '--intent-to-add', '--pathspec-from-file=-', '--pathspec-file-nul'], {
          env,
          stdin: untracked.join('\0'),
        })
      }
      return await fn(env)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  private async generatedByAttributes(paths: readonly string[]): Promise<Set<string>> {
    if (paths.length === 0) return new Set()
    const out = await this.git.text(['check-attr', '-z', '--stdin', 'linguist-generated'], { stdin: paths.join('\0') })
    const fields = splitNul(out)
    const generated = new Set<string>()
    for (let i = 0; i + 2 < fields.length; i += 3) {
      const value = fields[i + 2]
      if (value === 'set' || value === 'true') generated.add(fields[i]!)
    }
    return generated
  }

  private async readWorkingTreeFile(safePath: string): Promise<Buffer | null> {
    try {
      const real = await realpath(join(this.root, safePath))
      const rootReal = await realpath(this.root)
      if (real !== rootReal && !real.startsWith(rootReal + sep)) throw new Error(`Path escapes repository: ${safePath}`)
      return await readFile(real)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }
}

function pickDefaultBase(refs: readonly RefInfo[], originHead: string | null): string | null {
  const local = new Set(refs.filter((r) => r.kind === 'local').map((r) => r.name))
  const all = new Set(refs.map((r) => r.name))
  const candidates: string[] = []
  if (originHead) candidates.push(originHead.replace(/^origin\//, ''), originHead)
  candidates.push('main', 'master', 'origin/main', 'origin/master')
  return candidates.find((name) => (name.includes('/') ? all.has(name) : local.has(name))) ?? null
}

function isWhitespaceOnly(file: ParsedFileDiff): boolean {
  return file.status === 'modified' && !file.isBinary && file.hunks.length === 0 && file.oldMode === file.newMode
}

function toSafeRelativePath(path: string): string {
  const normalized = normalize(path)
  if (isAbsolute(normalized) || normalized.startsWith('..') || relative('.', normalized).startsWith('..')) {
    throw new Error(`Invalid repository path: ${path}`)
  }
  return normalized
}

function splitNul(output: string): string[] {
  return output.split('\0').filter((part) => part.length > 0)
}
