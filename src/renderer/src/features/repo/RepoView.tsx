import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FileDiff, RepoSession } from '../../../../shared/domain'
import { buildFileTree, flattenFiles } from '../../lib/fileTree'
import { Icon } from '../../ui/Icon'
import { DiffList, type DiffListHandle } from '../diff/DiffList'
import type { Layout } from '../diff/DiffTable'
import { useReviewState } from '../diff/useReviewState'
import { QuickOpen } from '../quickOpen/QuickOpen'
import { FileTree } from '../tree/FileTree'
import { Toolbar } from './Toolbar'
import { useComparison } from './useComparison'
import { usePersistentState } from './usePersistentState'
import { useDiff, useRefs, useRepoChangeTick } from './useRepoData'
import { useShortcuts } from './useShortcuts'
import './RepoView.css'

const LAYOUTS = ['unified', 'split'] as const

export function RepoView({ session }: { session: RepoSession }) {
  const tick = useRepoChangeTick()
  const refs = useRefs(tick)
  const comparison = useComparison(refs.value)
  const diff = useDiff(comparison.request, tick)
  const [layout, setLayout] = usePersistentState<Layout>('layout', LAYOUTS, 'unified')

  const result = diff.value
  const review = useReviewState(result?.newRevision ?? null)

  const [filter, setFilter] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [quickOpenVisible, setQuickOpenVisible] = useState(false)
  const listRef = useRef<DiffListHandle>(null)

  // Files in tree order, so the list, the tree and j/k all agree.
  const allFiles = useMemo(() => result?.files ?? [], [result])
  const filesById = useMemo(() => new Map(allFiles.map((f) => [f.id, f])), [allFiles])
  const filteredIds = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return allFiles.filter((f) => !q || f.id.toLowerCase().includes(q)).map((f) => f.id)
  }, [allFiles, filter])
  const tree = useMemo(() => buildFileTree(filteredIds), [filteredIds])
  const files = useMemo(() => flattenFiles(tree).map((id) => filesById.get(id)!), [tree, filesById])

  const activeId = selectedId && filesById.has(selectedId) ? selectedId : (files[0]?.id ?? null)

  // While a programmatic scroll settles, ignore scroll-driven "active file"
  // updates — otherwise jumping to a short last file would select its neighbour.
  const ignoreScrollUntil = useRef(0)
  const selectFile = useCallback((id: string) => {
    ignoreScrollUntil.current = performance.now() + 600
    setSelectedId(id)
    listRef.current?.scrollToFile(id)
  }, [])
  const onScrolledTo = useCallback((id: string) => {
    if (performance.now() > ignoreScrollUntil.current) setSelectedId(id)
  }, [])

  const stepFile = (delta: 1 | -1): void => {
    const index = files.findIndex((f) => f.id === activeId)
    const next = files[Math.min(Math.max(index + delta, 0), files.length - 1)]
    if (next) selectFile(next.id)
  }

  useShortcuts(
    {
      nextFile: () => stepFile(1),
      prevFile: () => stepFile(-1),
      nextHunk: () => listRef.current?.stepHunk(1) || stepFile(1),
      prevHunk: () => listRef.current?.stepHunk(-1) || stepFile(-1),
      toggleViewed: () => {
        const file = activeId ? filesById.get(activeId) : undefined
        if (file && review.toggleViewed(file)) stepFile(1)
      },
      quickOpen: () => setQuickOpenVisible(true),
    },
    !quickOpenVisible,
  )

  const stats = useMemo(
    () =>
      result && {
        files: allFiles.length,
        additions: allFiles.reduce((sum, f) => sum + f.additions, 0),
        deletions: allFiles.reduce((sum, f) => sum + f.deletions, 0),
        viewed: review.viewedCount(allFiles),
      },
    [result, allFiles, review],
  )

  if (refs.error) return <Message title="Couldn't read repository" detail={refs.error} />
  if (!refs.value) return <Message title="Loading…" />

  return (
    <div className="repo">
      <Toolbar
        refs={refs.value}
        comparison={comparison}
        layout={layout}
        onLayoutChange={setLayout}
        stats={stats}
        loading={diff.loading}
      />
      <div className="repo__body">
        <aside className="sidebar">
          <div className="sidebar__header">
            <div className="sidebar__repo" title={session.root}>
              <Icon name="repo" size={14} />
              {session.name}
            </div>
            <div className="text-input-wrap">
              <Icon name="search" size={14} />
              <input
                className="text-input"
                placeholder="Filter files…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
              />
            </div>
          </div>
          <div className="sidebar__tree">
            <FileTree nodes={tree} filesById={filesById} activeId={activeId} isViewed={review.isViewed} onSelect={selectFile} />
          </div>
          <footer className="sidebar__footer">
            <kbd>j</kbd>/<kbd>k</kbd> files · <kbd>n</kbd>/<kbd>p</kbd> hunks · <kbd>v</kbd> viewed · <kbd>⌘P</kbd> go to
          </footer>
        </aside>

        <main className="repo__main">
          <MainContent
            error={diff.error}
            expandError={review.expandError}
            hasResult={result !== null}
            files={files}
            totalFiles={allFiles.length}
          >
            {result && (
              <DiffList
                ref={listRef}
                files={files}
                result={result}
                layout={layout}
                review={review}
                activeId={activeId}
                onActiveChange={onScrolledTo}
              />
            )}
          </MainContent>
        </main>
      </div>

      {quickOpenVisible && <QuickOpen files={allFiles} onSelect={selectFile} onClose={() => setQuickOpenVisible(false)} />}
    </div>
  )
}

function MainContent(props: {
  error: string | null
  expandError: string | null
  hasResult: boolean
  files: readonly FileDiff[]
  totalFiles: number
  children: ReactNode
}) {
  if (props.error) return <Message title="Couldn't compute the diff" detail={props.error} />
  if (!props.hasResult) return <Message title="Comparing…" />
  if (props.totalFiles === 0) return <Message title="No changes" detail="These branches are identical from their merge-base." />
  if (props.files.length === 0) return <Message title="No files match the filter" />
  return (
    <>
      {props.expandError && <div className="repo__banner">Couldn't load context: {props.expandError}</div>}
      {props.children}
    </>
  )
}

function Message({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="message">
      <h2 className="message__title">{title}</h2>
      {detail && <p className="message__detail">{detail}</p>}
    </div>
  )
}
