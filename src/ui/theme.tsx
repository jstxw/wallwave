import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { palettes, type Palette, type ThemeName } from '../palette'

const STORAGE_KEY = 'wallwave-theme'

function initialTheme(): ThemeName {
  if (typeof window === 'undefined') return 'light'
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const ThemeContext = createContext<{ theme: ThemeName; palette: Palette; setTheme: (t: ThemeName) => void; toggleTheme: () => void }>({
  theme: 'light', palette: palettes.light, setTheme: () => {}, toggleTheme: () => {},
})

/** Sets data-theme on <html> (used by theme.css and by Glisse) and remembers the choice. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(initialTheme)
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const setTheme = useCallback((t: ThemeName) => { setThemeState(t); window.localStorage.setItem(STORAGE_KEY, t) }, [])
  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme])
  const value = useMemo(() => ({ theme, palette: palettes[theme], setTheme, toggleTheme }), [theme, setTheme, toggleTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
/** Colours for the 3D scene in the current theme. */
export const usePalette = () => useContext(ThemeContext).palette
