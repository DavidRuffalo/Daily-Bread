// Everything standing between a draft and saving it.
import Alert from '@mui/material/Alert'
import type { Problem } from '../../lib/config/problems.ts'

export default function ProblemList({ problems, error }: { problems: Problem[]; error?: string | null }) {
  if (!problems.length && !error) return null
  return (
    <Alert severity="error">
      {error}
      {problems.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {problems.map((item) => <li key={item.path + item.message}>{item.message}</li>)}
        </ul>
      )}
    </Alert>
  )
}
