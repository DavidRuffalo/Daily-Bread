// `npm run seed:demo`: demo accounts and example groups in the local stack.
//
// Local only. The API address must be loopback (local-stack.mjs refuses
// anything else) and the SQL runs inside the local database container by name.
// History that the public RPCs cannot backdate goes through the private timed
// functions, so credits, streaks, and posts follow the real rules.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { localStack, root } from './local-stack.mjs'

const container = 'supabase_db_daily-bread'
const domain = 'demo.example.com'
const people = ['Avery', 'Blake', 'Casey', 'Devon', 'Emery']
const accountsFile = 'supabase/.temp/demo-accounts.txt'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago'

function psql(sql) {
  const result = spawnSync('docker', ['exec', '--interactive', container, 'psql', '--username', 'postgres',
    '--dbname', 'postgres', '--no-psqlrc', '--quiet', '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`The database refused: ${result.error?.message ?? result.stderr.trim()}`)
  }
  return result.stdout.trim()
}

const text = (value) => value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`
const json = (value) => `${text(JSON.stringify(value))}::jsonb`

async function createAccount(stack, name, password) {
  const email = `${name.toLowerCase()}@${domain}`
  const response = await fetch(`${stack.url}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: stack.key, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await response.json()
  const id = body.user?.id ?? body.id
  if (!response.ok || !id) throw new Error(`Could not create ${email}: ${body.msg ?? response.status}`)
  return { name, email, id }
}

// Session-local helpers. They vanish with the connection.
const helpers = `
create function pg_temp.zone() returns text language sql immutable as $$ select ${text(zone)}::text $$;
create function pg_temp.today() returns date language sql stable as
  $$ select (now() at time zone pg_temp.zone())::date $$;
-- A time of day a number of days ago.
create function pg_temp.ago(days integer, at time) returns timestamptz language sql stable as
  $$ select (pg_temp.today() - days + at) at time zone pg_temp.zone() $$;
-- Roughly this many minutes ago, but always since today began.
create function pg_temp.earlier(minutes integer) returns timestamptz language sql stable as $$
  select now() - least(make_interval(mins => minutes),
    (now() - pg_temp.ago(0, '00:00')) * (minutes::double precision / (minutes + 60)))
$$;
create function pg_temp.sign_in(who uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', who::text, true) $$;

create function pg_temp.new_group(id uuid, owner uuid, created timestamptz, config jsonb)
returns void language plpgsql as $$
begin
  perform pg_temp.sign_in(owner);
  perform private.create_group_with_config_at(id, config || jsonb_build_object('time_zone', pg_temp.zone()), created);
end $$;
create function pg_temp.join_group(target uuid, who uuid, joined timestamptz) returns void language sql as
  $$ insert into public.group_members (group_id, user_id, role, joined_at) values (target, who, 'member', joined) $$;

-- Does nothing on a day the group expects no check-in.
create function pg_temp.check_in(target uuid, who uuid, t timestamptz, answer text default null)
returns void language plpgsql as $$
declare
  period date;
  question text;
begin
  select p.period_date into period from private.check_in_period_at(target, t) p;
  if period is null then return; end if;
  select g.check_in_prompt into question from public.groups g where g.id = target;
  perform pg_temp.sign_in(who);
  perform private.check_in_at(target, gen_random_uuid(), period, answer,
    case when answer is null then null else question end, t);
end $$;

create function pg_temp.post(target uuid, who uuid, t timestamptz, body text, parent uuid default null)
returns uuid language plpgsql as $$
declare
  id uuid := gen_random_uuid();
begin
  perform pg_temp.sign_in(who);
  perform private.create_post_at(target, id, body, parent, t);
  return id;
end $$;

create function pg_temp.encourage(post uuid, who uuid) returns void language plpgsql as $$
begin
  perform pg_temp.sign_in(who);
  perform private.set_reaction_at(post, 'encourage', true);
end $$;
`

const id = (number) => `d0000000-0000-4000-8000-0000000000${String(number).padStart(2, '0')}`

