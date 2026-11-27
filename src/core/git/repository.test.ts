import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DiffRequest } from '../../shared/domain'
import { TempRepo } from '../test/tempRepo'
import { GitRepository, NotARepositoryError } from './repository'

const request = (overrides: Partial<DiffRequest> = {}): DiffRequest => ({
  base: 'main',
  compare: 'feature',
  includeWorkingTree: false,
  ignoreWhitespace: false,
  ...overrides,
})

describe('GitRepository', () => {
  let temp: TempRepo
  let repo: GitRepository

  beforeEach(async () => {
    temp = new TempRepo()
    temp.write('README.md', '# Project\n').write('src/a.ts', 'export const a = 1\n').commit('initial')
    temp.git('checkout', '-q', '-b', 'feature')
    temp.write('src/a.ts', 'export const a = 2\n').write('src/b.ts', 'export const b = 1\n').commit('feature work')
    repo = await GitRepository.open(temp.root)
  })

  afterEach(() => temp.dispose())

  it('rejects non-repositories', async () => {
    await expect(GitRepository.open('/')).rejects.toBeInstanceOf(NotARepositoryError)
  })

  it('opens from a subdirectory at the top level', async () => {
    const nested = await GitRepository.open(`${temp.root}/src`)
    expect(nested.root).toBe(repo.root)
  })

  it('lists refs with current branch and default base', async () => {
    const refs = await repo.listRefs()
    expect(refs.currentBranch).toBe('feature')
    expect(refs.defaultBase).toBe('main')
    expect(refs.refs.map((r) => r.name).sort()).toEqual(['feature', 'main'])
  })

  it('diffs from the merge-base, ignoring later commits on the base', async () => {
    temp.git('checkout', '-q', 'main')
    temp.write('README.md', '# Changed on main\n').commit('main moves on')

    const result = await repo.diff(request())
    expect(result.files.map((f) => [f.id, f.status])).toEqual([
      ['src/a.ts', 'modified'],
      ['src/b.ts', 'added'],
    ])
    expect(result.newRevision.kind).toBe('commit')
  })

  it('aggregates changes across multiple commits', async () => {
    temp.write('src/b.ts', 'export const b = 2\n').write('src/c.ts', 'c\n').commit('more')
    temp.remove('src/c.ts').commit('remove c again')
    const result = await repo.diff(request())
    expect(result.files.map((f) => f.id)).toEqual(['src/a.ts', 'src/b.ts'])
    expect(result.files[1]!.hunks[0]!.lines.map((l) => l.text)).toEqual(['export const b = 2'])
  })

  it('detects renames', async () => {
    temp.git('mv', 'README.md', 'DOCS.md')
    temp.commit('rename')
    const file = (await repo.diff(request())).files.find((f) => f.status === 'renamed')
    expect(file).toMatchObject({ oldPath: 'README.md', newPath: 'DOCS.md' })
  })

  it('includes uncommitted and untracked changes without touching the index', async () => {
    temp.write('src/a.ts', 'export const a = 3\n').write('untracked.txt', 'new\n')
    const statusBefore = temp.git('status', '--porcelain')

    const result = await repo.diff(request({ includeWorkingTree: true }))
    expect(result.newRevision).toEqual({ kind: 'worktree' })
    expect(result.files.map((f) => [f.id, f.status])).toEqual([
      ['src/a.ts', 'modified'],
      ['src/b.ts', 'added'],
      ['untracked.txt', 'added'],
    ])
    expect(result.files[0]!.hunks[0]!.lines.find((l) => l.kind === 'add')!.text).toBe('export const a = 3')
    expect(temp.git('status', '--porcelain')).toBe(statusBefore)
  })

  it('refuses working-tree diffs for a branch that is not checked out', async () => {
    await expect(repo.diff(request({ base: 'feature', compare: 'main', includeWorkingTree: true }))).rejects.toThrow(
      /checked out/,
    )
  })

  it('hides whitespace-only changes when asked', async () => {
    temp.git('checkout', '-q', 'main')
    temp.git('checkout', '-q', '-b', 'ws')
    temp.write('src/a.ts', 'export  const   a = 1\n').commit('only whitespace')
    const result = await repo.diff(request({ compare: 'ws', ignoreWhitespace: true }))
    expect(result.files).toEqual([])
  })

  it('collapses generated files', async () => {
    temp.write('pnpm-lock.yaml', 'lock: true\n').write('.gitattributes', 'gen/* linguist-generated\n')
    temp.write('gen/api.ts', 'x\n').commit('generated')
    const byId = new Map((await repo.diff(request())).files.map((f) => [f.id, f.collapseReason]))
    expect(byId.get('pnpm-lock.yaml')).toBe('generated')
    expect(byId.get('gen/api.ts')).toBe('generated')
    expect(byId.get('src/b.ts')).toBeNull()
  })

  it('reports unknown revisions and unrelated histories', async () => {
    await expect(repo.diff(request({ base: 'nope' }))).rejects.toThrow(/Unknown revision: nope/)
    temp.git('checkout', '-q', '--orphan', 'orphan')
    temp.commit('orphan root')
    await expect(repo.diff(request({ compare: 'orphan' }))).rejects.toThrow(/no common history/)
  })

  it('reads files at commits and in the working tree', async () => {
    const { mergeBase } = await repo.diff(request())
    expect((await repo.readFile({ kind: 'commit', sha: mergeBase }, 'src/a.ts'))?.toString()).toBe('export const a = 1\n')
    expect(await repo.readFile({ kind: 'commit', sha: mergeBase }, 'src/b.ts')).toBeNull()
    expect((await repo.readFile({ kind: 'worktree' }, 'src/b.ts'))?.toString()).toBe('export const b = 1\n')
    await expect(repo.readFile({ kind: 'worktree' }, '../outside')).rejects.toThrow(/Invalid repository path/)
  })

  it('filters git-ignored paths', async () => {
    temp.write('.gitignore', 'dist/\n')
    expect(await repo.withoutIgnored(['dist/out.js', 'src/a.ts'])).toEqual(['src/a.ts'])
  })
})
