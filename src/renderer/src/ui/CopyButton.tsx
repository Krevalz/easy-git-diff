import { useEffect, useState, type MouseEvent } from 'react'
import { copyText } from './clipboard'
import { Icon } from './Icon'

const CONFIRM_MS = 1500

/** Icon button that copies `text`, confirming with a checkmark. */
export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const onClick = async (event: MouseEvent): Promise<void> => {
    event.stopPropagation() // e.g. don't toggle the file header it sits in
    if (await copyText(text)) setCopied(true)
  }

  return (
    <button
      className={`copy-button ${copied ? 'copy-button--copied' : ''} ${className ?? ''}`}
      onClick={(e) => void onClick(e)}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} />
    </button>
  )
}
