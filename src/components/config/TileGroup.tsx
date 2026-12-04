// Choices as picture tiles over native radios or checkboxes, so the keyboard and
// screen readers get them for free.
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { visuallyHidden } from '../layout/visuallyHidden.ts'

export type TileOption<T extends string> = {
  value: T
  title: string
  example?: string
  picture?: ReactNode
  disabled?: boolean
}

type Props<T extends string> = {
  // The field path, used to focus the first problem.
  path: string
  legend: string
  options: TileOption<T>[]
  selected: readonly (T | '')[]
  onSelect: (value: T) => void
  multiple?: boolean
  error?: string
  // The narrowest a tile may be.
  min?: number
  // Show only the picture; the title still names the choice.
  pictureOnly?: boolean
}

export default function TileGroup<T extends string>({
  path, legend, options, selected, onSelect, multiple = false, error, min = 150, pictureOnly = false,
}: Props<T>) {
  const errorId = error ? `field-${path}-error` : undefined
  return (
    <Box component="fieldset" id={`field-${path}`} aria-describedby={errorId} sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
      <Typography component="legend" variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75, p: 0 }}>{legend}</Typography>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))` }}>
        {options.map((option) => {
          const checked = selected.includes(option.value)
          return (
            <Box component="label" key={option.value} title={pictureOnly ? option.title : undefined} sx={{
              position: 'relative', display: 'flex', flexDirection: 'column', gap: 0.5, minHeight: 48,
              p: pictureOnly ? 0.75 : 1.25, border: 2, borderRadius: 1, cursor: option.disabled ? 'default' : 'pointer',
              borderColor: checked ? 'primary.main' : 'divider', bgcolor: checked ? 'soil.soft' : 'background.paper',
              opacity: option.disabled ? 0.55 : 1,
              ...(pictureOnly && { alignItems: 'center', justifyContent: 'center' }),
              '&:focus-within': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 1 },
            }}>
              <input type={multiple ? 'checkbox' : 'radio'} name={path} value={option.value} checked={checked}
                disabled={option.disabled} onChange={() => onSelect(option.value)}
                style={pictureOnly ? visuallyHidden : { position: 'absolute', top: 10, right: 10, margin: 0, accentColor: '#8a5a2b' }} />
              {option.picture && <Box aria-hidden="true" sx={{ display: 'flex', color: 'primary.main' }}>{option.picture}</Box>}
              {pictureOnly ? <span style={visuallyHidden}>{option.title}</span> : (
                <Typography component="span" variant="body2" sx={{ fontWeight: 700, pr: option.picture ? 0 : 2.5 }}>
                  {option.title}
                </Typography>
              )}
              {option.example && (
                <Typography component="span" variant="caption" color="text.secondary" sx={{ lineHeight: 1.35 }}>
                  {option.example}
                </Typography>
              )}
            </Box>
          )
        })}
      </Box>
      {error && <Typography id={errorId} variant="body2" color="error" sx={{ mt: 0.5 }}>{error}</Typography>}
    </Box>
  )
}