function story([avery, blake, casey, devon, emery]) {
  const ids = { focus: id(1), guided: id(2), study: id(3), weekly: id(4), fresh: id(5), reading: id(6), goal: id(20) }
  const sql = []
  const run = (statement) => sql.push(`select ${statement};`)
  const who = (person) => `'${person.id}'::uuid`
  const group = (key) => `'${ids[key]}'::uuid`
  const create = (key, owner, created, config) =>
    run(`pg_temp.new_group(${group(key)}, ${who(owner)}, ${created}, ${json(config)})`)
  const join = (key, person, when) => run(`pg_temp.join_group(${group(key)}, ${who(person)}, ${when})`)
  const checkIn = (key, person, when, answer = null) =>
    run(`pg_temp.check_in(${group(key)}, ${who(person)}, ${when}, ${text(answer)})`)
  const ago = (days, time) => `pg_temp.ago(${days}, '${time}')`
  const earlier = (minutes) => `pg_temp.earlier(${minutes})`

  // A post with its replies and encouragement.
  function post(key, author, when, body, { replies = [], encouraged = [], pin = false } = {}) {
    sql.push(`do $demo$
declare
  top uuid;
begin
  top := pg_temp.post(${group(key)}, ${who(author)}, ${when}, ${text(body)});
${replies.map(([person, at, reply]) => `  perform pg_temp.post(${group(key)}, ${who(person)}, ${at}, ${text(reply)}, top);`).join('\n')}
${encouraged.map((person) => `  perform pg_temp.encourage(top, ${who(person)});`).join('\n')}
${pin ? `  perform pg_temp.sign_in(${who(pin)});\n  perform private.pin_post_at(top, now());` : ''}
end $demo$;`)
  }

  // 1. Daily, one tap, every check-in widget. Avery has not checked in today.
  create('focus', avery, ago(30, '08:00'), {
    name: 'Focus Accountability', icon_key: 'mindful', banner_key: 'sunrise',
    description: 'Keep the morning plan. One tap each day, and say hello when you can.',
    check_in: { group_threshold: 75, widgets: [
      'participation_current', 'checkin_streak_personal', 'checkin_streak_group',
      'checkin_total_personal', 'checkin_total_group',
    ] },
  })
  for (const person of [blake, casey, devon]) join('focus', person, ago(30, '08:30'))
  const missed = new Map([[avery, [7, 15, 22]], [blake, [3, 9, 18, 27]], [casey, [5, 6, 11, 24]],
    [devon, [1, 2, 4, 8, 10, 13, 16, 19, 20, 25]]])
  for (let day = 29; day >= 1; day -= 1) {
    for (const [index, [person, days]] of [...missed].entries()) {
      if (!days.includes(day)) checkIn('focus', person, ago(day, `07:${10 + index}`))
    }
  }
  sql.push(`insert into public.check_ins (id, group_id, user_id, author_name, status, note, prompt, created_at)
values (gen_random_uuid(), ${group('focus')}, ${who(blake)}, 'Blake', 'needs_support',
  'Slow start this week. Could use a nudge.', 'How is your week going?', ${ago(31, '09:00')});`)
  // Enough older conversation that "Load older" has something to load. Each
  // author checked in that day, so these add no credit.
  const older = [
    'Phone stayed in the other room until noon.', 'Planned tomorrow before closing the laptop.',
    'Two focused blocks before lunch.', 'The morning walk helped more than coffee.',
    'Wrote the hard email first.', 'Quiet start today. Grateful for it.',
    'Tried working with the door closed. Worth it.', 'Missed my window, so I made a smaller one.',
    'Cleared the desk last night and it paid off.', 'Anyone else find Mondays easier with a list?',
    'Finally finished the form I kept moving.', 'Took lunch away from the screen.',
    'Slept early. Different person this morning.', 'One thing at a time actually worked.',
    'Read the notes before the meeting, for once.', 'Short day, still showed up.',
    'Turned notifications off and forgot to miss them.', 'Started before I felt ready.',
    'Asked for a deadline and got a kinder one.', 'Tidied up the list instead of adding to it.',
    'Good conversation over the morning coffee.',
  ]
  const voices = [avery, blake, casey]
  let written = 0
  for (let day = 28; day >= 3 && written < 21; day -= 1) {
    const author = voices[written % voices.length]
    if (missed.get(author).includes(day)) continue
    post('focus', author, ago(day, '12:15'), older[written % older.length],
      written % 4 === 0 ? { encouraged: [devon] } : {})
    written += 1
  }
  post('focus', casey, ago(2, '18:40'), 'Finished the week’s plan a day early.', {
    replies: [[avery, ago(2, '19:00'), 'That is a good feeling.']], encouraged: [avery, blake],
  })
  post('focus', avery, ago(1, '20:00'), 'What is one thing you want to follow through on today?', {
    replies: [
      [blake, earlier(300), 'Calling my grandmother before work gets away from me.'],
      [casey, earlier(200), 'Finishing the draft, even if it is rough.'],
    ],
    encouraged: [blake],
    pin: avery,
  })
  checkIn('focus', blake, earlier(320))
  checkIn('focus', casey, earlier(240))
  post('focus', casey, earlier(90), 'Out for a walk before the afternoon.', { encouraged: [blake] })
  join('focus', emery, earlier(60))

  // 2. Guided daily. Avery is a member and has not answered today.
  create('guided', blake, ago(12, '08:00'), {
    name: '1% Better', icon_key: 'sprout', banner_key: 'field',
    description: 'One small improvement a day, in your own words.',
    check_in: { mode: 'guided', question: 'What got 1% better today?', group_threshold: 75,
      widgets: ['participation_current', 'checkin_streak_group', 'checkin_total_group'] },
  })
  for (const person of [avery, casey, devon]) join('guided', person, ago(12, '08:30'))
  const answers = ['Read ten pages before bed.', 'Asked for help sooner.', 'Stretched after sitting all morning.',
    'Cooked instead of ordering.', 'Listened all the way through.', 'Went to bed on time.']
  for (let day = 11; day >= 1; day -= 1) {
    for (const [index, person] of [blake, avery, casey, devon].entries()) {
      if ((day + index * 2) % 7 === 0 || (person === devon && day % 2 === 0)) continue
      checkIn('guided', person, ago(day, `18:${10 + index}`), answers[(day + index) % answers.length])
    }
  }
  checkIn('guided', blake, earlier(180), 'Started the day without checking messages.')
  checkIn('guided', casey, earlier(100), 'Took the stairs and noticed I liked it.')

  // 3. Selected weekdays, none of them today: an off day with an opening tomorrow.
  const monday = (new Date(new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date()) + 'T12:00:00Z').getUTCDay() + 6) % 7
  const mask = [1, 3, 5].reduce((bits, offset) => bits | (1 << ((monday + offset) % 7)), 0)
  create('study', avery, ago(21, '08:00'), {
    name: 'Study Accountability', icon_key: 'school', banner_key: 'forest',
    description: 'Study sessions on set days. Rest days are rest days.',
    check_in: { schedule: 'weekdays', weekday_mask: mask,
      widgets: ['participation_current', 'checkin_streak_personal', 'checkin_total_personal'] },
  })
  for (const person of [devon, emery]) join('study', person, ago(21, '08:30'))
  for (let day = 20; day >= 1; day -= 1) {
    if (day !== 9) checkIn('study', avery, ago(day, '16:00'))
    if (day % 4 !== 0) checkIn('study', devon, ago(day, '16:10'))
    if (day % 3 !== 0) checkIn('study', emery, ago(day, '16:20'))
  }
  post('study', devon, ago(2, '17:30'), 'Chapter four is heavier than it looks.')

  // 4. Weekly, with group totals and streak, and a change coming next week.
  const week = (back, offset, time) =>
    `((date_trunc('week', pg_temp.today())::date - ${back * 7 - offset} + time '${time}') at time zone pg_temp.zone())`
  create('weekly', casey, week(9, 0, '08:00'), {
    name: 'Sunday Table', icon_key: 'meal', banner_key: 'harvest',
    description: 'Once a week, around whatever the week brought.',
    check_in: { schedule: 'weekly', group_threshold: 75,
      widgets: ['participation_current', 'checkin_streak_group', 'checkin_total_group', 'checkin_total_personal'] },
  })
  for (const person of [avery, blake, devon]) join('weekly', person, week(9, 0, '08:30'))
  for (let back = 8; back >= 1; back -= 1) {
    for (const [index, person] of [casey, avery, blake, devon].entries()) {
      if ((back + index) % 5 === 0 || (person === devon && back > 5)) continue
      checkIn('weekly', person, week(back, index % 3, `1${index}:00`))
    }
  }
  checkIn('weekly', casey, earlier(400))
  checkIn('weekly', blake, earlier(150))
  post('weekly', casey, week(1, 6, '19:00'), 'Soup at mine on Sunday. Bring nothing.', {
    replies: [[blake, week(1, 6, '19:30'), 'Bringing bread anyway.']], encouraged: [avery, blake],
  })
  run(`pg_temp.sign_in(${who(casey)})`)
  sql.push(`select private.update_group_settings_at(g.id, g.config_revision,
  ${json({ check_in: { mode: 'guided', question: 'What are you grateful for this week?' } })}, now())
from public.groups g where g.id = ${group('weekly')};`)

  // 5. A new group with only a name: defaults and an empty community.
  create('fresh', avery, earlier(30), { name: 'Just a name' })

  // 6. No check-in widgets, and a campaign the group completed yesterday.
  create('reading', avery, ago(8, '08:00'), {
    name: 'Reading Campaign', icon_key: 'book', banner_key: 'river',
    description: 'Twenty-one chapters, together.',
    check_in: { widgets: [] },
  })
  for (const person of [blake, casey]) join('reading', person, ago(8, '08:30'))
  run(`pg_temp.sign_in(${who(avery)})`)
  sql.push(`select private.save_goal_at('${ids.goal}', ${group('reading')}, null,
  jsonb_build_object('name', 'The Gospel of John', 'kind', 'independent_campaign', 'method', 'add',
    'unit', 'chapters', 'collective_target', 21, 'deadline_date', (pg_temp.today() + 30)::text),
  ${ago(7, '09:00')});`)
  for (const [person, day, amount] of [[avery, 5, 6], [blake, 4, 5], [casey, 2, 4], [blake, 1, 6]]) {
    run(`pg_temp.sign_in(${who(person)})`)
    sql.push(`select private.record_goal_activity_at('${ids.goal}', gen_random_uuid(),
  (pg_temp.today() - ${day})::text::date, 'add', ${amount}, null, null, ${ago(day, '21:00')});`)
  }

  return sql.join('\n')
}

try {
  const stack = localStack()
  const existing = psql(`select count(*) from auth.users where email like '%@${domain}';`)
  if (existing !== '0') {
    throw new Error('Demo accounts already exist. To start over, run `npm run db:reset --prefix supabase/tests` '
      + '(it erases all local data), then `npm run seed:demo`.')
  }
  const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(6).toString('base64url')}`
  const accounts = []
  for (const name of people) accounts.push(await createAccount(stack, name, password))
  const names = accounts.map((account) => `(${text(account.id)}::uuid, ${text(account.name)})`).join(', ')
  psql(`begin;
${helpers}
insert into public.profiles (id, display_name) values ${names}
on conflict (id) do update set display_name = excluded.display_name;
${story(accounts)}
commit;`)
  const summary = [
    `Local demo accounts (${stack.url}). Password for all: ${password}`,
    ...accounts.map((account) => `  ${account.email}  (${account.name})`),
  ].join('\n')
  await mkdir(dirname(join(root, accountsFile)), { recursive: true })
  await writeFile(join(root, accountsFile), `${summary}\n`, { mode: 0o600 })
  console.log(`${summary}\nSaved to ${accountsFile} (not tracked by git). Sign in as ${accounts[0].email}.`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
