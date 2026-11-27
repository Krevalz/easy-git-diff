import type { RefList, RepoSession } from '../../../../shared/domain'
import { Icon } from '../../ui/Icon'
import type { Layout } from '../diff/DiffTable'
import { RefPicker } from './RefPicker'
import { RepoSwitcher } from './RepoSwitcher'
import type { Comparison } from './useComparison'

interface TitleBarProps {
  readonly session: RepoSession
  readonly refs: RefList
  readonly comparison: Comparison
  readonly layout: Layout
  readonly onLayoutChange: (layout: Layout) => void
  readonly stats: { files: number; additions: number; deletions: number; viewed: number } | null
  readonly loading: boolean
}

/**
 * The window's title bar (the native one is hidden). Empty space drags the
 * window; double-clicking it zooms, like any macOS title bar.
 */
export function TitleBar({ session, refs, comparison, layout, onLayoutChange, stats, loading }: TitleBarProps) {
  return (
    <header className="titlebar">
      <RepoSwitcher session={session} />
      <span className="titlebar__divider" />
      <div className="titlebar__refs">
        <RefPicker
          label="base"
          value={comparison.base}
          refs={refs.refs}
          currentBranch={refs.currentBranch}
          onChange={comparison.setBase}
        />
        <Icon name="arrowLeft" className="titlebar__arrow" />
        <RefPicker
          label="compare"
          value={comparison.compare}
          refs={refs.refs}
          currentBranch={refs.currentBranch}
          onChange={comparison.setCompare}
        />
      </div>

      {stats && (
        <div className="titlebar__stats">
          <span>
            {stats.files} {stats.files === 1 ? 'file' : 'files'}
          </span>
          <span className="add-count">+{stats.additions.toLocaleString()}</span>
          <span className="del-count">−{stats.deletions.toLocaleString()}</span>
          <span className="titlebar__viewed">
            <progress max={Math.max(stats.files, 1)} value={stats.viewed} />
            {stats.viewed}/{stats.files} viewed
          </span>
        </div>
      )}
      <span className="titlebar__spinner">{loading && <span className="spinner" aria-label="Loading" />}</span>

      <div className="titlebar__options">
        <label
          className={`toggle ${comparison.canIncludeWorkingTree ? '' : 'toggle--disabled'}`}
          title={
            comparison.canIncludeWorkingTree
              ? 'Include staged, unstaged and untracked changes'
              : 'Only available when comparing the checked-out branch'
          }
        >
          <input
            type="checkbox"
            disabled={!comparison.canIncludeWorkingTree}
            checked={comparison.includeWorkingTree}
            onChange={(e) => comparison.setIncludeWorkingTree(e.target.checked)}
          />
          Uncommitted
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={comparison.ignoreWhitespace}
            onChange={(e) => comparison.setIgnoreWhitespace(e.target.checked)}
          />
          Hide whitespace
        </label>
        <div className="segmented" role="radiogroup" aria-label="Layout">
          {(['unified', 'split'] as const).map((option) => (
            <button
              key={option}
              role="radio"
              aria-checked={layout === option}
              className={`segmented__option ${layout === option ? 'segmented__option--on' : ''}`}
              onClick={() => onLayoutChange(option)}
            >
              {option === 'unified' ? 'Unified' : 'Split'}
            </button>
          ))}
        </div>
      </div>
    </header>
  )
}
