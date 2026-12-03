// Artwork for the identity keys. Placeholder banners until final art exists.
import DeleteSweep from '@mui/icons-material/DeleteSweep'
import DirectionsRun from '@mui/icons-material/DirectionsRun'
import Favorite from '@mui/icons-material/Favorite'
import FitnessCenter from '@mui/icons-material/FitnessCenter'
import FlutterDash from '@mui/icons-material/FlutterDash'
import Grass from '@mui/icons-material/Grass'
import LocalFlorist from '@mui/icons-material/LocalFlorist'
import MenuBook from '@mui/icons-material/MenuBook'
import MusicNote from '@mui/icons-material/MusicNote'
import Palette from '@mui/icons-material/Palette'
import Park from '@mui/icons-material/Park'
import Restaurant from '@mui/icons-material/Restaurant'
import Savings from '@mui/icons-material/Savings'
import School from '@mui/icons-material/School'
import SelfImprovement from '@mui/icons-material/SelfImprovement'
import Spa from '@mui/icons-material/Spa'
import WaterDrop from '@mui/icons-material/WaterDrop'
import WbSunny from '@mui/icons-material/WbSunny'
import defaultBanner from '../assets/banners/default.svg'
import fieldBanner from '../assets/banners/field.svg'
import forestBanner from '../assets/banners/forest.svg'
import harvestBanner from '../assets/banners/harvest.svg'
import riverBanner from '../assets/banners/river.svg'
import sunriseBanner from '../assets/banners/sunrise.svg'
import type { BannerKey, IconKey } from './identity.ts'

export const groupIcons: Record<IconKey, typeof Spa> = {
  sprout: Spa, grass: Grass, flower: LocalFlorist, tree: Park, sun: WbSunny, water: WaterDrop,
  book: MenuBook, school: School, run: DirectionsRun, dumbbell: FitnessCenter,
  mindful: SelfImprovement, meal: Restaurant, savings: Savings, cleanup: DeleteSweep,
  bird: FlutterDash, music: MusicNote, art: Palette, heart: Favorite,
}

export const groupBanners: Record<BannerKey, string> = {
  default: defaultBanner, field: fieldBanner, sunrise: sunriseBanner, forest: forestBanner,
  river: riverBanner, harvest: harvestBanner,
}
