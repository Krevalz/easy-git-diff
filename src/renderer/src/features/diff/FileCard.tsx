import { memo, useCallback, useMemo, type ReactNode } from 'react'
import type { CollapseReason, FileDiff, Revision } from '../../../../shared/domain'
import { displayText, useFileHighlight } from '../../highlight/useFileHighlight'
import { buildRows, type Expansions, type GapDirection, type GapRow } from '../../lib/rows'
import { computeEmphasis } from '../../lib/wordDiff'
import { Icon } from '../../ui/Icon'
import { displayPath } from '../../ui/clipboard'
import { CopyButton } from '../../ui/CopyButton'
import { StatusBadge } from '../../ui/StatusBadge'
import { DiffTable, type Layout } from './DiffTable'
import { ImageDiff, isImageFile } from './ImageDiff'

export interface FileCardProps {
  readonly file: FileDiff
  readonly layout: Layout
  readonly viewed: boolean
  readonly collapsed: boolean
  readonly active: boolean
  readonly oldRevision: Revision
  readonly newRevision: Revision
  readonly fileLines: readonly string[] | null
  readonly expansions: Expansions
  readonly onToggleViewed: (file: FileDiff) => void
  readonly onToggleCollapsed: (file: FileDiff) => void
  readonly onExpand: (file: FileDiff, gapIndex: number, gapLength: number | null, direction: GapDirection) => void
}

export const FileCard = memo(function FileCard(props: FileCardProps) {
  const { file, viewed, collapsed, active, onToggleViewed, onToggleCollapsed } = props

  return (
    <article className={`file ${active ? 'file--active' : ''}`} data-file-id={file.id}>
      {/* The whole header toggles collapse; the chevron button keeps it keyboard-accessible. */}
      <header className="file__header" onClick={() => onToggleCollapsed(file)}>
        <button
          className="file__toggle"
          onClick={(e) => {
            e.stopPropagation()
            onToggleCollapsed(file)
          }}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand file' : 'Collapse file'}
        >
          <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} />
        </button>
        <StatusBadge status={file.status} />
        <FilePath file={file} />
        <CopyButton text={displayPath(file)} label="Copy file path" className="file__copy" />
        <span className="file__stats">
          {file.additions > 0 && <span className="add-count">+{file.additions}</span>}
          {file.deletions > 0 && <span className="del-count">−{file.deletions}</span>}
        </span>
        <label className={`file__viewed ${viewed ? 'file__viewed--on' : ''}`} onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={viewed} onChange={() => onToggleViewed(file)} />
          <span className="file__viewed-box">{viewed && <Icon name="check" size={12} />}</span>
          Viewed
        </label>
      </header>
      {!collapsed && <FileBody {...props} />}
      {collapsed && !viewed && file.collapseReason && (
        <button className="file__load" onClick={() => onToggleCollapsed(file)}>
          {COLLAPSE_COPY[file.collapseReason](file)} <span className="file__load-link">Load diff</span>
        </button>
      )}
    </article>
  )
})

const COLLAPSE_COPY: Record<CollapseReason, (file: FileDiff) => string> = {
  generated: () => 'Generated file.',
  large: (file) => `Large diff — ${(file.additions + file.deletions).toLocaleString()} lines changed.`,
  deleted: () => 'This file was deleted.',
}

function FilePath({ file }: { file: FileDiff }) {
  const moved = (file.status === 'renamed' || file.status === 'copied') && file.oldPath !== file.newPath
  return (
    <span className="file__path" title={file.id}>
      {moved && (
        <>
          <span className="file__path-old">{file.oldPath}</span>
          <span className="file__path-arrow">→</span>
        </>
      )}
      <span>{file.newPath ?? file.oldPath}</span>
    </span>
  )
}

function FileBody({ file, layout, oldRevision, newRevision, fileLines, expansions, onExpand }: FileCardProps) {
  if (file.isTooLarge) {
    return <Notice>Diff too large to display.</Notice>
  }
  if (file.isBinary && isImageFile(file)) {
    return <ImageDiff file={file} oldRevision={oldRevision} newRevision={newRevision} />
  }
  if (file.isBinary) {
    return <Notice>Binary file not shown.</Notice>
  }
  if (file.hunks.length === 0) {
    return <Notice>{emptyDiffMessage(file)}</Notice>
  }
  return <TextDiff file={file} layout={layout} fileLines={fileLines} expansions={expansions} onExpand={onExpand} />
}

function TextDiff({
  file,
  layout,
  fileLines,
  expansions,
  onExpand,
}: Pick<FileCardProps, 'file' | 'layout' | 'fileLines' | 'expansions' | 'onExpand'>) {
  const expandable = file.status !== 'added' && file.status !== 'deleted'
  const rows = useMemo(
    () => buildRows({ hunks: file.hunks, expansions, fileLines, expandable }),
    [file.hunks, expansions, fileLines, expandable],
  )
  const emphasis = useMemo(() => computeEmphasis(rows, (line) => displayText(line.text)), [rows])
  const tokens = useFileHighlight(file, fileLines)
  const handleExpand = useCallback(
    (gap: GapRow, direction: GapDirection) => onExpand(file, gap.gap.index, gap.gap.length, direction),
    [file, onExpand],
  )
  return (
    <div className="file__body">
      <DiffTable rows={rows} layout={layout} tokens={tokens} emphasis={emphasis} onExpand={handleExpand} />
    </div>
  )
}

function emptyDiffMessage(file: FileDiff): string {
  if (file.oldMode && file.newMode && file.oldMode !== file.newMode) {
    return `File mode changed from ${file.oldMode} to ${file.newMode}.`
  }
  if (file.status === 'renamed') return 'File renamed without changes.'
  if (file.status === 'copied') return 'File copied without changes.'
  if (file.status === 'added') return 'Empty file added.'
  if (file.status === 'deleted') return 'Empty file deleted.'
  return 'No content changes.'
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="file__notice">{children}</div>
}
