// The app's connection to the redesign RPCs. Only pages and data hooks import
// this: presentational components receive their actions, so previews cannot write.
import { supabase } from '../supabase.ts'
import { createApi } from './create.ts'

export const api = createApi((name, args, signal) => {
  const query = supabase.rpc(name, args)
  return signal ? query.abortSignal(signal) : query
})
