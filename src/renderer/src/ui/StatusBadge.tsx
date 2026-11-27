import type { FileStatus } from '../../../shared/domain'
import './StatusBadge.css'

const STATUS_LABEL: Record<FileStatus, string> = {
  added: 'A',
  deleted: 'D',
  modified: 'M',
  renamed: 'R',
  copied: 'C',
}

export function StatusBadge({ status }: { status: FileStatus }) {
  return (
    <span className={`status status--${status}`} title={status}>
      {STATUS_LABEL[status]}
    </span>
  )
}
