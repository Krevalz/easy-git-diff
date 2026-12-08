/** Copies text to the system clipboard. Resolves false if the write was refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** The path a person means when they copy a file's path: new name for renames, old name for deletions. */
export function displayPath(file: { newPath: string | null; oldPath: string | null }): string {
  return file.newPath ?? file.oldPath ?? ''
}
