import type { ReactNode } from 'react'
import Stack from '@mui/material/Stack'

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const

// The top bar shows the page title, so the page's h1 is for screen readers
// only. Optional actions (like "New group") sit right-aligned above the cards.
export default function PageHeading({ title, id, actions }: { title: string; id?: string; actions?: ReactNode }) {
  return (
    <>
      <h1 id={id} style={visuallyHidden}>{title}</h1>
      {actions && (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {actions}
        </Stack>
      )}
    </>
  )
}
