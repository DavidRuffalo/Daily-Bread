import { createTheme } from '@mui/material/styles'

// Colors that carry meaning in goals and check-ins. `main` is for marks and
// text, `soft` for fills behind them, and `contrastText` for text on `main`.
type GrowthColor = { main: string; soft: string; contrastText: string }
// Method colors also drive buttons and fields, which need hover shades.
type MethodColor = GrowthColor & { dark: string; light: string }
type MethodColors = { checkoff: MethodColor; tally: MethodColor; measure: MethodColor; campaign: MethodColor }
type MethodOverrides = { checkoff: true; tally: true; measure: true; campaign: true }
type GrowthColors = {
  soil: GrowthColor
  sprout: GrowthColor
  harvest: GrowthColor
  pending: GrowthColor
  // Misses and inactive states. Never error red.
  neutral: GrowthColor
}
// Milliseconds. Every animation finishes within a second.
type Motion = { quick: number; grow: number; celebrate: number }

declare module '@mui/material/styles' {
  // MUI's types are extended by merging interfaces.
  // One identity per way of tracking, so goals differ at a glance. Campaigns
  // have their own, whatever they count.
  interface Palette extends GrowthColors, MethodColors {}
  interface PaletteOptions extends Partial<GrowthColors>, Partial<MethodColors> {}
  interface Theme { motion: Motion }
  interface ThemeOptions { motion?: Motion }
}

declare module '@mui/material/Button' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ButtonPropsColorOverrides extends MethodOverrides {}
}
declare module '@mui/material/Chip' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ChipPropsColorOverrides extends MethodOverrides {}
}
declare module '@mui/material/TextField' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TextFieldPropsColorOverrides extends MethodOverrides {}
}

// Placeholder styling (see docs/redesign.md). Components read colors, fonts,
// and shape from here, so a restyle only needs changes in this file.
export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#8a5a2b' },
    secondary: { main: '#5f7a5a' },
    background: { default: '#f6f2eb', paper: '#ffffff' },
    soil: { main: '#7a5130', soft: '#efe3d3', contrastText: '#ffffff' },
    sprout: { main: '#47703d', soft: '#e2eedb', contrastText: '#ffffff' },
    harvest: { main: '#8f6210', soft: '#faedc9', contrastText: '#ffffff' },
    pending: { main: '#4d6a85', soft: '#e3ebf3', contrastText: '#ffffff' },
    neutral: { main: '#6b655c', soft: '#ece9e3', contrastText: '#ffffff' },
    // Checked for separation under color-vision differences. `main` is for marks,
    // large figures and buttons; small text on `soft` stays in the text color.
    checkoff: { main: '#007f9a', dark: '#00607a', light: '#3a9fb5', soft: '#e3f3f7', contrastText: '#ffffff' },
    tally: { main: '#a85a00', dark: '#854600', light: '#c47f2e', soft: '#fbeedc', contrastText: '#ffffff' },
    measure: { main: '#5b48b8', dark: '#443595', light: '#7f70cc', soft: '#ebe8f8', contrastText: '#ffffff' },
    campaign: { main: '#b42d62', dark: '#8f1f4b', light: '#cc5a86', soft: '#fae6ee', contrastText: '#ffffff' },
  },
  motion: { quick: 150, grow: 600, celebrate: 900 },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Long names and emails wrap instead of widening the page (#18).
        body: { overflowWrap: 'anywhere' },
        // Nothing moves for someone who asked for less motion; results still appear.
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '1ms !important', animationDelay: '0ms !important',
            animationIterationCount: '1 !important', transitionDuration: '1ms !important',
            transitionDelay: '0ms !important', scrollBehavior: 'auto !important',
          },
        },
      },
    },
    MuiButton: { defaultProps: { disableElevation: true } },
  },
})
