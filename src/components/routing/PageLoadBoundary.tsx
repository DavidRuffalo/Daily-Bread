import { Component, type ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CenteredLayout from '../layout/CenteredLayout'

type Props = { children: ReactNode; centered?: boolean }

export default class PageLoadBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children

    const error = (
      <Alert severity="error" action={
        <Button color="inherit" onClick={() => window.location.reload()}>Reload page</Button>
      }>
        Unable to load this page. Reload to try again.
      </Alert>
    )
    return this.props.centered ? <CenteredLayout>{error}</CenteredLayout> : error
  }
}
