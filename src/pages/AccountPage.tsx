import Stack from '@mui/material/Stack'
import ContentCard from '../components/layout/ContentCard'
import ProfileForm from '../components/ProfileForm'

export default function AccountPage({ userId, email }: { userId: string; email?: string }) {
  return (
    <Stack spacing={2}>
      <h1>Account</h1>
      <ContentCard>
        <Stack spacing={2}>
          <p>Signed in as {email}</p>
          <ProfileForm key={userId} userId={userId} />
        </Stack>
      </ContentCard>
    </Stack>
  )
}
