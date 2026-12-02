import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../migrations/', import.meta.url)
const suites = new URL('./', import.meta.url)

// Provide the Auth objects used by the project's migrations and SQL fixtures.
const authFixture = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text
  );
  create function auth.uid() returns uuid
  language sql stable
  set search_path = ''
  as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  set plpgsql.check_asserts = on;
`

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
  `)
  if (rows.length) {
    throw new Error(`Fixture rows remain after the suite: ${rows.map((row) => row.table_name).join(', ')}`)
  }
}

let stage = 'start local PostgreSQL'
let db
try {
  db = await PGlite.create('memory://')
  stage = 'set up Auth fixtures'
  await db.exec(authFixture)

  stage = 'find migrations'
  const migrationFiles = await sqlFiles(migrations, '.sql')
  for (const file of migrationFiles) {
    stage = `supabase/migrations/${file}`
    await db.exec(await readFile(new URL(file, migrations), 'utf8'))
    console.log(`Applied ${stage}`)
  }

  stage = 'find SQL access suites'
  const testFiles = await sqlFiles(suites, '_access.sql')
  for (const file of testFiles) {
    stage = `supabase/tests/${file}`
    await db.exec(await readFile(new URL(file, suites), 'utf8'))
    await verifyRollback(db)
    console.log(`Passed ${stage} (fixture rollback verified)`)
  }

  console.log(`Applied ${migrationFiles.length} migrations and passed ${testFiles.length} SQL suites.`)
} catch (error) {
  const sqlState = error.code ? ` [${error.code}]` : ''
  console.error(`Failed ${stage}${sqlState}: ${error.message}`)
  if (error.where) console.error(error.where)
  process.exitCode = 1
} finally {
  await db?.close()
}
