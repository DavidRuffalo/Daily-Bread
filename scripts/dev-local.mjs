// `npm run dev:local`: the development server against the local Supabase stack.
// The address and key come from the running stack and take precedence over every
// .env file, so this server cannot fall back to a hosted project.
import { createServer } from 'vite'
import { localStack, root } from './local-stack.mjs'

try {
  const stack = localStack()
  process.env.VITE_SUPABASE_URL = stack.url
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = stack.key
  const server = await createServer({ root, mode: 'localstack' })
  await server.listen()
  server.printUrls()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
