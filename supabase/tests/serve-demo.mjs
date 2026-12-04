// A disposable local demo using the real migrations and the recording's seed data.
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createServer } from 'vite'
import { root } from '../../scripts/local-stack.mjs'
import { demoSql, domain, people, zone } from '../../scripts/seed-demo.mjs'

const db = await PGlite.create('memory://')
await db.exec(await readFile(new URL('auth_fixture.sql', import.meta.url), 'utf8'))
const migrations = new URL('../migrations/', import.meta.url)
for (const name of (await readdir(migrations)).filter((file) => file.endsWith('.sql')).sort()) {
  await db.exec(await readFile(new URL(name, migrations), 'utf8'))
}
const accounts = people.map((name) => {
  const id = randomUUID()
  return { id, name, email: name.toLowerCase() + '@' + domain, ref: `'${id}'::uuid` }
})
for (const user of accounts) await db.query('insert into auth.users(id,email) values($1,$2)', [user.id, user.email])
await db.exec(demoSql(accounts))
const authenticated = (viewer, run) => db.transaction(async (tx) => {
  await tx.exec('set local role authenticated')
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [viewer.id])
  return run(tx)
})
for (const viewer of accounts.slice(0, 2)) {
  await authenticated(viewer, async (tx) => {
    const { rows: [row] } = await tx.query('select public.get_today_routine($1) as routine', [zone])
    const day = row.routine.day
    for (const habit of ['read', 'pray']) await tx.query('select public.set_today_habit($1,$2,true)', [day, habit])
    await tx.query('select public.set_scripture_challenge($1,true)', [day])
  })
}

// Only expose the public application functions callable by this role.
const { rows: functions } = await db.query(`select proname, proargnames[1:pronargs] as inputs, proretset
  from pg_proc where pronamespace = 'public'::regnamespace and not proisstrict
  and has_function_privilege('authenticated', oid, 'EXECUTE') and prokind = 'f'`)
const identifier = (name) => '"' + name.replaceAll('"', '""') + '"'
async function rpc(tx, name, body, url, single) {
  const keys = Object.keys(body)
  const fn = functions.find((candidate) => candidate.proname === name && keys.every((key) => candidate.inputs?.includes(key)))
  if (!fn) throw Object.assign(new Error('Unknown sample function'), { code: 'PGRST202' })
  const params = keys.map((key, index) => identifier(key) + ' => $' + (index + 1))
  const call = 'public.' + identifier(fn.proname) + '(' + params.join(',') + ')'
  const values = keys.map((key) => typeof body[key] === 'object' && body[key] !== null ? JSON.stringify(body[key]) : body[key])
  if (!fn.proretset) return (await tx.query('select to_jsonb(' + call + ') as value', values)).rows[0].value
  // Keep PostgreSQL's timestamp precision when a row is read and sent back.
  const rows = (await tx.query('select row_to_json(result) as value from ' + call + ' as result', values))
    .rows.map(({ value }) => value)
  const offset = Number(url.searchParams.get('offset') || 0)
  return single ? rows[0] ?? null : rows.slice(offset, offset + Number(url.searchParams.get('limit') ?? rows.length))
}

const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url')
function session(user) {
  const now = Math.floor(Date.now() / 1000)
  const token = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: user.id, iat: now, exp: now + 3600 }), 'demo'].join('.')
  return { user, access_token: token, token_type: 'bearer', refresh_token: 'local-demo', expires_at: now + 3600, expires_in: 3600 }
}
function sampleData(viewer, origin) {
  const user = { id: viewer.id, aud: 'authenticated', role: 'authenticated', email: viewer.email,
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] }
  const runId = randomUUID()
  return {
    name: 'local-sample-data',
    transformIndexHtml() {
      return [{ tag: 'script', injectTo: 'head-prepend', children: `
        if (localStorage.getItem('daily-bread.demo-run') !== '${runId}') {
          localStorage.setItem('sb-127-auth-token', ${JSON.stringify(JSON.stringify(session(user)))});
          localStorage.setItem('daily-bread.demo-run', '${runId}');
        }` }]
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, origin)
        if (!/^\/(auth|rest)\/v1\//.test(url.pathname)) return next()
        const send = (status, data) => {
          res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          res.end(JSON.stringify(data))
        }
        if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
          return send(403, { message: 'This endpoint belongs to the local demo.' })
        }
        try {
          if (url.pathname === '/auth/v1/token') return send(200, session(user))
          if (url.pathname === '/auth/v1/user') return send(200, user)
          if (url.pathname === '/auth/v1/logout') return send(204)
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
          const result = await authenticated(viewer, async (tx) => {
            if (url.pathname.startsWith('/rest/v1/rpc/') && req.method === 'POST') {
              return rpc(tx, url.pathname.split('/').at(-1), body, url, req.headers.accept?.includes('vnd.pgrst.object'))
            }
            if (url.pathname === '/rest/v1/profiles') {
              if (req.method === 'PATCH') await tx.query('update public.profiles set display_name=$1 where id=$2', [body.display_name, user.id])
              return (await tx.query('select display_name from public.profiles where id=$1', [user.id])).rows[0]
            }
            if (url.pathname === '/rest/v1/group_members' && req.method === 'GET') {
              const group = url.searchParams.get('group_id')?.replace(/^eq\./, '')
              const rows = (await tx.query('select joined_at::text from public.group_members where user_id=$1 and group_id=$2', [user.id, group])).rows
              return req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows
            }
            throw Object.assign(new Error('Unavailable in the sample demo'), { code: 'PGRST202' })
          })
          send(200, result)
        } catch (error) {
          const status = { PGRST202: 404, '42501': 403, PT409: 409 }[error.code] ?? 400
          send(status, { code: error.code, message: error.message, details: error.detail ?? null })
        }
      })
    },
  }
}

const servers = []
try {
  for (const [index, port] of [5191, 5192].entries()) {
    const viewer = accounts[index]
    const origin = 'http://127.0.0.1:' + port
    process.env.VITE_SUPABASE_URL = origin
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'fixture-publishable-key'
    const server = await createServer({
      root, mode: 'localstack', cacheDir: 'node_modules/.vite-demo-' + port,
      plugins: [sampleData(viewer, origin)],
      server: { host: '127.0.0.1', port, strictPort: true },
    })
    servers.push(server)
    await server.listen()
    console.log(`${viewer.name}: ${origin}/Daily-Bread/today`)
  }
  console.log('Both sample accounts share the same local data. Restart to reset.')
} catch (error) {
  await Promise.allSettled(servers.map((server) => server.close()))
  await db.close()
  throw error
}
