import { useEffect, useState } from 'react'
import type { FileDiff, Revision } from '../../../../shared/domain'
import { api } from '../../api'

export const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i

export function isImageFile(file: FileDiff): boolean {
  return IMAGE_EXTENSIONS.test(file.newPath ?? file.oldPath ?? '')
}

interface ImageDiffProps {
  readonly file: FileDiff
  readonly oldRevision: Revision
  readonly newRevision: Revision
}

/** Before/after preview for binary image files. */
export function ImageDiff({ file, oldRevision, newRevision }: ImageDiffProps) {
  return (
    <div className="image-diff">
      {file.oldPath && <ImagePane label="Before" revision={oldRevision} path={file.oldPath} variant="del" />}
      {file.newPath && <ImagePane label="After" revision={newRevision} path={file.newPath} variant="add" />}
    </div>
  )
}

function ImagePane({ label, revision, path, variant }: { label: string; revision: Revision; path: string; variant: 'add' | 'del' }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  const [size, setSize] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api.invoke('repo:file-data-url', { revision, path }).then(
      (url) => current && setSrc(url),
      () => current && setSrc(null),
    )
    return () => {
      current = false
    }
  }, [revision, path])

  return (
    <figure className={`image-diff__pane image-diff__pane--${variant}`}>
      <figcaption>
        {label}
        {size && <span className="image-diff__size">{size}</span>}
      </figcaption>
      <div className="image-diff__canvas">
        {src === undefined ? (
          <div className="spinner" />
        ) : src === null ? (
          <span className="image-diff__missing">Preview unavailable</span>
        ) : (
          <img
            src={src}
            alt={`${label}: ${path}`}
            onLoad={(e) => setSize(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)}
          />
        )}
      </div>
    </figure>
  )
}
