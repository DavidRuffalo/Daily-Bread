// A number and the button that records it, with the database's rules checked
// beside the field before anything is sent.
import { useState, type FormEvent } from 'react'
import Button from '@mui/material/Button'
import InputAdornment from '@mui/material/InputAdornment'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import type { Method } from '../../lib/api/types.ts'
import { parseAmount, type GoalAccent } from '../../lib/page/goals.ts'

type Props = {
  label: string
  submit: string
  method: Method
  unit: string | null
  color: GoalAccent
  text: string
  busy: boolean
  helper?: string
  onChange: (text: string) => void
  onSubmit: (value: number) => void
}

export default function AmountField({ label, submit, method, unit, color, text, busy, helper, onChange, onSubmit }: Props) {
  const [problem, setProblem] = useState('')
  function send(event: FormEvent) {
    event.preventDefault()
    const parsed = parseAmount(text, method)
    if ('error' in parsed) return setProblem(parsed.error)
    setProblem('')
    onSubmit(parsed.value)
  }
  return (
    <Stack component="form" direction="row" spacing={1} onSubmit={send} noValidate sx={{ alignItems: 'flex-start' }}>
      <TextField size="small" label={label} value={text} disabled={busy} color={color}
        onChange={(event) => { onChange(event.target.value); setProblem('') }}
        error={!!problem} helperText={problem || helper}
        slotProps={{
          htmlInput: { inputMode: 'decimal', autoComplete: 'off' },
          input: unit ? { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } : undefined,
        }}
        sx={{ flex: '1 1 0', minWidth: 0, '& .MuiInputBase-root': { minHeight: 44, bgcolor: 'background.paper' } }} />
      <Button type="submit" variant="contained" color={color} disabled={busy || !text.trim()} sx={{ minHeight: 44 }}>
        {submit}
      </Button>
    </Stack>
  )
}
