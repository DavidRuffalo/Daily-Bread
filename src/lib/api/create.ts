import { createCall } from './client.ts'
import type { Transport } from './client.ts'
import { communityApi } from './community.ts'
import { goalsApi } from './goals.ts'
import { todayApi } from './today.ts'
import { groupsApi } from './groups.ts'

export function createApi(transport: Transport) {
  const call = createCall(transport)
  return { ...groupsApi(call), ...goalsApi(call), ...communityApi(call), ...todayApi(call) }
}

export type Api = ReturnType<typeof createApi>
