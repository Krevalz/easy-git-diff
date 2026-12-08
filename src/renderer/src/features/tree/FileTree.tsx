import { memo, useEffect, useRef, useState } from 'react'
import type { FileDiff } from '../../../../shared/domain'
import type { TreeNode } from '../../lib/fileTree'
import { Icon } from '../../ui/Icon'
import { StatusBadge } from '../../ui/StatusBadge'
import './FileTree.css'

interface FileTreeProps {
  readonly nodes: readonly TreeNode[]
  readonly filesById: ReadonlyMap<string, FileDiff>
  readonly activeId: string | null
  readonly isViewed: (file: FileDiff) => boolean
  readonly onSelect: (id: string) => void
  /** Right-click on a file copies its path. */
  readonly onCopyPath: (file: FileDiff) => void
}

export const FileTree = memo(function FileTree(props: FileTreeProps) {
  const [collapsedDirs, setCollapsedDirs] = useState<ReadonlySet<string>>(new Set())
  const toggleDir = (path: string): void =>
    setCollapsedDirs((prev) => {
      const next = new Set(prev)
      if (!next.delete(path)) next.add(path)
      return next
    })

  // Keep the active file visible as keyboard navigation moves through the list.
  const treeRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    treeRef.current?.querySelector('.tree__row--active')?.scrollIntoView({ block: 'nearest' })
  }, [props.activeId])

  return (
    <ul className="tree" role="tree" ref={treeRef}>
      <TreeLevel {...props} nodes={props.nodes} depth={0} collapsedDirs={collapsedDirs} onToggleDir={toggleDir} />
    </ul>
  )
})

interface TreeLevelProps extends FileTreeProps {
  readonly depth: number
  readonly collapsedDirs: ReadonlySet<string>
  readonly onToggleDir: (path: string) => void
}

function TreeLevel(props: TreeLevelProps) {
  const { nodes, depth, collapsedDirs, onToggleDir, filesById, activeId, isViewed, onSelect, onCopyPath } = props
  const indent = { paddingLeft: 8 + depth * 14 }

  return nodes.map((node) => {
    if (node.type === 'dir') {
      const open = !collapsedDirs.has(node.path)
      return (
        <li key={node.path} role="treeitem" aria-expanded={open}>
          <button className="tree__row tree__row--dir" style={indent} onClick={() => onToggleDir(node.path)}>
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
            <Icon name="folder" size={14} className="tree__folder" />
            <span className="tree__name">{node.name}</span>
          </button>
          {open && (
            <ul role="group">
              <TreeLevel {...props} nodes={node.children} depth={depth + 1} />
            </ul>
          )}
        </li>
      )
    }

    const file = filesById.get(node.path)
    if (!file) return null
    const viewed = isViewed(file)
    return (
      <li key={node.path} role="treeitem">
        <button
          className={`tree__row tree__row--file ${file.id === activeId ? 'tree__row--active' : ''} ${viewed ? 'tree__row--viewed' : ''}`}
          style={indent}
          onClick={() => onSelect(file.id)}
          onMouseDown={(e) => e.preventDefault()} // don't leave a focus ring behind when keyboard nav moves on
          onContextMenu={(e) => {
            e.preventDefault()
            onCopyPath(file)
          }}
          title={`${file.id}\nRight-click to copy path`}
        >
          <StatusBadge status={file.status} />
          <span className="tree__name">{node.name}</span>
          {viewed ? (
            <Icon name="check" size={12} className="tree__check" />
          ) : (
            <span className="tree__stats">
              {file.additions > 0 && <span className="add-count">+{file.additions}</span>}
              {file.deletions > 0 && <span className="del-count">−{file.deletions}</span>}
            </span>
          )}
        </button>
      </li>
    )
  })
}
