// Fits widget tiles into a grid without holes (TD-04 section 5.3). Tiles keep
// their order; the same input always gives the same layout.
export type TileSize = 'compact' | 'half' | 'full'
export type Columns = 1 | 2 | 4

const widths: Record<TileSize, number> = { compact: 1, half: 2, full: 4 }

export function packTiles<Key>(tiles: { key: Key; size: TileSize }[], columns: Columns): { key: Key; span: number }[] {
  const placed: { key: Key; span: number }[] = []
  let used = 0
  const fillRow = () => {
    if (used > 0) placed[placed.length - 1].span += columns - used
    used = 0
  }
  for (const tile of tiles) {
    const span = Math.min(widths[tile.size], columns)
    // A tile that would leave a hole widens the one before it instead.
    if (used + span > columns) fillRow()
    placed.push({ key: tile.key, span })
    used = (used + span) % columns
  }
  fillRow()
  return placed
}
