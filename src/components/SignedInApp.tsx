import { lazy, Suspense } from 'react'
import { Route, Routes, useLocation, useNavigate } from 'react-router'
import GroupsDashboard from './GroupsDashboard'
import GroupsProvider from './GroupsProvider'
import AppLayout from './layout/AppLayout'
import PageLoadBoundary from './routing/PageLoadBoundary'
import NotFoundPage from '../pages/NotFoundPage'

const AccountPage = lazy(() => import('../pages/AccountPage'))
const GroupPage = lazy(() => import('../pages/GroupPage'))
const TodayPage = lazy(() => import('../pages/TodayPage'))
const PendingInvite = lazy(() => import('./PendingInvite'))

type Props = {
  userId: string
  email?: string
  inviteToken: string | null
  onDismissInvite: () => void
  onSignOut: () => void
  signingOut: boolean
  logoutError: string
}

export default function SignedInApp({
  userId, email, inviteToken, onDismissInvite, onSignOut, signingOut, logoutError,
}: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  return (
    <GroupsProvider key={userId} userId={userId}>
      <AppLayout email={email} onSignOut={onSignOut} signingOut={signingOut} logoutError={logoutError}>
        <PageLoadBoundary key={inviteToken ?? pathname}>
          <Suspense fallback={<p role="status">Loading page…</p>}>
            {inviteToken !== null ? (
              <PendingInvite
                key={`${userId}-${inviteToken}`}
                token={inviteToken}
                onDismiss={onDismissInvite}
                onJoined={(groupId) => {
                  onDismissInvite()
                  navigate(`/groups/${groupId}`)
                }}
              />
            ) : (
              <Routes>
                <Route path="/" element={<GroupsDashboard key={userId} userId={userId} />} />
                <Route path="/today" element={<TodayPage />} />
                <Route path="/groups/:groupId" element={<GroupPage userId={userId} />} />
                <Route path="/account" element={<AccountPage userId={userId} email={email} />} />
                <Route path="*" element={<NotFoundPage signedIn />} />
              </Routes>
            )}
          </Suspense>
        </PageLoadBoundary>
      </AppLayout>
    </GroupsProvider>
  )
}
