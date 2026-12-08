/** Small inline SVG icon set (16×16 grid, stroke-based). */

const PATHS = {
  chevronRight: 'M6 4l4 4-4 4',
  chevronDown: 'M4 6l4 4 4-4',
  expandUp: 'M4 10l4-4 4 4',
  expandDown: 'M4 6l4 4 4-4',
  unfold: 'M5 5.5l3-3 3 3M5 10.5l3 3 3-3M8 2.5v11',
  check: 'M3.5 8.5l3 3 6-7',
  folder: 'M2 4.5h4l1.5 1.5H14v6.5H2z',
  file: 'M4 2h5l3 3v9H4zM9 2v3h3',
  search: 'M7 12A5 5 0 107 2a5 5 0 000 10zM10.5 10.5L14 14',
  arrowLeft: 'M13 8H3M7 4L3 8l4 4',
  repo: 'M3 2.5h9.5v9H4.5a1.5 1.5 0 000 3h8M3 2.5v10.5',
  close: 'M4 4l8 8M12 4l-8 8',
  copy: 'M5.5 5.5h7v8h-7zM3.5 10.5v-8h7',
  plus: 'M8 3v10M3 8h10',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
