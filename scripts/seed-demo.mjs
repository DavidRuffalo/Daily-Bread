// `npm run seed:demo`: demo accounts and example groups in the local stack.
//
// Running this file writes to the local stack only. The API address must be
// loopback (local-stack.mjs refuses anything else) and the SQL runs inside the
// local database container by name. For another database, hosted-sql.mjs writes
// the same example groups to a file that a person reviews and runs.
// History that the public RPCs cannot backdate goes through the private timed
// functions, so credits, streaks, and posts follow the real rules.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localStack, root } from './local-stack.mjs'

const container = 'supabase_db_daily-bread'
export const domain = 'demo.example.com'
export const people = ['Avery', 'Blake', 'Casey', 'Devon', 'Emery']
const accountsFile = 'supabase/.temp/demo-accounts.txt'

export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago'

function psql(sql) {
  const result = spawnSync('docker', ['exec', '--interactive', container, 'psql', '--username', 'postgres',
    '--dbname', 'postgres', '--no-psqlrc', '--quiet', '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`The database refused: ${result.error?.message ?? result.stderr.trim()}`)
  }
  return result.stdout.trim()
}

export const text = (value) => value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`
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

create function pg_temp.new_goal(id uuid, target uuid, who uuid, t timestamptz, definition jsonb)
returns void language plpgsql as $$
begin
  perform pg_temp.sign_in(who);
  perform private.save_goal_at(id, target, null, definition, t);
end $$;

-- Records progress on the date shown at that time, answering the current prompt.
create function pg_temp.record(
  goal uuid, who uuid, t timestamptz, kind text, amount numeric default null, response text default null
) returns void language plpgsql as $$
declare
  day date;
  question text;
begin
  select private.local_date_of(t, g.time_zone), private.goal_prompt(x) into day, question
  from public.goals x join public.groups g on g.id = x.group_id where x.id = goal;
  perform pg_temp.sign_in(who);
  perform private.record_goal_activity_at(goal, gen_random_uuid(), day, kind, amount, response,
    case when response is null then null else question end, t);
end $$;
`

const id = (number) => `d0000000-0000-4000-8000-0000000000${String(number).padStart(2, '0')}`

function story([avery, blake, casey, devon, emery]) {
  const ids = {
    focus: id(1), guided: id(2), study: id(3), weekly: id(4), fresh: id(5), reading: id(6),
    iron: id(7), seek: id(8), cleanup: id(9), savings: id(10), goal: id(20),
  }
  const sql = []
  const run = (statement) => sql.push(`select ${statement};`)
  const who = (person) => person.ref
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

  // A weekday (0 is Monday) a number of weeks back.
  const week = (back, offset, time) =>
    `((date_trunc('week', pg_temp.today())::date - ${back * 7 - offset} + time '${time}') at time zone pg_temp.zone())`
  const weekdayToday = (new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())}T12:00:00Z`)
    .getUTCDay() + 6) % 7
  // A time on one of this week's days so far: spread from Monday, then today.
  const thisWeek = (index, of) => {
    const offset = Math.min(weekdayToday, Math.floor(index * (weekdayToday + 1) / of))
    return offset === weekdayToday ? earlier(20 * (of - index) + index) : week(0, offset, `17:${10 + index}`)
  }

  // A goal, its definition, and an optional deadline counted from today.
  let goals = 20
  const goal = (key, owner, created, { deadline, ...definition }) => {
    const goalId = `'${id(goals += 1)}'::uuid`
    const extra = deadline === undefined ? ''
      : ` || jsonb_build_object('deadline_date', (pg_temp.today() + ${deadline})::text)`
    run(`pg_temp.new_goal(${goalId}, ${group(key)}, ${who(owner)}, ${created}, ${json(definition)}${extra})`)
    return goalId
  }
  const record = (goalId, person, when, kind, amount = null, response = null) =>
    run(`pg_temp.record(${goalId}, ${who(person)}, ${when}, '${kind}', ${amount ?? 'null'}, ${text(response)})`)
  const ownTarget = (goalId, person, value, when) => {
    run(`pg_temp.sign_in(${who(person)})`)
    run(`private.set_my_goal_target_at(${goalId}, ${value}, ${when})`)
  }
  const arrange = (key, owner, order, featured) => {
    run(`pg_temp.sign_in(${who(owner)})`)
    sql.push(`select private.arrange_goals_at(g.id, g.config_revision, array[${order.join(', ')}]::uuid[],
  ${featured ?? 'null'}, now()) from public.groups g where g.id = ${group(key)};`)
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
  const mask = [1, 3, 5].reduce((bits, offset) => bits | (1 << ((weekdayToday + offset) % 7)), 0)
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

  // 5. A new group with only a name: defaults and an empty community. It is
  // Emery's, so it does not lead the home screen of the account used to present.
  create('fresh', emery, earlier(30), { name: 'Just a name' })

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

  goalStories({
    people: [avery, blake, casey, devon, emery], create, join, post, goal, record, ownTarget, arrange,
    run, sql, group, who, ago, earlier, week, thisWeek,
  })

  return sql.join('\n')
}

// Groups that show the goals: every way of tracking, shared totals, personal
// goals and campaigns. Avery has recorded nothing today, so each action is open.
function goalStories({
  people: [avery, blake, casey, devon, emery], create, join, post, goal, record, ownTarget, arrange,
  run, sql, group, who, ago, earlier, week, thisWeek,
}) {
  // 7. Adding up: weekly workouts with personal targets, a measurement, a
  // sprint counting the same records, and personal goals.
  create('iron', avery, week(6, 0, '06:00'), {
    name: 'Iron Pumpers', icon_key: 'dumbbell', banner_key: 'field', personal_goals_allowed: true,
    description: 'Four workouts a week, more if you like. Log each one as it happens.',
    check_in: { widgets: ['participation_current', 'checkin_total_group'] },
  })
  for (const person of [blake, casey, devon]) join('iron', person, week(6, 0, '06:30'))
  const workouts = goal('iron', avery, week(5, 0, '07:00'), {
    name: 'Workouts', method: 'add', unit: 'workouts', rhythm: 'weekly', target: 4, personalized: true,
    group_threshold: 75, widgets: ['goal_streak_personal', 'goal_streak_group', 'accomplishments_personal',
      'accomplishments_group', 'combined_attainment', 'members_meeting_targets', 'progress_history_personal'],
  })
  ownTarget(workouts, devon, 3, week(5, 0, '08:00'))
  const past = [[avery, [4, 3, 5, 4, 4]], [blake, [5, 4, 6, 4, 5]], [casey, [2, 4, 4, 1, 4]], [devon, [3, 3, 2, 3, 4]]]
  for (let back = 5; back >= 1; back -= 1) {
    for (let session = 0; session < 6; session += 1) {
      for (const [index, [person, counts]] of past.entries()) {
        if (session < counts[5 - back]) record(workouts, person, week(back, session, `18:${10 + index}`), 'add', 1)
      }
    }
  }
  const plank = goal('iron', avery, week(4, 0, '07:00'), {
    name: 'Plank hold', method: 'update', unit: 'seconds', direction: 'increase', rhythm: 'weekly', target: 120,
    widgets: ['members_meeting_targets', 'measurement_history', 'progress_history_personal'],
  })
  for (const [back, mine, theirs] of [[4, 60, 90], [3, 75, 95], [2, 80, 125], [1, 105, 130]]) {
    record(plank, avery, week(back, 2, '19:00'), 'update', mine)
    record(plank, blake, week(back, 3, '19:00'), 'update', theirs)
  }
  // The sprint starts this Monday and only counts what is recorded after that.
  const sprint = goal('iron', avery, week(0, 0, '00:00'), {
    name: '20-workout sprint', kind: 'linked_campaign', source_goal_id: workouts.slice(1, 37),
    collective_target: 20, deadline: 10, widgets: ['contribution_breakdown', 'collective_milestone_detail'],
  })
  // This week: Blake past their target, Devon at theirs, Avery one short. On a
  // Monday Avery's sessions are today's, so that check-in is already counted.
  for (const [person, total] of [[blake, 8], [casey, 2], [devon, 3]]) {
    for (let index = 0; index < total; index += 1) record(workouts, person, thisWeek(index, total), 'add', 1)
  }
  record(workouts, avery, thisWeek(0, 3), 'add', 2)
  record(workouts, avery, thisWeek(1, 3), 'add', 1)
  record(plank, blake, earlier(240), 'update', 135)
  arrange('iron', avery, [workouts, plank, sprint], workouts)

  const pulse = goal('iron', avery, ago(24, '09:00'), {
    name: 'Resting heart rate', scope: 'personal', method: 'update', unit: 'bpm', direction: 'decrease',
    rhythm: 'one_time', target: 58, deadline: 45, widgets: ['measurement_history'],
  })
  for (const [days, value] of [[23, 71], [18, 69], [13, 70], [8, 66], [3, 64]]) {
    record(pulse, avery, ago(days, '07:00'), 'update', value)
  }
  const stretch = goal('iron', blake, ago(16, '09:00'), {
    name: 'Stretch before bed', scope: 'personal', method: 'complete', rhythm: 'daily',
    widgets: ['completion_calendar', 'goal_streak_personal'],
  })
  for (let day = 15; day >= 1; day -= 1) if (day !== 6 && day !== 11) record(stretch, blake, ago(day, '22:00'), 'complete')
  const pushups = goal('iron', casey, ago(9, '09:00'), {
    name: 'Push-ups', scope: 'personal', method: 'add', unit: 'push-ups', rhythm: 'daily', target: 40,
    widgets: ['accomplishments_personal', 'progress_history_personal'],
  })
  for (const [day, amount] of [[8, 25], [7, 40], [6, 45], [4, 30], [3, 50], [2, 42], [1, 40]]) {
    record(pushups, casey, ago(day, '08:00'), 'add', amount)
  }
  record(pushups, casey, earlier(120), 'add', 20)

  // 8. Checking off: individual days, a shared total, written responses.
  create('seek', blake, ago(24, '06:00'), {
    name: 'Seek First', icon_key: 'heart', banner_key: 'river', personal_goals_allowed: true,
    description: 'Read daily, and together reach one hundred readings.',
    check_in: { group_threshold: 75, widgets: ['participation_current', 'checkin_streak_group'] },
  })
  for (const person of [avery, casey, devon]) join('seek', person, ago(24, '06:30'))
  const reading = goal('seek', blake, ago(22, '00:05'), {
    name: 'Daily reading', method: 'complete', participation: 'both', rhythm: 'daily',
    collective_rhythm: 'one_time', collective_target: 100, group_threshold: 75, deadline: 30,
    response_mode: 'optional', response_prompt: 'What stood out to you?',
    widgets: ['completion_calendar', 'goal_streak_personal', 'goal_streak_group', 'members_meeting_targets',
      'contribution_breakdown', 'collective_milestone_detail'],
  })
  for (let day = 21; day >= 1; day -= 1) {
    for (const [index, person] of [blake, avery, casey, devon].entries()) {
      if ((day * 3 + index * 5) % 11 < 2 || (person === devon && day % 3 === 0)) continue
      record(reading, person, ago(day, `06:${20 + index}`), 'complete', null,
        day === 2 && person !== devon ? 'The part about rest.' : null)
    }
  }
  record(reading, blake, earlier(200), 'complete', null, 'Reading it slowly changed it.')
  record(reading, casey, earlier(140), 'complete')
  const walk = goal('seek', blake, week(3, 0, '07:00'), {
    name: 'Prayer walk', method: 'complete', rhythm: 'weekly', target: 3, personalized: true,
    widgets: ['completion_calendar', 'accomplishments_group', 'progress_history_personal'],
  })
  for (let back = 3; back >= 1; back -= 1) {
    for (const offset of [0, 2, 4]) record(walk, avery, week(back, offset, '18:00'), 'complete')
    record(walk, casey, week(back, 5, '18:00'), 'complete')
  }
  const note = goal('seek', blake, ago(10, '07:00'), {
    name: 'Gratitude note', method: 'complete', rhythm: 'daily', response_mode: 'required',
    response_prompt: 'What are you grateful for today?', widgets: ['completion_calendar', 'goal_streak_personal'],
  })
  for (let day = 9; day >= 1; day -= 1) {
    if (day !== 4) record(note, avery, ago(day, '21:00'), 'complete', null, 'A quiet morning.')
  }
  record(note, devon, earlier(90), 'incomplete')
  arrange('seek', blake, [reading, walk, note], reading)
  post('seek', blake, earlier(80), 'Halfway through the month and well past halfway to a hundred.')

  // 9. Together: a weekly total with no personal quota, and two challenges, one
  // of them two sightings from done.
  create('cleanup', avery, ago(20, '08:00'), {
    name: 'Creek Keepers', icon_key: 'cleanup', banner_key: 'forest',
    description: 'Whatever you can carry. It all counts toward the same pile.',
    check_in: { schedule: 'weekly', widgets: ['participation_current'] },
  })
  for (const person of [blake, casey, devon, emery]) join('cleanup', person, ago(20, '08:30'))
  const litter = goal('cleanup', avery, week(2, 0, '07:00'), {
    name: 'Bags of litter', method: 'add', unit: 'bags', participation: 'collective', collective_rhythm: 'weekly',
    collective_target: 15, widgets: ['goal_streak_group', 'accomplishments_group', 'contribution_breakdown',
      'collective_milestone_detail'],
  })
  for (const [back, person, amount] of [[2, blake, 6], [2, casey, 5], [2, avery, 5], [1, devon, 4], [1, emery, 3]]) {
    record(litter, person, week(back, 2, '16:00'), 'add', amount)
  }
  record(litter, blake, thisWeek(0, 2), 'add', 4)
  record(litter, casey, thisWeek(1, 2), 'add', 3)
  const birds = goal('cleanup', avery, ago(12, '08:00'), {
    name: 'Bird sightings', kind: 'independent_campaign', method: 'add', unit: 'sightings', collective_target: 20,
    deadline: 9, response_mode: 'required', response_prompt: 'Which bird, and where?',
    widgets: ['contribution_breakdown', 'collective_milestone_detail'],
  })
  for (const [person, day, amount, answer] of [
    [blake, 10, 3, 'Herons by the bridge.'], [casey, 8, 4, 'Finches at the feeder.'],
    [devon, 6, 2, 'A hawk over the lot.'], [emery, 5, 3, 'Ducks, east bank.'],
    [blake, 3, 4, 'A kingfisher, twice, and two jays.'], [casey, 1, 2, 'Owls at dusk.'],
  ]) record(birds, person, ago(day, '17:00'), 'add', amount, answer)
  const trails = goal('cleanup', avery, ago(12, '08:05'), {
    name: 'Walk a new trail', kind: 'independent_campaign', method: 'complete', collective_target: 5, deadline: 20,
  })
  record(trails, blake, ago(9, '12:00'), 'complete')
  record(trails, emery, ago(2, '12:00'), 'complete')
  arrange('cleanup', avery, [litter, birds, trails], null)

  // 10. Measuring: a balance climbing, spending coming down, personal goals of
  // each kind, and a finished goal in the archive.
  create('savings', casey, week(8, 0, '08:00'), {
    name: 'Savings Circle', icon_key: 'savings', banner_key: 'harvest', personal_goals_allowed: true,
    description: 'Your numbers, your pace.',
    check_in: { schedule: 'weekly', widgets: ['participation_current', 'checkin_total_group'] },
  })
  for (const person of [avery, blake]) join('savings', person, week(8, 0, '08:30'))
  const noSpend = goal('savings', casey, week(8, 1, '09:00'), {
    name: 'No-takeout month', method: 'add', unit: 'home dinners', participation: 'collective',
    collective_rhythm: 'one_time', collective_target: 40, widgets: ['contribution_breakdown'],
  })
  for (const [person, back, amount] of [[avery, 7, 8], [blake, 6, 9], [casey, 5, 11]]) {
    record(noSpend, person, week(back, 3, '20:00'), 'add', amount)
  }
  run(`pg_temp.sign_in(${who(casey)})`)
  sql.push(`select private.archive_goal_at(g.id, g.revision, ${week(4, 0, '09:00')}) from public.goals g where g.id = ${noSpend};`)
  const fund = goal('savings', casey, week(6, 0, '09:00'), {
    name: 'Emergency fund', method: 'update', unit: 'dollars', direction: 'increase', rhythm: 'one_time',
    target: 1000, deadline: 60, widgets: ['members_meeting_targets', 'measurement_history'],
  })
  for (const [back, mine, theirs] of [[5, 300, 500], [3, 450, 720], [1, 600, 1050]]) {
    record(fund, avery, week(back, 4, '18:00'), 'update', mine)
    record(fund, casey, week(back, 4, '18:30'), 'update', theirs)
  }
  const spending = goal('savings', casey, week(5, 0, '09:05'), {
    name: 'Weekly spending', method: 'update', unit: 'dollars', direction: 'decrease', rhythm: 'weekly',
    target: 80, widgets: ['measurement_history', 'progress_history_personal'],
  })
  for (const [back, value] of [[5, 140], [4, 118], [3, 96], [2, 79], [1, 74]]) {
    record(spending, avery, week(back, 5, '20:00'), 'update', value)
  }
  const lunches = goal('savings', avery, week(3, 0, '09:00'), {
    name: 'Packed lunches', scope: 'personal', method: 'complete', rhythm: 'weekly', target: 3,
    widgets: ['completion_calendar', 'progress_history_personal'],
  })
  for (const [back, offsets] of [[3, [0, 1, 3]], [2, [1, 4]], [1, [0, 2, 3, 4]]]) {
    for (const offset of offsets) record(lunches, avery, week(back, offset, '12:30'), 'complete')
  }
  const debt = goal('savings', blake, week(6, 1, '09:00'), {
    name: 'Card balance', scope: 'personal', method: 'update', unit: 'dollars', direction: 'decrease',
    rhythm: 'one_time', target: 0, widgets: ['measurement_history'],
  })
  for (const [back, value] of [[5, 2400], [3, 1850], [1, 1200]]) record(debt, blake, week(back, 5, '10:00'), 'update', value)
  const side = goal('savings', casey, week(2, 0, '09:00'), {
    name: 'Side income', scope: 'personal', method: 'add', unit: 'dollars', rhythm: 'every_30_days', target: 200,
    widgets: ['accomplishments_personal'],
  })
  for (const [back, amount] of [[2, 45], [1, 70]]) record(side, casey, week(back, 3, '19:00'), 'add', amount)

  // Goals beside the earlier groups: a guided question stays open after a goal
  // record, and weekly study hours are logged on any day.
  const pages = goal('guided', blake, ago(11, '09:00'), {
    name: 'Read ten pages', method: 'complete', rhythm: 'daily', widgets: ['completion_calendar'],
  })
  for (let day = 10; day >= 1; day -= 1) if (day % 4 !== 0) record(pages, avery, ago(day, '21:30'), 'complete')
  const hours = goal('study', avery, week(2, 0, '16:30'), {
    name: 'Study hours', method: 'add', unit: 'hours', participation: 'both', rhythm: 'weekly',
    collective_rhythm: 'weekly', target: 5, collective_target: 18,
    widgets: ['accomplishments_personal', 'contribution_breakdown'],
  })
  for (const [back, person, amount] of [[2, avery, 6], [2, devon, 7], [2, emery, 5], [1, avery, 4], [1, devon, 8]]) {
    record(hours, person, week(back, 2, '17:00'), 'add', amount)
  }
  record(hours, devon, thisWeek(0, 2), 'add', 2.5)
  record(hours, emery, thisWeek(1, 2), 'add', 3)
}

// The statements that build the example groups. Each account is a name and an
// SQL expression for its user id. Run them inside one transaction.
export function demoSql(accounts) {
  const names = accounts.map((account) => `(${account.ref}, ${text(account.name)})`).join(', ')
  return `${helpers}
insert into public.profiles (id, display_name) values ${names}
on conflict (id) do update set display_name = excluded.display_name;
${story(accounts)}`
}

async function seedLocal() {
  const stack = localStack()
  const existing = psql(`select count(*) from auth.users where email like '%@${domain}';`)
  if (existing !== '0') {
    throw new Error('Demo accounts already exist. To start over, run `npm run db:reset --prefix supabase/tests` '
      + '(it erases all local data), then `npm run seed:demo`.')
  }
  const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(6).toString('base64url')}`
  const accounts = []
  for (const name of people) {
    const account = await createAccount(stack, name, password)
    accounts.push({ ...account, ref: `${text(account.id)}::uuid` })
  }
  psql(`begin;
${demoSql(accounts)}
commit;`)
  const summary = [
    `Local demo accounts (${stack.url}). Password for all: ${password}`,
    ...accounts.map((account) => `  ${account.email}  (${account.name})`),
  ].join('\n')
  await mkdir(dirname(join(root, accountsFile)), { recursive: true })
  await writeFile(join(root, accountsFile), `${summary}\n`, { mode: 0o600 })
  console.log(`${summary}\nSaved to ${accountsFile} (not tracked by git). Sign in as ${accounts[0].email}.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await seedLocal()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
