// The icons and banners a group can choose. The database stores only the key.
// The set is provisional; identityAssets.ts maps each key to its artwork.
export const iconKeys = [
  'sprout', 'grass', 'flower', 'tree', 'sun', 'water', 'book', 'school', 'run', 'dumbbell',
  'mindful', 'meal', 'savings', 'cleanup', 'bird', 'music', 'art', 'heart',
] as const
export type IconKey = (typeof iconKeys)[number]

export const bannerKeys = ['default', 'field', 'sunrise', 'forest', 'river', 'harvest'] as const
export type BannerKey = (typeof bannerKeys)[number]

// The database's defaults for a new group.
export const defaultIconKey: IconKey = 'sprout'
export const defaultBannerKey: BannerKey = 'default'

export const iconLabels: Record<IconKey, string> = {
  sprout: 'Sprout', grass: 'Grass', flower: 'Flower', tree: 'Tree', sun: 'Sun', water: 'Water',
  book: 'Book', school: 'Study', run: 'Running', dumbbell: 'Strength', mindful: 'Reflection',
  meal: 'Meal', savings: 'Savings', cleanup: 'Cleanup', bird: 'Bird', music: 'Music', art: 'Art',
  heart: 'Heart',
}

export const bannerLabels: Record<BannerKey, string> = {
  default: 'Furrows', field: 'Open field', sunrise: 'Sunrise', forest: 'Forest', river: 'River',
  harvest: 'Harvest',
}

// A stored key this version does not know shows the default.
export function toIconKey(key: string): IconKey {
  return (iconKeys as readonly string[]).includes(key) ? key as IconKey : defaultIconKey
}

export function toBannerKey(key: string): BannerKey {
  return (bannerKeys as readonly string[]).includes(key) ? key as BannerKey : defaultBannerKey
}
