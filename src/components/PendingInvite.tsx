import { useGroups } from '../context/GroupsContext'
import ContentCard from './layout/ContentCard'
import JoinGroupInvite from './JoinGroupInvite'

type Props = {
  token: string
  onDismiss: () => void
  onJoined: (groupId: string) => void
}

// Shows a pending invite over the current page. After joining, reloads the
// group list so the drawer includes the new group.
export default function PendingInvite({ token, onDismiss, onJoined }: Props) {
  const { reload } = useGroups()
  return (
    <ContentCard>
      <JoinGroupInvite
        token={token}
        onDismiss={onDismiss}
        onJoined={(groupId) => {
          reload()
          onJoined(groupId)
        }}
      />
    </ContentCard>
  )
}
