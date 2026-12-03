import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))
// Used by `npm run dev:local`. This mode refuses any Supabase project that is not on this machine.
const localMode = 'localstack'

// Says which Supabase the app was given, and keeps the local mode local.
function supabaseTarget(mode: string): Plugin {
  const address = loadEnv(mode, root, 'VITE_').VITE_SUPABASE_URL ?? ''
  const onThisMachine = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(address)
  if (mode === localMode && !onThisMachine) {
    throw new Error('The local mode needs a local Supabase address. Start the app with `npm run dev:local`.')
  }
  return {
    name: 'daily-bread-supabase-target',
    configureServer(server) {
      server.config.logger.info(onThisMachine
        ? `\n  Supabase: LOCAL (${address})`
        : `\n  Supabase: HOSTED (${address || 'not configured'}). Accounts and data are real.`
          + '\n  For the local database, use `npm run dev:local`.')
    },
    transformIndexHtml(html) {
      if (mode !== localMode) return
      return {
        html: html.replace('<title>', '<title>[Local] '),
        tags: [{
          tag: 'div',
          attrs: {
            style: 'position:fixed;left:8px;bottom:8px;z-index:2000;pointer-events:none;'
              + 'padding:2px 8px;border-radius:4px;background:#5b2a86;color:#fff;font:12px sans-serif',
          },
          children: 'Local database',
          injectTo: 'body',
        }],
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base: '/Daily-Bread/',
  plugins: [react(), supabaseTarget(mode)],
  // Its own port and cache, so it can run beside `npm run dev` without being mistaken for it.
  ...(mode === localMode && {
    cacheDir: 'node_modules/.vite-localstack',
    server: { host: 'localhost', port: 5180, strictPort: true },
  }),
}))
