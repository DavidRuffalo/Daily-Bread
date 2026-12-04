// Which supporting widgets to show. The preview beside it draws the real ones.
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import type { WidgetInfo } from '../widgets/registry.ts'
import TileGroup from './TileGroup.tsx'

// Says whose figure it is, once.
function scoped({ scope, title }: WidgetInfo): string {
  const whose = scope === 'group' ? 'Group' : 'Your'
  return title.startsWith(whose) ? title : `${whose} ${title.toLowerCase()}`
}

type Props<T extends string> = {
  path: string
  keys: readonly T[]
  info: Record<T, WidgetInfo>
  selected: readonly T[]
  onToggle: (key: T) => void
  error?: string
}

export default function WidgetGallery<T extends string>({ path, keys, info, selected, onToggle, error }: Props<T>) {
  return (
    <Box>
      <TileGroup path={path} legend="Widgets" multiple min={170} error={error} selected={selected} onSelect={onToggle}
        options={keys.map((key) => ({
          value: key,
          title: scoped(info[key]),
          example: info[key].description,
        }))} />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
        All optional. The preview shows each one with sample figures.
      </Typography>
    </Box>
  )
}
