import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'
import { account, authSession, base, createFixture, groupId, groupName, ownerId, question, userId } from './fixture.mjs'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--member')) {
  throw new Error('Usage: npm run demo [-- --member]')
}
const owner = args.length === 0
const port = owner ? 5177 : 5178
const origin = 'http://127.0.0.1:' + port
const ownerName = 'Alex'
const memberName = 'Casey'
const user = owner ? { ...account, id: ownerId, email: 'alex@example.invalid' } : account
const viewerName = owner ? ownerName : memberName
const role = owner ? 'owner' : 'member'
const groups = [
  { id: groupId, name: groupName },
  { id: '22000000-0000-4000-a000-000000000002', name: 'Sunday gathering' },
]

const now = new Date()
const today = new Date(now)
today.setUTCHours(0, 0, 0, 0)
const day = today.toISOString().slice(0, 10)
const weekStart = daysFrom(today, -((today.getUTCDay() + 6) % 7))

function daysFrom(date, days) {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result
}

function week(start) {
  return {
    opens_at: start.toISOString(),
    closes_at: daysFrom(start, 7).toISOString(),
    time_zone: 'UTC',
  }
}

const notes = [
  'Reading over breakfast helped me stay consistent.',
  'I missed a couple of days. Please pray for a steadier routine.',
  'A short walk gave me time to think about what I read.',
  'I wrote down one thing I was grateful for each evening.',
]
const posts = groups.flatMap((group, groupIndex) =>
  Array.from({ length: groupIndex === 0 ? 26 : 4 }, (_, index) => {
    const byOwner = index % 2 === 0
    const pastWeek = daysFrom(weekStart, -(Math.floor(index / 2) + 1) * 7)
    return {
      id: '33000000-0000-4000-a000-' + String(groupIndex * 100 + index + 1).padStart(12, '0'),
      group_id: group.id,
      user_id: byOwner ? ownerId : userId,
      author_name: byOwner ? ownerName : memberName,
      status: index % 4 === 1 || index % 4 === 2 ? 'needs_support' : 'on_track',
      note: notes[index % notes.length],
      prompt: question,
      created_at: daysFrom(pastWeek, byOwner ? 3 : 2).toISOString(),
      weekly_period: week(pastWeek),
    }
  }),
)
const fixtures = new Map(groups.map((group) => [group.id, createFixture({
  owner, weekly: true, todayRoutine: true, scriptureChallenge: true, memberRemoval: true,
  sample: {
    user, viewerName, ownerName, memberName, memberId: userId, group, posts,
    now: now.toISOString(),
    joinedAt: daysFrom(weekStart, -14 * 7).toISOString(),
    day,
    period: week(weekStart),
    routineDays: [[daysFrom(today, -1).toISOString().slice(0, 10), ['read']], [day, ['read', 'pray']]],
  },
})]))
const routineFixture = fixtures.get(groupId)

function respond(request) {
  const { url, readJson } = request
  const idFilter = (key) => url.searchParams.get(key)?.match(/^eq\.(.+)$/)?.[1]
  if (url.pathname === '/rest/v1/groups' && !idFilter('id')) {
    return { json: [...fixtures.values()].flatMap((fixture) => fixture.respond(request).json) }
  }
  if (url.pathname === '/rest/v1/check_ins' && url.searchParams.get('select') === 'group_id,user_id,created_at') {
    const groupIds = url.searchParams.get('group_id')?.match(/^in\.\((.+)\)$/)?.[1].split(',') ?? []
    const since = Date.parse(url.searchParams.get('created_at')?.slice(4))
    const rows = posts.filter((post) => groupIds.includes(post.group_id) && Date.parse(post.created_at) >= since)
      .map(({ group_id, user_id, created_at }) => ({ group_id, user_id, created_at }))
    return {
      json: rows,
      headers: { 'content-range': rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0' },
    }
  }
  const target = idFilter(url.pathname === '/rest/v1/groups' ? 'id' : 'group_id') ?? readJson()?.target_group_id
  return (target ? fixtures.get(target) : routineFixture)?.respond(request)
}

const sampleApi = {
  name: 'sample-data-api',
  configurePreviewServer({ middlewares }) {
    middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, origin)
      if (!url.pathname.startsWith('/auth/v1/') && !url.pathname.startsWith('/rest/v1/')) return next()
      try {
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        const body = Buffer.concat(chunks).toString('utf8')
        const response = respond({ url, headers: req.headers, readJson: () => body ? JSON.parse(body) : null })
        if (!response) {
          res.writeHead(404, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ message: 'This action is unavailable in the sample demo.' }))
          return
        }
        res.writeHead(response.status ?? 200, { 'content-type': 'application/json', ...response.headers })
        res.end(JSON.stringify(response.json))
      } catch (error) {
        console.error('Sample request failed:', url.pathname, error.message)
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ message: 'Sample request failed.' }))
      }
    })
  },
}

const root = fileURLToPath(new URL('../', import.meta.url))
const tempRoot = resolve(tmpdir())
const prefix = 'daily-bread-demo-'
const output = await mkdtemp(join(tempRoot, prefix))
try {
  process.env.VITE_SUPABASE_URL = origin
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'fixture-publishable-key'
  await build({ root, build: { outDir: output, emptyOutDir: false } })
  const index = join(output, 'index.html')
  const html = await readFile(index, 'utf8')
  const runId = JSON.stringify(randomUUID())
  const session = JSON.stringify(JSON.stringify(authSession(user)))
  const sampleHead = `<script>
    if (localStorage.getItem('daily-bread.demo-run') !== ${runId}) {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('daily-bread.pinned-group.')) localStorage.removeItem(key)
      }
      localStorage.setItem('sb-127-auth-token', ${session})
      localStorage.setItem('daily-bread.demo-run', ${runId})
    }
  </script>
  <style>#app-top-bar .MuiToolbar-root::after { content: "Sample ${role}"; font-size: .75rem;
    color: inherit; white-space: nowrap; margin-inline-start: .25rem; }</style>`
  await writeFile(index, html.replace('<title>Daily Bread</title>', '<title>Daily Bread sample demo</title>')
    .replace('</head>', sampleHead + '</head>'))
  const server = await preview({
    root,
    build: { outDir: output },
    preview: { host: '127.0.0.1', port, strictPort: true },
    plugins: [sampleApi],
  })
  console.log(`\nSample ${role} demo ready at ${origin}${base}today\nPress Ctrl+C to stop.`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.httpServer.close())
  await once(server.httpServer, 'close')
} finally {
  if (dirname(output) === tempRoot && basename(output).startsWith(prefix)) {
    await rm(output, { recursive: true, force: true })
  }
}
