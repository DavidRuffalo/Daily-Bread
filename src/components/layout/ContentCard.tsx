import type { ReactNode } from 'react'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'

// The subtle card that holds each section of content (see docs/redesign.md).
export default function ContentCard({ children }: { children: ReactNode }) {
  return (
    <Card variant="outlined">
      <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
        {children}
      </CardContent>
    </Card>
  )
}
