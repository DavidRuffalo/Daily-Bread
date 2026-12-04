// Editor beside its preview. On narrow screens a switch shows one at a time,
// keeping both so nothing is lost.
import { useState, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'

type Props = {
  editor: ReactNode
  preview: ReactNode
  // Inside a full-screen dialog there is no top bar to stay below.
  inDialog?: boolean
}

export default function StudioLayout({ editor, preview, inDialog = false }: Props) {
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const shown = (which: 'edit' | 'preview') => ({ xs: view === which ? 'block' : 'none', md: 'block' })
  return (
    <Box>
      <ToggleButtonGroup exclusive fullWidth size="small" value={view} aria-label="Edit or preview"
        onChange={(_, next) => next && setView(next)} sx={{ display: { md: 'none' }, mb: 2, '& .MuiToggleButton-root': { color: 'text.primary' } }}>
        <ToggleButton value="edit">Edit</ToggleButton>
        <ToggleButton value="preview">Preview</ToggleButton>
      </ToggleButtonGroup>
      <Box sx={{ display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 6fr) minmax(0, 5fr)' } }}>
        <Box sx={{ display: shown('edit'), minWidth: 0 }}>{editor}</Box>
        <Box tabIndex={0} role="region" aria-label="Preview" sx={{
          display: shown('preview'), minWidth: 0, position: { md: 'sticky' }, top: { md: inDialog ? 0 : 80 },
          maxHeight: { md: inDialog ? 'calc(100vh - 180px)' : 'calc(100vh - 96px)' }, overflowY: { md: 'auto' },
          border: 2, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 1, p: 1.5,
        }}>
          <Typography variant="overline" sx={{ fontWeight: 800 }}>Preview with sample figures</Typography>
          {preview}
        </Box>
      </Box>
    </Box>
  )
}
