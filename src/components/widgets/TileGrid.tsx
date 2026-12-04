// Lays widget cards into as many columns as their container has room for.
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import { packTiles, type TileSize } from '../../lib/page/packTiles.ts'
import ContentCard from '../layout/ContentCard.tsx'

export type Tile = { key: string; size: TileSize; tint?: string; node: ReactNode }

export default function TileGrid({ tiles }: { tiles: Tile[] }) {
  const two = packTiles(tiles, 2)
  const four = packTiles(tiles, 4)
  return (
    <Box sx={{ containerType: 'inline-size', containerName: 'widgets' }}>
      <Box sx={{
        display: 'grid', gap: 2, gridTemplateColumns: 'minmax(0, 1fr)',
        '@container widgets (min-width: 480px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
        '@container widgets (min-width: 840px)': { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
      }}>
        {tiles.map((tile, index) => (
          <Box key={tile.key} data-widget={tile.key} sx={{
            minWidth: 0,
            '@container widgets (min-width: 480px)': { gridColumn: `span ${two[index].span}` },
            '@container widgets (min-width: 840px)': { gridColumn: `span ${four[index].span}` },
          }}>
            <ContentCard tint={tile.tint}>{tile.node}</ContentCard>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
