// `npm run hosted:sql`: writes the SQL that moves the hosted project to the
// redesign and fills it with the example groups.
//
// This only writes files. It connects to nothing. A person reviews each file and
// runs it in the hosted project's SQL editor, with approval; see
// docs/redesign/deploy.md.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { root } from './local-stack.mjs'
import { demoSql, domain, people, text, zone } from './seed-demo.mjs'

const out = 'supabase/.temp/hosted'
const migrationsDirectory = 'supabase/migrations'
// What the hosted project held when inspected on 2026-12-03: its history records
// migrations up to `recordedTo`, and its objects match all of them up to
// `appliedTo`. The ones between were run by hand.
const recordedTo = '20261118000000'
const appliedTo = '20261202040000'
// One object from each hand-run migration that creates something to look for.
const handRun = [
  'public.list_group_members(uuid)', 'public.leave_group(uuid,timestamptz)', 'private.trim_name(text)',
  'public.rename_group(uuid,text,text)', 'public.set_weekly_check_in_schedule(uuid,text,integer,text)',
  'private.current_weekly_check_in_period(public.group_weekly_check_in_schedules,timestamptz)', 'public.submit_weekly_check_in(uuid,uuid,timestamptz,text,text,text)',
  'private.weekly_period_snapshot(timestamptz,timestamptz,text)',
]

const inspect = `-- Read only. Returns counts, never names, emails, or content.
select jsonb_build_object(
  'migrations', (select jsonb_agg(version order by version) from supabase_migrations.schema_migrations),
  'counts', jsonb_build_object(
    'auth_users',    (select count(*) from auth.users),
    'groups',        (select count(*) from public.groups),
    'group_members', (select count(*) from public.group_members),
    'check_ins',     (select count(*) from public.check_ins)),
  'groups_without_exactly_one_owner', (select count(*) from public.groups g where
      (select count(*) from public.group_members m where m.group_id = g.id and m.role = 'owner') <> 1),
  'redesign_names_taken', (select jsonb_agg(n) from unnest(array['group_membership_spans','group_check_in_versions',
      'check_in_credits','goals','goal_target_versions','goal_member_targets','goal_member_achievements',
      'goal_activity','community_posts','community_reactions','community_pins']) n
      where to_regclass('public.' || n) is not null)
);
`

// Records the hand-run migrations, then applies and records the ones the project
// lacks, all in one transaction.
async function upgrade() {
  const files = (await readdir(join(root, migrationsDirectory))).filter((file) => file.endsWith('.sql')).sort()
  const version = (file) => file.slice(0, 14)
  const recorded = files.filter((file) => version(file) <= recordedTo)
  const unrecorded = files.filter((file) => version(file) > recordedTo && version(file) <= appliedTo)
  const added = files.filter((file) => version(file) > appliedTo)
  const bodies = []
  for (const file of added) {
    const lines = (await readFile(join(root, migrationsDirectory, file), 'utf8')).split('\n')
    const body = lines.filter((line) => !/^(begin|commit);\s*$/.test(line))
    if (lines.length - body.length !== 2) throw new Error(`${file} should have one begin; and one commit; line.`)
    bodies.push(`-- ${file}\n${body.join('\n').trim()}\nset constraints all immediate;\nset constraints all deferred;`)
  }
  const history = (list) => `insert into supabase_migrations.schema_migrations (version, name) values
  ${list.map((file) => `(${text(version(file))}, ${text(file.slice(15, -4))})`).join(',\n  ')};`
  const present = handRun.map((name) => name.includes('(')
    ? `to_regprocedure(${text(name)}) is null` : `to_regclass(${text(name)}) is null`)
  return `-- Records ${unrecorded.length} migrations that were run by hand, then applies and records ${added.length}
-- new ones. Changes the database. Everything happens, or nothing does.
begin;

do $guard$
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> ${recorded.length}
    or exists (select 1 from supabase_migrations.schema_migrations where version > ${text(recordedTo)}) then
    raise exception 'The migration history is not what was inspected. Nothing was changed.';
  end if;
  if ${present.join('\n    or ')} then
    raise exception 'A hand-run migration is missing. Nothing was changed.';
  end if;
end $guard$;

${history(unrecorded)}

${bodies.join('\n\n')}

${history(added)}
notify pgrst, 'reload schema';
commit;
`
}

function demoData() {
  const accounts = people.map((name) => {
    const email = `${name.toLowerCase()}@${domain}`
    return { name, email, ref: `pg_temp.account(${text(email)})` }
  })
  const emails = accounts.map((account) => text(account.email)).join(', ')
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())
  return `-- Adds the example groups for the five demo accounts. Dates are for ${today} in ${zone}.
begin;

do $guard$
begin
  if (now() at time zone ${text(zone)})::date <> date ${text(today)} then
    raise exception 'This file was written for ${today}. Run npm run hosted:sql again.';
  end if;
  if (select count(*) from auth.users where email in (${emails})) <> ${accounts.length} then
    raise exception 'Create the ${accounts.length} demo accounts first: ${accounts.map((a) => a.email).join(', ')}';
  end if;
  if exists (select 1 from public.groups where id::text like 'd0000000-0000-4000-8000-%') then
    raise exception 'The example groups are already there. Run the removal file first.';
  end if;
end $guard$;

create function pg_temp.account(address text) returns uuid language sql stable as
  $$ select id from auth.users where email = address $$;
${demoSql(accounts)}
commit;
`
}

const removal = `-- Deletes every group owned by a demo account, with its history. Other groups
-- and all accounts are kept.
begin;
delete from public.groups g where exists (
  select 1 from public.group_members m join auth.users u on u.id = m.user_id
  where m.group_id = g.id and m.role = 'owner'
    and u.email in (${people.map((name) => text(`${name.toLowerCase()}@${domain}`)).join(', ')})
);
commit;
`

try {
  const files = {
    '1-inspect.sql': inspect,
    '2-upgrade.sql': await upgrade(),
    '3-demo-data.sql': demoData(),
    'remove-demo-data.sql': removal,
  }
  await mkdir(join(root, out), { recursive: true })
  for (const [name, sql] of Object.entries(files)) {
    await writeFile(join(root, out, name), sql)
    console.log(`${out}/${name}  ${Math.ceil(sql.length / 1024)} kB`)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
