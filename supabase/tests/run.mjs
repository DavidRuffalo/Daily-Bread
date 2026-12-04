import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const supabase = new URL('../', import.meta.url)
const migrations = new URL('migrations/', supabase)
const suites = new URL('tests/', supabase)

async function sqlFiles(directory, matches, label) {
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql') && matches(name)).sort()
  if (!files.length) throw new Error(`No ${label} files found in ${directory.pathname}`)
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
    union all select 'public.group_weekly_check_in_schedules' where exists (select 1 from public.group_weekly_check_in_schedules)
    union all select 'public.group_membership_spans' where exists (select 1 from public.group_membership_spans)
    union all select 'public.group_check_in_versions' where exists (select 1 from public.group_check_in_versions)
    union all select 'public.check_in_credits' where exists (select 1 from public.check_in_credits)
    union all select 'public.community_posts' where exists (select 1 from public.community_posts)
    union all select 'public.community_reactions' where exists (select 1 from public.community_reactions)
    union all select 'public.community_pins' where exists (select 1 from public.community_pins)
    union all select 'public.group_prayer_requests' where exists (select 1 from public.group_prayer_requests)
    union all select 'public.group_prayer_responses' where exists (select 1 from public.group_prayer_responses)
    union all select 'public.group_prayer_updates' where exists (select 1 from public.group_prayer_updates)
    union all select 'public.goals' where exists (select 1 from public.goals)
    union all select 'public.goal_target_versions' where exists (select 1 from public.goal_target_versions)
    union all select 'public.goal_member_targets' where exists (select 1 from public.goal_member_targets)
    union all select 'public.goal_activity' where exists (select 1 from public.goal_activity)
    union all select 'public.goal_member_achievements' where exists (select 1 from public.goal_member_achievements)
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
  const migrationFiles = await sqlFiles(migrations, () => true, 'migration')
  stage = 'find SQL suites'
  const testFiles = await sqlFiles(
    suites, (name) => name.endsWith('_access.sql') || name.startsWith('redesign_'), 'SQL suite')
  await withDatabase(async (db) => {
    await applyMigrations(db, migrationFiles)
    await runSql(db, 'tests/helpers/redesign.sql')
    for (const file of testFiles) {
      await runSql(db, `tests/${file}`)
      await verifyRollback(db)
      console.log(`Passed ${stage} (fixture rollback verified)`)
    }
  })

  console.log(`Applied ${migrationFiles.length} migrations and passed ${testFiles.length} SQL suites.`)

  // `through` applies every later migration too, for an upgrade that spans files.
  const upgrades = [
    { migration: '20261118000000_add_check_in_prompts.sql', fixture: 'check_in_prompts', label: 'check-in question' },
    { migration: '20261202000000_align_name_whitespace.sql', fixture: 'name_whitespace', label: 'name whitespace' },
    { migration: '20261203000000_redesign_groups_and_membership.sql', fixture: 'redesign', label: 'redesign foundation', through: true },
    { migration: '20261203005000_redesign_goals.sql', fixture: 'goals', label: 'goals', through: true },
  ]
  for (const { migration, fixture, label, through } of upgrades) {
    stage = `find ${label} migration`
    const upgradeIndex = migrationFiles.indexOf(migration)
    if (upgradeIndex < 0) throw new Error(`Missing ${migration}`)
    console.log(`Testing ${label} upgrade.`)
    await withDatabase(async (db) => {
      await applyMigrations(db, migrationFiles.slice(0, upgradeIndex))
      await runSql(db, `tests/upgrade/${fixture}_before.sql`)
      await applyMigrations(db, through ? migrationFiles.slice(upgradeIndex) : [migration])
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
