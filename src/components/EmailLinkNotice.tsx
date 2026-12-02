import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Stack from '@mui/material/Stack'
import { emailLinkErrorFields, withoutEmailLinkError } from '../lib/emailLink'

function readError() {
  const params = new URLSearchParams(window.location.hash.slice(1))
  if (!emailLinkErrorFields.some((key) => params.has(key))) return ''
  return params.get('error_code') === 'otp_expired'
    ? 'This email link is invalid, expired, or has already been used. Sign in if your email is confirmed, or use the latest confirmation email. To reset your password, sign out if needed and select Forgot password to request a new link.'
    : 'We could not use this email link. Use the latest confirmation email, or sign in. To reset your password, sign out if needed and select Forgot password to request a new link.'
}

function clearErrorFields() {
  const { pathname, search, hash } = window.location
  const remaining = withoutEmailLinkError(hash)
  if (remaining !== hash) {
    window.history.replaceState(window.history.state, '', pathname + search + remaining)
  }
}

export default function EmailLinkNotice() {
  const [message, setMessage] = useState(readError)

  useEffect(() => {
    clearErrorFields()
    function handleHashChange() {
      const nextMessage = readError()
      if (nextMessage) {
        setMessage(nextMessage)
        clearErrorFields()
      }
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return message ? (
    <Stack sx={{ maxWidth: 480, mx: 'auto', px: 2, pt: 2 }}>
      <Alert severity="warning" onClose={() => setMessage('')}>{message}</Alert>
    </Stack>
  ) : null
}
