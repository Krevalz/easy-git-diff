import { useVirtualizer } from '@tanstack/react-virtual'
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import type { DiffResult, FileDiff } from '../../../../shared/domain'
import { createScrollAnimator, flashArrival, type ScrollAnimator } from '../../lib/smoothScroll'
import type { Layout } from './DiffTable'
import { FileCard } from './FileCard'
import type { ReviewState } from './useReviewState'
import './diff.css'

export interface DiffListHandle {
  /** Smoothly scrolls a file's header to the top. */
  scrollToFile(id: string): void
  /** Smoothly moves to the next/previous hunk. Returns the id of the file it lands in, or `null` if none is nearby. */
  stepHunk(direction: 1 | -1): string | null
}

interface DiffListProps {
  readonly ref: Ref<DiffListHandle>
  readonly files: readonly FileDiff[]
  readonly result: DiffResult
  readonly layout: Layout
  readonly review: ReviewState
  readonly activeId: string | null
  readonly onActiveChange: (id: string) => void
}

const CARD_GAP = 16
const HEADER = 44
const LINE = 20
/** Space kept clear under the sticky file header when jumping to a hunk. */
const HUNK_OFFSET = HEADER + 8

/** Virtualized list of file cards — only cards near the viewport are rendered. */
export function DiffList({ ref, files, result, layout, review, activeId, onActiveChange }: DiffListProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const viewportHeight = useElementHeight(scrollRef)
  const animator = useRef<ScrollAnimator | null>(null)
  useEffect(() => {
    if (!scrollRef.current) return
    const instance = createScrollAnimator(scrollRef.current)
    animator.current = instance
    return () => instance.dispose()
  }, [])

  const estimateSize = useCallback(
    (index: number) => {
      const file = files[index]!
      if (review.isCollapsed(file)) return HEADER + CARD_GAP + (file.collapseReason ? 40 : 0)
      const lines = file.hunks.reduce((sum, h) => sum + h.lines.length + 1, 0)
      return HEADER + CARD_GAP + Math.max(1, lines) * LINE
    },
    [files, review],
  )

  const virtualizer = useVirtualizer({
    count: files.length,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    getItemKey: (index) => files[index]!.id,
    overscan: 2,
    paddingStart: CARD_GAP,
    // Scroll past the end, like an editor: lets any file's header reach the
    // top, so jumping to (or collapsing) one of the last files lines up too.
    paddingEnd: Math.max(CARD_GAP, viewportHeight - HEADER - 2 * CARD_GAP),
    onChange: (instance) => {
      // Mid-animation the list sweeps past other files; only report where it lands.
      if (animator.current?.animating) return
      const offset = (instance.scrollOffset ?? 0) + 1
      const item = instance.getVirtualItems().find((v) => v.end - CARD_GAP > offset)
      const file = item && files[item.index]
      if (file && file.id !== activeId) onActiveChange(file.id)
    },
  })

  // Collapsing a file whose header is stuck at the top would normally keep the
  // content *below* it in place, so the next file jumps under the cursor.
  // Instead, anchor the toggled file: its header stays where it was.
  const anchor = useRef<{ index: number; offset: number } | null>(null)
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) => {
    const pending = anchor.current
    if (pending?.index === item.index) {
      anchor.current = null
      instance.scrollToOffset(pending.offset)
      return false
    }
    // An animation re-reads its target every frame; don't shift under it.
    if (animator.current?.animating) return false
    return item.start < (instance.scrollOffset ?? 0) // default behaviour
  }

  const anchored = useCallback(
    (toggle: (file: FileDiff) => unknown) => (file: FileDiff) => {
      const index = files.indexOf(file)
      const start = virtualizer.measurementsCache[index]?.start
      const scrollTop = scrollRef.current?.scrollTop ?? 0
      anchor.current = start !== undefined && scrollTop > start ? { index, offset: start } : null
      toggle(file)
    },
    [files, virtualizer],
  )
  const onToggleViewed = useMemo(() => anchored(review.toggleViewed), [anchored, review.toggleViewed])
  const onToggleCollapsed = useMemo(() => anchored(review.toggleCollapsed), [anchored, review.toggleCollapsed])

  useImperativeHandle(
    ref,
    () => ({
      scrollToFile(id) {
        const index = files.findIndex((f) => f.id === id)
        if (index === -1 || !animator.current) return
        animator.current.scrollTo(
          () => virtualizer.getOffsetForIndex(index, 'start')?.[0] ?? 0,
          () => flashArrival(scrollRef.current?.querySelector(`[data-file-id="${CSS.escape(id)}"]`) ?? null),
        )
      },
      stepHunk(direction) {
        const container = scrollRef.current
        if (!container || !animator.current) return null
        // Measure from where an in-flight animation will land, so repeated
        // presses advance hunk by hunk instead of re-finding the same one.
        const base = animator.current.destination ?? container.scrollTop
        const containerTop = container.getBoundingClientRect().top
        const anchors = [...container.querySelectorAll<HTMLElement>('[data-hunk-start]')].map((el) => ({
          el,
          offset: el.getBoundingClientRect().top - containerTop + container.scrollTop - HUNK_OFFSET,
        }))
        const target =
          direction === 1 ? anchors.find((a) => a.offset > base + 2) : anchors.findLast((a) => a.offset < base - 2)
        if (!target) return null
        animator.current.scrollTo(
          () => target.offset,
          () => flashArrival(target.el),
        )
        return target.el.closest<HTMLElement>('[data-file-id]')?.dataset['fileId'] ?? null
      },
    }),
    [files, virtualizer],
  )

  return (
    <div className="diff-list" ref={scrollRef}>
      <div className="diff-list__inner" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const file = files[item.index]!
          const context = review.contextFor(file)
          return (
            <div
              key={item.key}
              ref={virtualizer.measureElement}
              data-index={item.index}
              className="diff-list__item"
              style={{ top: item.start, paddingBottom: CARD_GAP }}
            >
              <FileCard
                file={file}
                layout={layout}
                viewed={review.isViewed(file)}
                collapsed={review.isCollapsed(file)}
                active={file.id === activeId}
                oldRevision={result.oldRevision}
                newRevision={result.newRevision}
                fileLines={context.lines}
                expansions={context.expansions}
                onToggleViewed={onToggleViewed}
                onToggleCollapsed={onToggleCollapsed}
                onExpand={review.expand}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function useElementHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(() => setHeight(element.clientHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return height
}
