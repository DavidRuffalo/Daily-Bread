// The figures behind a chart, for anyone who would rather read them.
import { useId, useState } from 'react'
import TableRows from '@mui/icons-material/TableRows'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'

type Props = { caption: string; columns: string[]; rows: (string | number)[][] }

export default function DataTable({ caption, columns, rows }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <Box>
      <Button size="small" color="inherit" startIcon={<TableRows />} aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)} sx={{ minHeight: 44, color: 'text.secondary' }}>
        {open ? 'Hide table' : 'Show as table'}
      </Button>
      {open && (
        <Box id={id} tabIndex={0} role="region" aria-label={caption} sx={{ maxHeight: 280, overflow: 'auto' }}>
          <Table size="small" stickyHeader aria-label={caption}>
            <TableHead>
              <TableRow>{columns.map((column) => <TableCell key={column} sx={{ fontWeight: 700 }}>{column}</TableCell>)}</TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={index}>
                  {row.map((cell, column) => <TableCell key={column} sx={{ fontVariantNumeric: 'tabular-nums' }}>{cell}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Box>
  )
}
