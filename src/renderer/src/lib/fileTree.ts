/**
 * Builds a GitHub-style folder tree from changed file paths. Single-child
 * directory chains are compacted (`src/core/git` becomes one node).
 */

export interface DirNode {
  readonly type: 'dir'
  readonly name: string
  readonly path: string
  readonly children: readonly TreeNode[]
}

export interface FileNode {
  readonly type: 'file'
  readonly name: string
  readonly path: string
}

export type TreeNode = DirNode | FileNode

interface MutableDir {
  name: string
  path: string
  dirs: Map<string, MutableDir>
  files: string[]
}

export function buildFileTree(paths: readonly string[]): TreeNode[] {
  const root: MutableDir = { name: '', path: '', dirs: new Map(), files: [] }
  for (const path of paths) {
    const parts = path.split('/')
    const fileName = parts.pop()!
    let dir = root
    for (const part of parts) {
      let next = dir.dirs.get(part)
      if (!next) {
        next = { name: part, path: dir.path ? `${dir.path}/${part}` : part, dirs: new Map(), files: [] }
        dir.dirs.set(part, next)
      }
      dir = next
    }
    dir.files.push(fileName)
  }
  return freeze(root)
}

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)

function freeze(dir: MutableDir): TreeNode[] {
  const dirs = [...dir.dirs.values()].map(compact).sort(byName)
  const files: FileNode[] = dir.files
    .map((name) => ({ type: 'file' as const, name, path: dir.path ? `${dir.path}/${name}` : name }))
    .sort(byName)
  return [...dirs, ...files]
}

function compact(dir: MutableDir): DirNode {
  let current = dir
  let name = dir.name
  while (current.files.length === 0 && current.dirs.size === 1) {
    current = current.dirs.values().next().value!
    name = `${name}/${current.name}`
  }
  return { type: 'dir', name, path: current.path, children: freeze(current) }
}

/** File paths in tree display order (dirs first, alphabetical). */
export function flattenFiles(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((node) => (node.type === 'file' ? [node.path] : flattenFiles(node.children)))
}
