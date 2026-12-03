import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const supabase = new URL('../', import.meta.url)
const migrations = new URL('migrations/', supabase)
const suites = new URL('tests/', supabase)

async function sqlFiles(directory, suffix) {
  const files = (await readdir(directory)).filter((name) => name.endsWith(suffix)).sort()
  if (!files.length) throw new Error(`No ${suffix} files found in ${directory.pathname}`)
  return files
}

async function verifyRollback(db) {
  const { rows } = await db.query(`
    select 'auth.users' as table_name where exists (select 1 from auth.users)
    union all select 'public.profiles' where exists (select 1 from public.profiles)
    union all select 'public.groups' where exists (select 1 from public.groups)
    union all select 'public.group_members' where exists (select 1 from public.group_members)
    union all select 'public.group_invites' where exists (select 1 from public.group_invites)
    union all select 'public.check_ins' where exists (select 1 from public.check_ins)
    union all select 'public.daily_habit_completions' where exists (select 1 from public.daily_habit_completions)
    union all select 'public.daily_challenge_enrollments' where exists (select 1 from public.daily_challenge_enrollments)
  `)
  if (rows.length) {
    throw new Error(`Fixture rows remain after the suite: ${rows.map((row) => row.table_name).join(', ')}`)
  }
}

let stage

async function withDatabase(run) {
  stage = 'start local PostgreSQL'
  const db = await PGlite.create('memory://')
  try {
    stage = 'set up Auth fixtures'
    await db.exec(await readFile(new URL('auth_fixture.sql', suites), 'utf8'))
    await run(db)
  } finally {
    await db.close()
  }
}

async function runSql(db, path) {
  stage = `supabase/${path}`
  await db.exec(await readFile(new URL(path, supabase), 'utf8'))
}

async function applyMigrations(db, files) {
  for (const file of files) {
    await runSql(db, `migrations/${file}`)
    console.log(`Applied ${stage}`)
  }
}

try {
  stage = 'find migrations'
  const migrationFiles = await sqlFiles(migrations, '.sql')
  stage = 'find SQL access suites'
  const testFiles = await sqlFiles(suites, '_access.sql')
  await withDatabase(async (db) => {
    await applyMigrations(db, migrationFiles)
    for (const file of testFiles) {
      await runSql(db, `tests/${file}`)
      await verifyRollback(db)
      console.log(`Passed ${stage} (fixture rollback verified)`)
    }
  })

  console.log(`Applied ${migrationFiles.length} migrations and passed ${testFiles.length} SQL suites.`)


  const upgrades = [
    { migration: '20261118000000_add_check_in_prompts.sql', fixture: 'check_in_prompts', label: 'check-in question' },
    { migration: '20261202000000_align_name_whitespace.sql', fixture: 'name_whitespace', label: 'name whitespace' },
  ]
  for (const { migration, fixture, label } of upgrades) {
    stage = `find ${label} migration`
    const upgradeIndex = migrationFiles.indexOf(migration)
    if (upgradeIndex < 0) throw new Error(`Missing ${migration}`)
    console.log(`Testing ${label} upgrade.`)
    await withDatabase(async (db) => {
      await applyMigrations(db, migrationFiles.slice(0, upgradeIndex))
      await runSql(db, `tests/upgrade/${fixture}_before.sql`)
      await applyMigrations(db, [migration])
      await runSql(db, `tests/upgrade/${fixture}_after.sql`)
    })
    console.log(`Passed ${label} upgrade.`)
  }
} catch (error) {
  const sqlState = error.code ? ` [${error.code}]` : ''
  console.error(`Failed ${stage}${sqlState}: ${error.message}`)
  if (error.where) console.error(error.where)
  process.exitCode = 1
}
