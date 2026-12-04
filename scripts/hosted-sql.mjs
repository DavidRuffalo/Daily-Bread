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
// The newest migration the hosted project has before the redesign.
const hostedAt = '20261202040000'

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

// All the redesign migrations in one transaction: they all apply or none do.
async function upgrade() {
  const files = (await readdir(join(root, migrationsDirectory))).filter((file) => file.endsWith('.sql')).sort()
  const earlier = files.filter((file) => file.slice(0, 14) <= hostedAt)
  const added = files.filter((file) => file.slice(0, 14) > hostedAt)
  const bodies = []
  for (const file of added) {
    const lines = (await readFile(join(root, migrationsDirectory, file), 'utf8')).split('\n')
    const body = lines.filter((line) => !/^(begin|commit);\s*$/.test(line))
    if (lines.length - body.length !== 2) throw new Error(`${file} should have one begin; and one commit; line.`)
    bodies.push(`-- ${file}\n${body.join('\n').trim()}\nset constraints all immediate;\nset constraints all deferred;`)
  }
  const versions = added.map((file) => `(${text(file.slice(0, 14))}, ${text(file.slice(15, -4))})`).join(',\n  ')
  return `-- Applies ${added.length} migrations and records them. Changes the database.
begin;

do $guard$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version <= ${text(hostedAt)}) <> ${earlier.length} then
    raise exception 'Expected the ${earlier.length} earlier migrations. Nothing was changed.';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version > ${text(hostedAt)}) then
    raise exception 'The project has migrations newer than ${hostedAt}. Nothing was changed.';
  end if;
end $guard$;

${bodies.join('\n\n')}

insert into supabase_migrations.schema_migrations (version, name) values
  ${versions};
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
