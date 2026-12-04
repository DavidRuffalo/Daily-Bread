// Goals and campaigns in the browser: what each scenario shows, who may record,
// and that a record survives refusals and lost responses without doubling.
import assert from 'node:assert/strict'

export async function goalTests(h) {
  await scenarioText(h)
  await readOnly(h)
  await responses(h)
  await retries(h)
  await campaigns(h)
  await corrections(h)
  await pages(h)
}

const all = (page) => [...page.goals, ...page.personal_goals]
const named = (state, name) => all(state.page).find((goal) => goal.name === name)
const article = (page, goal) => page.locator(`article[data-goal="${goal.id}"]`)

// A stand-in for the record write: the goal as changed, and its activity.
function saved(goal, args, change = () => {}, extra = {}) {
  const next = structuredClone(goal)
  const activity = {
    id: args.request_id, goal_id: goal.id, kind: args.kind, amount: args.amount ?? null,
    local_date: args.expected_local_date, occurred_at: `${args.expected_local_date}T18:00:00+00:00`,
    response: args.response ?? null, response_prompt: args.expected_prompt ?? null, voided: false, can_correct: true,
  }
  if (next.me) next.me.records = [activity, ...next.me.records]
  change(next)
  Object.assign(goal, next)
  return { activity, goal: next, check_in_credited: true, achieved_goal_ids: [], ...extra }
}

async function scenarioText(h) {
  const expected = [
    [3, 'notRead', 'Read together', [/Pending: needs 4 of 4/]],
    [3, 'notRead', 'Read, most of us', [/Met so far: 3 of 4/]],
    [4, 'member', 'Workouts', [/13 workouts in all/, /75%/, /1 of 3 members met their target/]],
    [7, 'member', 'Emergency fund', [/\b600\s*dollars/, /Earlier values are kept/]],
    [10, 'member', 'Bags of litter', [/Your contribution/i, /Together/i]],
    [13, 'firstCycle', 'Daily walk', [/This 30-day cycle · Jan 15 to Feb 13/]],
    [14, 'newcomer', 'Workouts', [/started partway through|Joins next period/]],
    [15, 'after', 'Pages', [/Former members/]],
    [17, 'member', 'Practice sessions', [/started partway through/]],
    [23, 'owner', 'Stretch', [/Nobody is expected/]],
    [24, 'member', 'Kilometres', [/Your part/i, /Together/i]],
    [25, 'duringPartial', 'Pages', [/missing the target doesn’t break a streak/]],
  ]
  await h.using(h.world(), {}, async (page, holder) => {
    for (const [number, name, goalName, patterns] of expected) {
      const state = h.groupWorld(number, name)
      holder.state = state
      await h.openGroup(page, state)
      const text = await article(page, named(state, goalName)).innerText()
      for (const pattern of patterns) assert.match(text, pattern, `scenario ${number}: ${goalName}`)
      assert.doesNotMatch(text, /NaN|undefined|Infinity/, `scenario ${number}`)
    }
    // No personal quota or measurement on a collective-only goal.
    holder.state = h.groupWorld(10, 'member')
    await h.openGroup(page, holder.state)
    assert.equal(await page.locator('[data-target], [data-widget="measurement_history"]').count(), 0)
  })
  console.log('Passed the goal scenario figures and labels.')
}

async function readOnly(h) {
  const other = h.groupWorld(6, 'other')
  await h.using(other, { viewport: { width: 360, height: 800 } }, async (page) => {
    await h.openGroup(page, other)
    assert.equal(await page.locator('article[data-goal]').count(), 0, 'others’ goals start folded')
    for (const goal of other.page.personal_goals) {
      await page.getByRole('button', { name: new RegExp(`^${goal.name}`) }).click()
      const card = article(page, goal)
      await card.getByText(/Only .+ records on this goal/).waitFor()
      assert.equal(await card.getByRole('button', { name: /^(Mark|Add|Save|Not yet|Remove|Change)/ }).count(), 0, goal.name)
      assert.equal(await card.getByRole('textbox').count(), 0, goal.name)
      for (const key of Object.keys(goal.widgets)) assert.equal(await card.locator(`[data-widget="${key}"]`).count(), 1, key)
    }
    assert.ok(await h.overflow(page) <= 0)
    await h.accessible(page, 'expanded personal goals')
    assert.deepEqual(h.writes(other), [])
  })

  const sprint = h.groupWorld(11, 'running')
  await h.using(sprint, {}, async (page) => {
    await h.openGroup(page, sprint)
    const campaign = article(page, named(sprint, '50-mile sprint'))
    assert.equal(await campaign.getByRole('textbox').count(), 0, 'one logging control, on the source')
    await campaign.getByText(/Counts from/).waitFor()
    await campaign.getByRole('button', { name: 'Go to Weekly miles' }).click()
    await page.waitForFunction((id) => document.activeElement?.id === `goal-${id}`, named(sprint, 'Weekly miles').id)
  })
  console.log('Passed read-only personal goals and the sprint with one logging control.')
}

