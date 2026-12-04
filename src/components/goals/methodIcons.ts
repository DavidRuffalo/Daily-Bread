import Flag from '@mui/icons-material/Flag'
import Insights from '@mui/icons-material/Insights'
import PlaylistAddCheck from '@mui/icons-material/PlaylistAddCheck'
import StackedBarChart from '@mui/icons-material/StackedBarChart'
import type { GoalAccent } from '../../lib/page/goals.ts'

export const accentIcons: Record<GoalAccent, typeof Flag> = {
  checkoff: PlaylistAddCheck,
  tally: StackedBarChart,
  measure: Insights,
  campaign: Flag,
}
