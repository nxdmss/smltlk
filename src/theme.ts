import { createContext, useContext } from 'react';

// Keep the guest app in sync with shifts/src/app/globals.css.
export const colors = {
  bg: '#FFFFFF', text: '#0B0C0D', muted: '#696D72', secondary: '#565960',
  panel: '#F7F7F5', panelSoft: '#F3F3F0', line: '#E4E5E2', outline: '#DDDFDA',
  red: '#FA4713', redDeep: '#CB3508', orange: '#FA4713', aqua: '#6BCBDD',
  pink: '#FF5597', tint: '#DFF5F8', peach: '#FFEBE3',
  white: '#FFFFFF', ink: '#0B0C0D', backdrop: 'rgba(10,12,13,0.42)',
};
type Palette = typeof colors;
export const darkColors: Palette = {
  ...colors,
  bg: '#101113', text: '#E9EAEC', muted: '#A7ACB3', secondary: '#B8BDC4',
  panel: '#191B1E', panelSoft: '#222529', line: '#303338', outline: '#41454B',
  red: '#FF8456', redDeep: '#FFA17E', orange: '#FF7845', aqua: '#55CBE5',
  pink: '#F67EAF', tint: '#153941', peach: '#47261C', backdrop: 'rgba(0,0,0,0.65)',
};
export type Theme = 'light' | 'dark' | 'system';
export const ThemeContext = createContext<Palette>(colors);
export function useColors() {
  return useContext(ThemeContext);
}

export function themed<T>(factory: (palette: Palette) => T) {
  const light = factory(colors);
  const dark = factory(darkColors);
  return function useStyles() {
    return useColors() === darkColors ? dark : light;
  };
}

export const fonts = {
  regular: 'GolosText_400Regular',
  medium: 'GolosText_500Medium',
  semibold: 'GolosText_600SemiBold',
  bold: 'GolosText_700Bold',
  black: 'GolosText_800ExtraBold',
} as const;
export const layout = { maxWidth: 1264 } as const;