async function responses(h) {
  const diet = h.groupWorld(9, 'notYet')
  const goal = named(diet, 'Eat to plan')
  goal.me.reported_incomplete_today = false
  diet.handlers.record_goal_activity = (args) => saved(goal, args, (next) => {
    next.me.completed = args.kind === 'complete'
    next.me.reported_incomplete_today = args.kind === 'incomplete'
  })
  await h.using(diet, {}, async (page) => {
    await h.openGroup(page, diet)
    const card = article(page, goal)
    // “Not yet” never needs an explanation.
    await card.getByRole('button', { name: 'Not yet today' }).click()
    assert.equal(await card.getByRole('button', { name: 'Report not yet' }).isEnabled(), true)
    await card.getByRole('button', { name: 'Cancel' }).click()
    await card.getByRole('button', { name: 'Mark done' }).click()
    const form = card.locator('[data-response]')
    await form.getByText('Not posted to the community').waitFor()
    assert.equal(await form.getByRole('button', { name: 'Mark done' }).isEnabled(), false)
    assert.deepEqual(h.writes(diet), [], 'nothing is saved before the response')
    await h.accessible(page, 'required response')
    await form.getByRole('textbox').fill('Cooked at home.')
    await form.getByRole('button', { name: 'Mark done' }).click()
    await card.getByText('Marked done.').waitFor()
    const [{ args }] = h.called(diet, 'record_goal_activity')
    assert.deepEqual(
      [args.kind, args.response, args.expected_prompt, args.expected_local_date],
      ['complete', 'Cooked at home.', goal.response.prompt, diet.page.today])
    // Sharing fills the composer and posts nothing.
    await card.getByRole('button', { name: 'Also post to community' }).click()
    const composer = page.getByRole('textbox', { name: 'Share with your group' })
    assert.equal(await composer.inputValue(), 'Cooked at home.')
    await page.waitForFunction(() => document.activeElement?.id === 'community-composer')
    assert.equal(h.called(diet, 'create_post').length, 0)
  })

  // A goal record does not answer a guided check-in question.
  const guided = h.groupWorld(2, 'loggedOnly')
  const practice = named(guided, 'Practice')
  Object.assign(practice.me, { completed: false, met: false, records: [] })
  guided.handlers.record_goal_activity = (args) => saved(practice, args, (next) => { next.me.completed = true })
  await h.using(guided, {}, async (page) => {
    await h.openGroup(page, guided)
    const card = article(page, practice)
    await card.getByRole('button', { name: 'Mark done' }).press('Enter')
    await card.getByText('still needs your answer').waitFor()
    await card.getByRole('button', { name: 'Answer it' }).click()
    await page.waitForFunction(() => document.activeElement?.id === 'check-in')
    await page.getByRole('button', { name: 'Post and check in' }).waitFor()
  })
  // On a day without a check-in the record is kept and no credit is claimed.
  const offDay = h.groupWorld(8, 'offDay')
  const hours = named(offDay, 'Study hours')
  offDay.handlers.record_goal_activity = (args) => saved(hours, args, (next) => { next.me.actual += args.amount },
    { check_in_credited: false })
  await h.using(offDay, {}, async (page) => {
    await h.openGroup(page, offDay)
    const card = article(page, hours)
    await card.getByLabel('Other amount').fill('2')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.getByText(/^Saved: \+2 /).waitFor()
    assert.equal(await card.getByText(/your check-in/).count(), 0)
  })

  // A challenge response stays on the goal unless its writer shares it.
  const birds = h.groupWorld(12, 'member')
  const sightings = named(birds, 'Bird sightings')
  birds.handlers.record_goal_activity = (args) => saved(sightings, args)
  await h.using(birds, {}, async (page) => {
    await h.openGroup(page, birds)
    const card = article(page, sightings)
    await card.getByLabel('Other amount').fill('1')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.locator('[data-response]').getByRole('textbox').fill('A heron.')
    await card.locator('[data-response]').getByRole('button', { name: /^Add 1/ }).click()
    await card.getByRole('button', { name: 'Also post to community' }).waitFor()
    assert.equal(h.called(birds, 'record_goal_activity')[0].args.response, 'A heron.')
    assert.equal(h.called(birds, 'create_post').length, 0)
  })
  console.log('Passed required and optional responses, sharing, off-day records, and the open guided question.')
}

