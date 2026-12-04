// When the group checks in, what checking in asks, and what shows beside it.
import CalendarViewDay from '@mui/icons-material/CalendarViewDay'
import CalendarViewWeek from '@mui/icons-material/CalendarViewWeek'
import EventAvailable from '@mui/icons-material/EventAvailable'
import QuestionAnswer from '@mui/icons-material/QuestionAnswer'
import TouchApp from '@mui/icons-material/TouchApp'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { checkInWidgetKeys } from '../../lib/config/compatibility.ts'
import { toggled, type CheckInDraft } from '../../lib/config/draft.ts'
import { weekdayNames } from '../../lib/page/format.ts'
import { checkInWidgetInfo } from '../widgets/registry.ts'
import ThresholdControl from './ThresholdControl.tsx'
import TileGroup from './TileGroup.tsx'
import WidgetGallery from './WidgetGallery.tsx'

type Props = {
  value: CheckInDraft
  onChange: (patch: Partial<CheckInDraft>) => void
  errors: Record<string, string>
  members: number
}

export default function CheckInSection({ value, onChange, errors, members }: Props) {
  const days = weekdayNames.map((name, index) => ({ value: String(index), title: name }))
  return (
    <Stack spacing={2.5}>
      <TileGroup path="check_in.schedule" legend="How often" selected={[value.schedule]}
        onSelect={(schedule) => onChange({ schedule })}
        options={[
          { value: 'daily', title: 'Daily', example: 'Every day', picture: <CalendarViewDay /> },
          { value: 'weekly', title: 'Weekly', example: 'Once, Monday to Sunday', picture: <CalendarViewWeek /> },
          { value: 'weekdays', title: 'Selected days', example: 'Such as Monday, Wednesday, Friday', picture: <EventAvailable /> },
        ]} />
      {value.schedule === 'weekdays' && (
        <TileGroup path="check_in.weekday_mask" legend="Days" multiple min={72} error={errors['check_in.weekday_mask']}
          options={days} selected={days.filter((_, index) => value.weekdayMask & (1 << index)).map((day) => day.value)}
          onSelect={(day) => onChange({ weekdayMask: value.weekdayMask ^ (1 << Number(day)) })} />
      )}
      <TileGroup path="check_in.mode" legend="Checking in" selected={[value.mode]} onSelect={(mode) => onChange({ mode })}
        options={[
          { value: 'quick', title: 'One tap', example: 'Members tap Check in, or post', picture: <TouchApp /> },
          { value: 'guided', title: 'Answer a question', example: 'Each check-in is a written answer', picture: <QuestionAnswer /> },
        ]} />
      {value.mode === 'guided' && (
        <TextField id="field-check_in.question" label="Question" required value={value.question}
          error={!!errors['check_in.question']}
          helperText={errors['check_in.question'] ?? 'For example: What helped you today?'}
          onChange={(event) => onChange({ question: event.target.value })} />
      )}
      <WidgetGallery path="check_in.widgets" keys={checkInWidgetKeys} info={checkInWidgetInfo} selected={value.widgets}
        error={errors['check_in.widgets']}
        onToggle={(key) => onChange({ widgets: toggled(checkInWidgetKeys, value.widgets, key) })} />
      {value.widgets.includes('checkin_streak_group') && (
        <ThresholdControl label="Group streak needs" value={value.groupThreshold} members={members}
          onChange={(groupThreshold) => onChange({ groupThreshold })} />
      )}
    </Stack>
  )
}
