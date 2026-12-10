import { memo } from 'react'
import type { DiffLine, Hunk } from '../../../../shared/domain'
import type { Token } from '../../highlight/highlighter'
import { displayText, type FileTokens } from '../../highlight/useFileHighlight'
import { toSplitRows, type GapDirection, type GapRow, type Row } from '../../lib/rows'
import { splitByRanges, type Emphasis, type Range } from '../../lib/wordDiff'
import { Icon } from '../../ui/Icon'

export type Layout = 'unified' | 'split'

interface DiffTableProps {
  readonly rows: readonly Row[]
  readonly layout: Layout
  readonly tokens: FileTokens | null
  /** Changed words within paired add/del lines. */
  readonly emphasis: Emphasis
  readonly onExpand: (gap: GapRow, direction: GapDirection) => void
}

export const DiffTable = memo(function DiffTable({ rows, layout, tokens, emphasis, onExpand }: DiffTableProps) {
  return layout === 'unified' ? (
    <table className="diff diff--unified">
      <colgroup>
        <col className="diff__num-col" />
        <col className="diff__num-col" />
        <col />
      </colgroup>
      <tbody>
        {rows.map((row, i) =>
          row.type === 'gap' ? (
            <GapLine key={`g${row.gap.index}`} row={row} numCols={2} codeCols={1} onExpand={onExpand} />
          ) : (
            <tr key={i} className={`diff__row diff__row--${row.line.kind}`}>
              <td className="diff__num">{row.line.oldLine}</td>
              <td className="diff__num">{row.line.newLine}</td>
              <CodeCell line={row.line} tokens={lineTokens(row.line, tokens)} ranges={emphasis.get(row.line)} />
            </tr>
          ),
        )}
      </tbody>
    </table>
  ) : (
    <table className="diff diff--split">
      <colgroup>
        <col className="diff__num-col" />
        <col />
        <col className="diff__num-col" />
        <col />
      </colgroup>
      <tbody>
        {toSplitRows(rows).map((row, i) =>
          row.type === 'gap' ? (
            <GapLine key={`g${row.gap.index}`} row={row} numCols={1} codeCols={3} onExpand={onExpand} />
          ) : (
            <tr key={i} className="diff__row">
              <SplitHalf line={row.left} side="old" tokens={tokens} emphasis={emphasis} />
              <SplitHalf line={row.right} side="new" tokens={tokens} emphasis={emphasis} />
            </tr>
          ),
        )}
      </tbody>
    </table>
  )
})

function SplitHalf({
  line,
  side,
  tokens,
  emphasis,
}: {
  line: DiffLine | null
  side: 'old' | 'new'
  tokens: FileTokens | null
  emphasis: Emphasis
}) {
  if (!line) {
    return (
      <>
        <td className="diff__num diff__empty" />
        <td className="diff__code diff__empty" />
      </>
    )
  }
  const kind = line.kind === 'context' ? 'context' : line.kind
  return (
    <>
      <td className={`diff__num diff__cell--${kind}`}>{side === 'old' ? line.oldLine : line.newLine}</td>
      <CodeCell
        line={line}
        tokens={lineTokens(line, tokens, side)}
        ranges={emphasis.get(line)}
        className={`diff__cell--${kind}`}
      />
    </>
  )
}

const MARKERS: Record<DiffLine['kind'], string> = { add: '+', del: '-', context: ' ' }

function CodeCell({
  line,
  tokens,
  ranges,
  className,
}: {
  line: DiffLine
  tokens: Token[] | undefined
  ranges: readonly Range[] | undefined
  className?: string
}) {
  const text = displayText(line.text)
  const segments = splitByRanges(tokens ?? [{ content: text }], ranges ?? [], text.length)
  return (
    <td className={`diff__code ${className ?? ''}`}>
      <span className="diff__marker" aria-hidden="true">
        {MARKERS[line.kind]}
      </span>
      {segments.map((segment, i) => (
        <span
          key={i}
          className={segment.changed ? wordClass(line.kind, segments[i - 1]?.changed, segments[i + 1]?.changed) : undefined}
          style={segment.color ? { color: segment.color } : undefined}
        >
          {segment.content}
        </span>
      ))}
      {line.noNewline && <span className="diff__no-newline" title="No newline at end of file">⏎</span>}
    </td>
  )
}

/** A changed run can span several syntax tokens: only its outer ends are rounded. */
function wordClass(kind: DiffLine['kind'], prevChanged: boolean | undefined, nextChanged: boolean | undefined): string {
  return [
    'diff__word',
    `diff__word--${kind}`,
    prevChanged ? '' : 'diff__word--start',
    nextChanged ? '' : 'diff__word--end',
  ].join(' ')
}

/** Picks tokens for a line: deletions read the old side, everything else the new side. */
function lineTokens(line: DiffLine, tokens: FileTokens | null, side?: 'old' | 'new'): Token[] | undefined {
  if (!tokens) return undefined
  const useOld = side ? side === 'old' : line.kind === 'del'
  return useOld ? tokens.old.get(line.oldLine!) : tokens.new.get(line.newLine!)
}

const DIRECTION_ICON = { up: 'expandUp', down: 'expandDown', all: 'unfold' } as const
const DIRECTION_LABEL = { up: 'Expand up', down: 'Expand down', all: 'Expand all' } as const

function GapLine({
  row,
  numCols,
  codeCols,
  onExpand,
}: {
  row: GapRow
  numCols: number
  codeCols: number
  onExpand: DiffTableProps['onExpand']
}) {
  const hidden = row.hidden === null || row.hidden > 0
  return (
    // The row carrying a hunk's `@@` header is its navigation anchor (n/p).
    <tr className={`diff__gap ${hidden ? '' : 'diff__gap--header-only'}`} data-hunk-start={row.hunk ? true : undefined}>
      <td className="diff__gap-actions" colSpan={numCols}>
        {row.directions.map((direction) => (
          <button
            key={direction}
            className="diff__expand"
            title={DIRECTION_LABEL[direction]}
            aria-label={DIRECTION_LABEL[direction]}
            onClick={() => onExpand(row, direction)}
          >
            <Icon name={DIRECTION_ICON[direction]} size={14} />
          </button>
        ))}
      </td>
      <td className="diff__gap-text" colSpan={codeCols}>
        {row.hunk ? hunkHeader(row.hunk) : ''}
      </td>
    </tr>
  )
}

function hunkHeader(h: Hunk): string {
  return `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@ ${h.section}`.trimEnd()
}