async function retries(h) {
  // A lost response: the same tap sends the same request, across a reload too.
  const lost = h.groupWorld(4, 'member')
  const goal = named(lost, 'Workouts')
  let online = false
  lost.handlers = {
    record_goal_activity: (args) => online
      ? saved(goal, args, (next) => { next.me.actual += args.amount })
      : h.lost,
    get_goal_history: () => online ? { records: [] } : h.lost,
  }
  await h.using(lost, {}, async (page) => {
    await h.openGroup(page, lost)
    const card = article(page, goal)
    const one = card.getByRole('button', { name: 'Add 1 workouts' })
    await one.click()
    await card.getByText(/could not confirm/).waitFor()
    await page.reload()
    await page.getByRole('status', { name: 'Loading the community' }).waitFor({ state: 'detached' })
    // A different amount is not sent while the earlier one is unaccounted for.
    await card.getByLabel('Other amount').fill('3')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.getByText(/could not confirm/).waitFor()
    assert.equal(h.called(lost, 'record_goal_activity').length, 1)
    online = true
    await card.getByLabel('Other amount').fill('')
    await one.click()
    await card.getByText('Saved: +1 workouts.').waitFor()
    const calls = h.called(lost, 'record_goal_activity')
    assert.equal(calls.length, 2)
    assert.equal(calls[1].args.request_id, calls[0].args.request_id)
    // A new tap after success is a new record.
    await one.click()
    await page.waitForTimeout(300)
    assert.notEqual(h.called(lost, 'record_goal_activity')[2].args.request_id, calls[0].args.request_id)
  })

  // Saved, but the response never arrived: the history shows it.
  const committed = h.groupWorld(4, 'member')
  const workouts = named(committed, 'Workouts')
  let written = null
  committed.handlers = {
    record_goal_activity: (args) => { written = saved(workouts, args).activity; return h.lost },
    get_goal_history: () => ({ records: written ? [written] : [] }),
  }
  await h.using(committed, {}, async (page) => {
    await h.openGroup(page, committed)
    const card = article(page, workouts)
    await card.getByRole('button', { name: 'Add 1 workouts' }).click()
    await card.getByText('Saved: +1 workouts.').waitFor()
    assert.equal(await card.getByText(/could not confirm/).count(), 0)
    assert.equal(h.called(committed, 'record_goal_activity').length, 1)
  })

  // The day changed: say so, keep what was typed, and use a new request.
  const stale = h.groupWorld(4, 'member')
  const target = named(stale, 'Workouts')
  stale.handlers.record_goal_activity = () => h.refused(409, 'PT409', 'date_changed')
  await h.using(stale, {}, async (page) => {
    await h.openGroup(page, stale)
    const card = article(page, target)
    await card.getByLabel('Other amount').fill('2.5')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.getByText(/The day changed/).waitFor()
    assert.equal(await card.getByLabel('Other amount').inputValue(), '2.5')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await page.waitForTimeout(300)
    const [first, second] = h.called(stale, 'record_goal_activity')
    assert.notEqual(first.args.request_id, second.args.request_id)
    await card.getByLabel('Other amount').fill('-1')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.getByText('Enter an amount above zero.').waitFor()
    assert.equal(h.called(stale, 'record_goal_activity').length, 2)
  })
  console.log('Passed record retries, a committed-but-lost record, a changed day, and amount checks.')
}

async function campaigns(h) {
  const state = h.groupWorld(11, 'running')
  const data = h.scenario(11)
  const miles = named(state, 'Weekly miles')
  const result = data.records.achieving
  state.handlers.record_goal_activity = () => {
    state.page = data.pages.achieved
    return result
  }
  await h.using(state, { viewport: { width: 360, height: 800 } }, async (page) => {
    await h.openGroup(page, state)
    const card = article(page, miles)
    await card.getByLabel('Other amount').fill('45')
    await card.getByRole('button', { name: 'Add', exact: true }).click()
    await card.getByText('50-mile sprint reached its target!').waitFor()
    const milestone = article(page, named(state, '50-mile sprint')).locator('[data-milestone]')
    await milestone.getByText('Reached', { exact: true }).waitFor()
    assert.equal(await milestone.locator('[data-burst]').count(), 1)
    assert.equal(h.called(state, 'create_post').length, 0, 'the system posts the celebration')
    assert.ok(await h.overflow(page) <= 0)
    await h.accessible(page, 'reached sprint')
    // Reloading shows the result without replaying it.
    await page.reload()
    await page.getByRole('status', { name: 'Loading the community' }).waitFor({ state: 'detached' })
    assert.equal(await page.locator('[data-burst]').count(), 0)
  })
  console.log('Passed one record advancing a goal and its sprint, with one celebration moment.')
}

