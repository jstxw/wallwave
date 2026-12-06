// Colours for the 3D scene, per theme. Keep in sync with the CSS variables in src/theme.css.
export type ThemeName = 'light' | 'dark'

export interface Palette {
  background: string
  floor: string
  gridCell: string
  gridSection: string
  text: string
  accent: string
  tx: string
  rx: string
  person: string
  personDark: string
  wall: string
  wallEdge: string
  selected: string
  waveCrest: string
  waveTrough: string
  pathDirect: string
  pathReflected: string
  pathTransmitted: string
}

export const palettes: Record<ThemeName, Palette> = {
  light: {
    background: '#eef1f5',
    floor: '#e7ebf1',
    gridCell: '#d6dce6',
    gridSection: '#c3cbd8',
    text: '#111418',
    accent: '#2f6bff',
    tx: '#f0614f',
    rx: '#2f6bff',
    person: '#5f6b7d',
    personDark: '#46505f',
    wall: '#9aa4b2',
    wallEdge: '#7d8796',
    selected: '#111418',
    waveCrest: '#2f6bff',
    waveTrough: '#9b6bff',
    pathDirect: '#2f6bff',
    pathReflected: '#9b6bff',
    pathTransmitted: '#f59e0b',
  },
  dark: {
    background: '#111316',
    floor: '#16181c',
    gridCell: '#23262c',
    gridSection: '#2f333a',
    text: '#f2f4f7',
    accent: '#6b93ff',
    tx: '#ff7a66',
    rx: '#6b93ff',
    person: '#9aa6b8',
    personDark: '#788497',
    wall: '#7d8796',
    wallEdge: '#a3acb9',
    selected: '#f2f4f7',
    waveCrest: '#6b93ff',
    waveTrough: '#b48cff',
    pathDirect: '#6b93ff',
    pathReflected: '#b48cff',
    pathTransmitted: '#fbbf24',
  },
}
