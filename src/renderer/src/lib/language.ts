/**
 * Maps a file path to a syntax-highlighting language id, given the ids and
 * aliases the highlighter knows about.
 */

const EXTENSION_OVERRIDES: Readonly<Record<string, string>> = {
  mjs: 'javascript',
  cjs: 'javascript',
  mts: 'typescript',
  cts: 'typescript',
  h: 'c',
  hpp: 'cpp',
  hh: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  kt: 'kotlin',
  kts: 'kotlin',
  gradle: 'groovy',
  yml: 'yaml',
  zsh: 'shellscript',
  bash: 'shellscript',
  sh: 'shellscript',
  env: 'dotenv',
  htm: 'html',
  svg: 'xml',
  plist: 'xml',
  csproj: 'xml',
}

const FILENAME_OVERRIDES: Readonly<Record<string, string>> = {
  dockerfile: 'docker',
  makefile: 'make',
  gnumakefile: 'make',
  cmakelists: 'cmake',
  gemfile: 'ruby',
  rakefile: 'ruby',
  podfile: 'ruby',
  '.gitignore': 'shellscript',
  '.npmrc': 'ini',
  '.editorconfig': 'ini',
  'tsconfig.json': 'jsonc',
}

export function detectLanguage(path: string, known: ReadonlySet<string>): string | null {
  const fileName = (path.split('/').pop() ?? '').toLowerCase()
  const stem = fileName.replace(/\.txt$/, '')
  const candidates = [FILENAME_OVERRIDES[fileName], FILENAME_OVERRIDES[stem]]

  const dot = fileName.lastIndexOf('.')
  if (dot !== -1) {
    const ext = fileName.slice(dot + 1)
    candidates.push(EXTENSION_OVERRIDES[ext], ext)
  }
  if (fileName.startsWith('dockerfile')) candidates.push('docker')

  return candidates.find((c): c is string => c !== undefined && known.has(c)) ?? null
}