async function corrections(h) {
  const state = h.groupWorld(4, 'member')
  const goal = named(state, 'Workouts')
  goal.me.can_set_target = true
  state.handlers = {
    void_goal_activity: (args) => {
      goal.me.records = goal.me.records.filter((record) => record.id !== args.activity_id)
      return { activity_id: args.activity_id, voided: true }
    },
    set_my_goal_target: (args) => { goal.me.target = args.target; return structuredClone(goal) },
  }
  await h.using(state, {}, async (page) => {
    await h.openGroup(page, state)
    const card = article(page, goal)
    const first = goal.me.records.find((record) => record.can_correct)
    await card.getByRole('button', { name: /recent records/ }).click()
    await card.locator(`[data-record="${first.id}"]`).getByRole('button', { name: /^Remove/ }).click()
    await card.getByText(/check-in credit it earned stays/).waitFor()
    assert.deepEqual(h.writes(state), [])
    await card.getByRole('button', { name: 'Remove record' }).click()
    await card.locator(`[data-record="${first.id}"]`).waitFor({ state: 'detached' })
    assert.equal(h.called(state, 'void_goal_activity')[0].args.activity_id, first.id)

    await card.getByRole('button', { name: 'Change my target' }).click()
    await card.getByLabel(/^Target/).fill('6')
    await card.getByRole('button', { name: 'Save', exact: true }).click()
    await card.getByText('Your target: 6 workouts').waitFor()
    assert.deepEqual(h.called(state, 'set_my_goal_target')[0].args, { goal_id: goal.id, target: 6 })
  })
  console.log('Passed removing a record and changing a personal target.')
}

async function pages(h) {
  const state = h.groupWorld(7, 'member')
  const history = h.scenario(7).histories.member
  const goal = named(state, 'Emergency fund')
  const other = history.members.find((member) => !member.is_you)
  state.handlers.get_goal_history = (args) => args.user_id
    ? { ...history, records: [], member: { display_name: other.display_name, is_you: false } }
    : history
  for (const width of [1280, 360]) {
    await h.using(state, { viewport: { width, height: 800 } }, async (page) => {
      await h.openGroup(page, state)
      await article(page, goal).getByRole('link', { name: /Details and history/ }).click()
      await page.getByRole('heading', { name: 'Your records' }).waitFor()
      // Both readings are kept.
      for (const value of ['600 dollars', '450 dollars']) await page.getByText(value, { exact: true }).waitFor()
      assert.ok(await h.overflow(page) <= 0, `detail at ${width}`)
      await h.accessible(page, `goal detail at ${width}`)
      await page.getByRole('combobox', { name: 'Whose records' }).click()
      await page.getByRole('option', { name: other.display_name }).click()
      await page.getByRole('heading', { name: `${other.display_name}’s records` }).waitFor()
      assert.equal(h.called(state, 'get_goal_history').at(-1).args.user_id, other.member_id)
    })
  }

  const past = h.groupWorld(7, 'member')
  const ended = structuredClone(history)
  Object.assign(ended.goal, { archived_at: '2027-01-14T06:00:00+00:00', can_participate: false })
  past.page.goals = []
  past.handlers = {
    list_archived_goals: () => [{ ...ended.goal, achieved_at: null }],
    get_goal_history: () => ended,
  }
  await h.using(past, { viewport: { width: 360, height: 800 } }, async (page) => {
    await page.goto(`${h.groupUrl(past)}/goals/archive`)
    await page.getByRole('link', { name: 'Open Emergency fund' }).click()
    await page.getByText(/Archived on Jan 14/).waitFor()
    assert.equal(await page.getByRole('textbox').count(), 0)
    assert.ok(await h.overflow(page) <= 0)
    await h.accessible(page, 'archived goal')
    assert.deepEqual(h.writes(past), [])
  })

  const signedOut = h.groupWorld(7, 'member')
  await h.using(signedOut, { signedIn: false }, async (page) => {
    await page.goto(`${h.groupUrl(signedOut)}/goals/${goal.id}`)
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
  })
  console.log('Passed goal detail, other members’ records, the archive, and the signed-out redirect.')
}
