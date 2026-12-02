import { Navigate, useLocation } from 'react-router'
import { withoutEmailLinkError } from '../../lib/emailLink'

// Sends a signed-out visitor of a signed-in page to Sign in, remembering the
// page so they return to it afterwards (see lib/returnPath). The hash is kept
// for email links.
export default function RedirectToSignIn() {
  const location = useLocation()
  return <Navigate to={{ pathname: '/sign-in', hash: withoutEmailLinkError(location.hash) }} replace state={{ from: location.pathname + location.search }} />
}
