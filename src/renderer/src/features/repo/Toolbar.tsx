import type { RefList } from '../../../../shared/domain'
import { Icon } from '../../ui/Icon'
import type { Layout } from '../diff/DiffTable'
import { RefPicker } from './RefPicker'
import type { Comparison } from './useComparison'

interface ToolbarProps {
  readonly refs: RefList
  readonly comparison: Comparison
  readonly layout: Layout
  readonly onLayoutChange: (layout: Layout) => void
  readonly stats: { files: number; additions: number; deletions: number; viewed: number } | null
  readonly loading: boolean
}

export function Toolbar({ refs, comparison, layout, onLayoutChange, stats, loading }: ToolbarProps) {
  return (
    <header className="toolbar">
      <div className="toolbar__refs">
        <RefPicker
          label="base"
          value={comparison.base}
          refs={refs.refs}
          currentBranch={refs.currentBranch}
          onChange={comparison.setBase}
        />
        <Icon name="arrowLeft" className="toolbar__arrow" />
        <RefPicker
          label="compare"
          value={comparison.compare}
          refs={refs.refs}
          currentBranch={refs.currentBranch}
          onChange={comparison.setCompare}
        />
      </div>

      {stats && (
        <div className="toolbar__stats">
          <span>
            {stats.files} {stats.files === 1 ? 'file' : 'files'}
          </span>
          <span className="add-count">+{stats.additions.toLocaleString()}</span>
          <span className="del-count">−{stats.deletions.toLocaleString()}</span>
          <span className="toolbar__viewed">
            <progress max={Math.max(stats.files, 1)} value={stats.viewed} />
            {stats.viewed}/{stats.files} viewed
          </span>
        </div>
      )}
      <span className="toolbar__spinner">{loading && <span className="spinner" aria-label="Loading" />}</span>

      <div className="toolbar__options">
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
