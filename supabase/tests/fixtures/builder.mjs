// Small verbs for building one fixture. Writes go through the timed private
// functions, so every instant is chosen and the output is repeatable.
// People are numbered 1 to 5; person 1 owns every group.
import { testId } from '../helpers/database.mjs'

const names = ['Avery', 'Blake', 'Casey', 'Devon', 'Emery']

// January 2027 in America/Chicago. Monday is the 4th, 11th, 18th and 25th.
export const at = (day, time = '12:00') => `2027-01-${String(day).padStart(2, '0')} ${time}:00-06`

export function createFixtureBuilder(db) {
  let requests = 5000
  const request = () => testId(requests += 1)

  async function value(sql, params = []) {
    return (await db.query(`select ${sql} as r`, params)).rows[0].r
  }
  const signIn = (person) => value('test.sign_in($1)', [testId(person)])

  async function as(person, sql, params) {
    await signIn(person)
    return value(sql, params)
  }

  const fixture = {
    id: testId,
    request,
    value,
    signIn,
    db,

    async people() {
      for (const [index, name] of names.entries()) {
        await value('test.users($1)', [index + 1])
        await db.query('update public.profiles set display_name = $2 where id = $1', [testId(index + 1), name])
      }
    },

    // A group in Chicago owned by person 1, with members who join soon after.
    async group(number, config = {}, { created = at(4, '08:00'), members = [], joined = at(4, '08:30') } = {}) {
      const result = await as(1, 'private.create_group_with_config_at($1, $2::jsonb, $3)', [
        testId(number), JSON.stringify({ name: 'Fixture group', time_zone: 'America/Chicago', ...config }), created,
      ])
      for (const member of members) await fixture.join(number, member, joined)
      return result
    },
    join: (group, person, when) => value('test.join_at($1, $2, $3)', [testId(group), person, when]),
    leave: (group, person, when) => value('test.leave_at($1, $2, $3)', [testId(group), person, when]),

    goal(number, group, when, definition, { by = 1, revision = null } = {}) {
      return as(by, 'private.save_goal_at($1, $2, $3, $4::jsonb, $5)',
        [testId(number), testId(group), revision, JSON.stringify(definition), when])
    },

    // Records progress on the date shown at `when`, answering the current prompt.
    async record(goal, person, when, kind, amount = null, response = null) {
      const { rows: [target] } = await db.query(`
        select private.local_date_of($2, g.time_zone)::text as today, private.goal_prompt(x) as prompt
        from public.goals x join public.groups g on g.id = x.group_id where x.id = $1`,
      [testId(goal), when])
      return as(person, 'private.record_goal_activity_at($1, $2, $3, $4, $5, $6, $7, $8)', [
        testId(goal), request(), target.today, kind, amount, response,
        response === null ? null : target.prompt, when,
      ])
    },

    async checkIn(group, person, when, answer = null) {
      const { rows: [target] } = await db.query(`
        select p.period_date::text as date, g.check_in_prompt as question
        from public.groups g cross join lateral private.check_in_period_at(g.id, $2) p where g.id = $1`,
      [testId(group), when])
      return as(person, 'private.check_in_at($1, $2, $3, $4, $5, $6)', [
        testId(group), request(), target.date, answer, answer === null ? null : target.question, when,
      ])
    },

    post(group, person, when, body, parent = null) {
      return as(person, 'private.create_post_at($1, $2, $3, $4, $5)',
        [testId(group), request(), body, parent, when])
    },
    react: (person, post) => as(person, "private.set_reaction_at($1, 'encourage', true)", [post]),
    pin: (post, when) => as(1, 'private.pin_post_at($1, $2)', [post, when]),
    arrange: (group, revision, order, featured, when) => as(1,
      'private.arrange_goals_at($1, $2, $3::uuid[], $4, $5)',
      [testId(group), revision, `{${order.map(testId).join(',')}}`, featured && testId(featured), when]),

    // A check-in from before the redesign, still readable in the community.
    legacyCheckIn(number, group, person, when, status, note) {
      return db.query(`
        insert into public.check_ins (id, group_id, user_id, author_name, status, note, prompt, created_at)
        values ($1, $2, $3, $4, $5, $6, 'How is your week going?', $7)`,
      [testId(number), testId(group), testId(person), names[person - 1], status, note, when])
    },

    page: (group, person, when) => as(person, 'private.get_group_page_at($1, $2)', [testId(group), when]),
    feed: (group, person, limit = 20) => as(person, 'public.get_community_feed($1, null, null, $2)',
      [testId(group), limit]),
    history: (goal, person, when, member = null) => as(person,
      'private.get_goal_history_at($1, null, null, $2, $3)', [testId(goal), member && testId(member), when]),
    config: (group, when) => as(1, 'private.group_config_view($1, $2)', [testId(group), when]),
    checkInHistory: (group, person, when) => as(person,
      'private.get_check_in_history_at($1, $2, null, $3)', [testId(group), '2027-01-04', when]),
    overview: (person, when) => as(person, 'private.get_my_groups_overview_at($1)', [when]),

    // The error a statement raises, as PostgREST would report it.
    async refusal(run) {
      await db.exec('savepoint refusal')
      try {
        await run()
      } catch (error) {
        await db.exec('rollback to savepoint refusal')
        return {
          status: { 42501: 403, PT409: 409, 22023: 400 }[error.code],
          error: { code: error.code, details: error.detail ?? null, hint: error.hint ?? null, message: error.message },
        }
      }
      throw new Error('Expected the statement to be refused.')
    },
  }
  return fixture
}
