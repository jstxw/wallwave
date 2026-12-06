import { memo } from 'react'
import { SegmentedControl } from 'glisse'
import type { ThemeName } from '../palette'
import ThemeToggle from './ThemeToggle'
import { Spec } from './fields'

export type Tab = 'scene' | 'results'

const views = [{ value: 'scene', label: <span className="segment-label">Scene</span> }, { value: 'results', label: <span className="segment-label">Results</span> }]

/**
 * Floating top bar on a 3-column grid: the wordmark on the left, the view switch (a Glisse SegmentedControl whose
 * thumb is a glass lens) centred on the window, the light/dark switch on the right. Both controls are 40 px.
 */
function TopBar({ tab, onTab, theme, onToggleTheme }: {
  tab: Tab; onTab: (tab: Tab) => void; theme: ThemeName; onToggleTheme: () => void
}) {
  return <header className="topbar" data-intro-children="">
    <span className="wordmark" data-intro-ripple="">wallwave</span>
    <Spec><SegmentedControl className="view-switch" aria-label="View" size="lg" items={views} value={tab} onValueChange={value => onTab(value as Tab)}/></Spec>
    <ThemeToggle theme={theme} onToggle={onToggleTheme}/>
  </header>
}

export default memo(TopBar)
