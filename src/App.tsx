import { lazy, Suspense, useEffect, useState } from 'react'
import { matchPath, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import type { Session } from '@supabase/supabase-js'
import Stack from '@mui/material/Stack'
import Button from '@mui/material/Button'
import AppLayout from './components/layout/AppLayout'
import CenteredLayout from './components/layout/CenteredLayout'
import RedirectToSignIn from './components/routing/RedirectToSignIn'
import PageLoadBoundary from './components/routing/PageLoadBoundary'
import GroupsProvider from './components/GroupsProvider'
import { returnPath } from './lib/returnPath'
import LoginForm from './components/LoginForm'
import SignupForm from './components/SignupForm'
import ForgotPasswordForm from './components/ForgotPasswordForm'
import ResetPasswordForm from './components/ResetPasswordForm'
import EmailLinkNotice from './components/EmailLinkNotice'
import GroupsDashboard from './components/GroupsDashboard'
import NotFoundPage from './pages/NotFoundPage'
import { readRecoveryUser, storeRecoveryUser } from './lib/passwordRecovery'
import { inviteFromHash, pendingInviteKey, readPendingInvite, withoutInviteHash } from './lib/groupInvite'
import { supabase } from './lib/supabase'

const PendingInvite = lazy(() => import('./components/PendingInvite'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const ArchivedGoalsPage = lazy(() => import('./pages/ArchivedGoalsPage'))
const CheckInHistoryPage = lazy(() => import('./pages/CheckInHistoryPage'))
const CreateGroupPage = lazy(() => import('./pages/CreateGroupPage'))
const GoalEditorPage = lazy(() => import('./pages/GoalEditorPage'))
const ManageGroupPage = lazy(() => import('./pages/ManageGroupPage'))
const GoalDetailPage = lazy(() => import('./pages/GoalDetailPage'))
const GroupPage = lazy(() => import('./pages/GroupPage'))
const TodayPage = lazy(() => import('./pages/TodayPage'))

export default function App() {
  const { pathname } = useLocation()
  const [noticePage, setNoticePage] = useState({ pathname, version: 0 })
  if (noticePage.pathname !== pathname) {
    // Keep a callback notice through the initial redirect from the app root.
    const keep = noticePage.pathname === '/' && matchPath('/sign-in', pathname)
    setNoticePage({ pathname, version: noticePage.version + (keep ? 0 : 1) })
  }
  return <><EmailLinkNotice key={noticePage.version} /><AppContent /></>
}

function AppContent() {
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [recoveryUser, setRecoveryUser] = useState<string | null>(null)
  const [inviteToken, setInviteToken] = useState(readPendingInvite)

  useEffect(() => {
    function receiveInvite() {
      const token = inviteFromHash(window.location.hash)
      if (token !== null) setInviteToken(token)
    }
    window.addEventListener('hashchange', receiveInvite)
    return () => window.removeEventListener('hashchange', receiveInvite)
  }, [])

  useEffect(() => {
    let stored: boolean
    try {
      if (inviteToken === null) window.sessionStorage.removeItem(pendingInviteKey)
      else window.sessionStorage.setItem(pendingInviteKey, inviteToken)
      stored = true
    } catch {
      stored = false
    }
    if ((stored || inviteToken === null) && inviteFromHash(window.location.hash) !== null) {
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search + withoutInviteHash(window.location.hash),
      )
    }
  }, [inviteToken])

  function dismissInvite() {
    setInviteToken(null)
  }

  useEffect(() => {
    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((event, nextSession) => {
        if (event === 'PASSWORD_RECOVERY' && nextSession) {
          storeRecoveryUser(nextSession.user.id)
          setRecoveryUser(nextSession.user.id)
        } else if (!nextSession) {
          storeRecoveryUser(null)
          setRecoveryUser(null)
        } else {
          const storedUser = readRecoveryUser()
          setRecoveryUser((current) => current === nextSession.user.id
            ? current
            : storedUser === nextSession.user.id ? storedUser : null)
          if (storedUser !== nextSession.user.id) storeRecoveryUser(null)
        }
        setSession(nextSession)
        setLoading(false)
      })

    return () => subscription.unsubscribe()
  }, [])

  async function handleLogout() {
    if (signingOut) return

    setSigningOut(true)
    setLogoutError('')

    try {
      const { error } = await supabase.auth.signOut({
        scope: 'local',
      })

      if (error) {
        setLogoutError(error.message)
      } else {
        // Signing out on purpose starts fresh, rather than returning here later.
        navigate('/sign-in', { replace: true })
      }
    } catch {
      setLogoutError('Unable to sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  if (loading) {
    return <CenteredLayout><p role="status">Checking your session...</p></CenteredLayout>
  }

  if (!session) {
    const notice = inviteToken !== null && (
      <Stack spacing={1}>
        <p>Sign in to review your group invitation. If you create an account, confirm your email, then return to this tab or reopen the invitation link.</p>
        <Button onClick={dismissInvite}>Dismiss invitation</Button>
      </Stack>
    )
    const navigateAuth = (path: string) => navigate(path, { state: location.state })
    const toSignIn = () => navigateAuth('/sign-in')
    return (
      <Routes>
        <Route path="/sign-in" element={
          <CenteredLayout notice={notice}>
            <LoginForm onSignup={() => navigateAuth('/create-account')} onForgotPassword={() => navigateAuth('/forgot-password')} />
          </CenteredLayout>
        } />
        <Route path="/create-account" element={
          <CenteredLayout notice={notice}><SignupForm onSignIn={toSignIn} /></CenteredLayout>
        } />
        <Route path="/forgot-password" element={
          <CenteredLayout notice={notice}><ForgotPasswordForm onSignIn={toSignIn} /></CenteredLayout>
        } />
        <Route path="/" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/history" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/goals/archive" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/goals/:goalId" element={<RedirectToSignIn />} />
        <Route path="/groups/new" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/manage" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/goals/new" element={<RedirectToSignIn />} />
        <Route path="/groups/:groupId/goals/:goalId/edit" element={<RedirectToSignIn />} />
        <Route path="/today" element={<RedirectToSignIn />} />
        <Route path="/account" element={<RedirectToSignIn />} />
        <Route path="*" element={<CenteredLayout><NotFoundPage signedIn={false} /></CenteredLayout>} />
      </Routes>
    )
  }

  if (recoveryUser === session.user.id) {
    return (
      <CenteredLayout>
        <ResetPasswordForm key={session.user.id} email={session.user.email}
          onContinue={() => { storeRecoveryUser(null); setRecoveryUser(null) }}
          onSignOut={handleLogout} signingOut={signingOut} logoutError={logoutError} />
      </CenteredLayout>
    )
  }

  // Leave the auth route before rendering the invite, so accepting it has one navigation destination.
  if (['/sign-in', '/create-account', '/forgot-password'].some((path) => matchPath(path, location.pathname))) {
    return <Navigate to={returnPath(location.state)} replace />
  }

  const userId = session.user.id
  return (
    <GroupsProvider key={userId} userId={userId}>
      <AppLayout email={session.user.email} onSignOut={handleLogout} signingOut={signingOut} logoutError={logoutError}>
        <PageLoadBoundary key={inviteToken ?? location.pathname}>
          <Suspense fallback={<p role="status">Loading page...</p>}>
            {inviteToken !== null ? (
              <PendingInvite
                key={`${userId}-${inviteToken}`}
                token={inviteToken}
                onDismiss={dismissInvite}
                onJoined={(groupId) => {
                  setInviteToken(null)
                  navigate(`/groups/${groupId}`)
                }}
              />
            ) : (
              <Routes>
                <Route path="/" element={<GroupsDashboard key={userId} />} />
                <Route path="/groups/new" element={<CreateGroupPage userId={userId} />} />
                <Route path="/groups/:groupId" element={<GroupPage userId={userId} />} />
                <Route path="/groups/:groupId/manage" element={<ManageGroupPage />} />
                <Route path="/groups/:groupId/goals/new" element={<GoalEditorPage userId={userId} />} />
                <Route path="/groups/:groupId/goals/:goalId/edit" element={<GoalEditorPage userId={userId} />} />
                <Route path="/groups/:groupId/history" element={<CheckInHistoryPage userId={userId} />} />
                <Route path="/groups/:groupId/goals/archive" element={<ArchivedGoalsPage userId={userId} />} />
                <Route path="/groups/:groupId/goals/:goalId" element={<GoalDetailPage userId={userId} />} />
                <Route path="/today" element={<TodayPage key={userId} />} />
                <Route path="/account" element={<AccountPage userId={userId} email={session.user.email} />} />

                <Route path="*" element={<NotFoundPage signedIn />} />
              </Routes>
            )}
          </Suspense>
        </PageLoadBoundary>
      </AppLayout>
    </GroupsProvider>
  )
}
