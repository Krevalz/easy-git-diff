import './RepoAvatar.css'

/** Muted hues that sit well on the dark theme; picked deterministically per repo. */
const HUES = [212, 262, 330, 24, 150, 190, 45, 290]

function hueFor(name: string): number {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return HUES[hash % HUES.length]!
}

/** A lettered tile that makes each repository recognizable at a glance. */
export function RepoAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const hue = hueFor(name)
  return (
    <span
      className="repo-avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.44),
        color: `hsl(${hue} 70% 78%)`,
        background: `hsl(${hue} 35% 22%)`,
        boxShadow: `inset 0 0 0 1px hsl(${hue} 40% 32%)`,
      }}
      aria-hidden="true"
    >
      {name.replace(/^[^a-z0-9]+/i, '').charAt(0).toUpperCase() || '?'}
    </span>
  )
}
