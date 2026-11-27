/**
 * Domain model shared by every layer. Pure data — no behaviour, no runtime deps.
 */

export interface RepoSession {
  /** Absolute path to the repository's top-level directory. */
  readonly root: string
  /** Display name (the folder name). */
  readonly name: string
}

export interface RecentRepo {
  readonly root: string
  readonly name: string
  /** Root with the home directory shortened to `~`. */
  readonly displayPath: string
  /** Checked-out branch, `null` if detached or unreadable. */
  readonly branch: string | null
  /** Epoch milliseconds. */
  readonly openedAt: number
}

export type RefKind = 'local' | 'remote'

export interface RefInfo {
  /** Short name usable as a revision, e.g. `main` or `origin/main`. */
  readonly name: string
  readonly kind: RefKind
}

export interface RefList {
  readonly refs: readonly RefInfo[]
  /** Checked-out branch, or `null` when HEAD is detached. */
  readonly currentBranch: string | null
  /** Best guess for the comparison base (main/master/remote default). */
  readonly defaultBase: string | null
}

export interface DiffRequest {
  readonly base: string
  readonly compare: string
  /** Diff against the working tree (incl. untracked files) instead of `compare`'s tip. Requires `compare` to be checked out. */
  readonly includeWorkingTree: boolean
  readonly ignoreWhitespace: boolean
}

/** A readable snapshot of the repository: a commit, or the working tree on disk. */
export type Revision = { readonly kind: 'commit'; readonly sha: string } | { readonly kind: 'worktree' }

export type FileStatus = 'added' | 'deleted' | 'modified' | 'renamed' | 'copied'

export type LineKind = 'context' | 'add' | 'del'

export interface DiffLine {
  readonly kind: LineKind
  readonly oldLine: number | null
  readonly newLine: number | null
  readonly text: string
  /** The line has no trailing newline in its file ("\ No newline at end of file"). */
  readonly noNewline: boolean
}

export interface Hunk {
  readonly oldStart: number
  readonly oldLines: number
  readonly newStart: number
  readonly newLines: number
  /** Function/section context git prints after the `@@` range. */
  readonly section: string
  readonly lines: readonly DiffLine[]
}

/** Why a file starts collapsed. */
export type CollapseReason = 'large' | 'generated' | 'deleted'

export interface FileDiff {
  /** Stable identity within a diff: the new path (or old path for deletions). */
  readonly id: string
  readonly status: FileStatus
  readonly oldPath: string | null
  readonly newPath: string | null
  readonly oldMode: string | null
  readonly newMode: string | null
  readonly similarity: number | null
  readonly isBinary: boolean
  /** Hunks were dropped because the diff is too large to transfer/render. */
  readonly isTooLarge: boolean
  readonly additions: number
  readonly deletions: number
  readonly hunks: readonly Hunk[]
  readonly collapseReason: CollapseReason | null
  /** Changes whenever the file's diff changes. Used to reset "viewed". */
  readonly fingerprint: string
}

export interface DiffResult {
  readonly request: DiffRequest
  readonly mergeBase: string
  readonly oldRevision: Revision
  readonly newRevision: Revision
  readonly files: readonly FileDiff[]
}
