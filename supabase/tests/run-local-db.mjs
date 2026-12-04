// Runs the SQL suites inside the local Supabase database container, where
// Supabase's real roles, Auth schema and default grants apply. Every suite
// rolls back. The target is always the local Docker container by name.
import { spawnSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'

const container = 'supabase_db_daily-bread'
const suites = new URL('./', import.meta.url)

function psql(sql) {
  return spawnSync('docker', ['exec', '--interactive', container, 'psql', '--username', 'postgres',
    '--dbname', 'postgres', '--no-psqlrc', '--quiet', '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
}

function run(sql, label) {
  const result = psql(sql)
  if (result.status !== 0) {
    throw new Error(`${label} failed:\n${result.error?.message ?? result.stderr.trim()}`)
  }
  return result.stdout.trim()
}

try {
  const rows = run('select (select count(*) from auth.users) + (select count(*) from public.groups)',
    `Connecting to ${container} (is the local stack running?)`)
  if (rows !== '0') {
    throw new Error('The suites need an empty database. Run `npm run db:reset` first; it erases local data.')
  }
  const files = (await readdir(suites))
    .filter(name => name.endsWith('.sql') && (name.endsWith('_access.sql') || name.startsWith('redesign_')))
    .sort()
  run(await readFile(new URL('helpers/redesign.sql', suites), 'utf8'), 'helpers/redesign.sql')
  try {
    for (const file of files) {
      run(await readFile(new URL(file, suites), 'utf8'), file)
      console.log(`Passed ${file}`)
    }
  } finally {
    run('drop schema test cascade', 'removing test helpers')
  }
  console.log(`Passed ${files.length} SQL suites in ${container}.`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
