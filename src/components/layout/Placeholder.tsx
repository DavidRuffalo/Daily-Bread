import type { ReactNode } from 'react'
import Box from '@mui/material/Box'

// Marks copy or graphics that aren't final, so they're easy to spot on screen
// and to find in code (search for "<Placeholder").
export default function Placeholder({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      title="Placeholder"
      sx={{
        display: 'inline-block',
        px: 1,
        border: '1px dashed',
        borderColor: 'text.disabled',
        borderRadius: 1,
        color: 'text.secondary',
        fontStyle: 'italic',
      }}
    >
      {children}
    </Box>
  )
}
