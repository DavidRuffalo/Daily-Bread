import { createTheme } from '@mui/material/styles'

// Placeholder styling (see docs/redesign.md). Components read colors, fonts,
// and shape from here, so a restyle only needs changes in this file.
export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#8a5a2b' },
    secondary: { main: '#5f7a5a' },
    background: { default: '#f6f2eb', paper: '#ffffff' },
  },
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
      },
    },
    MuiButton: { defaultProps: { disableElevation: true } },
  },
})
