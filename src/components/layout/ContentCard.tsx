import type { ReactNode } from 'react'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'

// The subtle card that holds each section of content (see docs/redesign.md).
// A tint (a theme color such as 'sprout.soft') sets one kind of content apart.
export default function ContentCard({ children, tint }: { children: ReactNode; tint?: string }) {
  return (
    <Card variant="outlined" sx={tint ? { height: '100%', bgcolor: tint } : undefined}>
      <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
        {children}
      </CardContent>
    </Card>
  )
}
