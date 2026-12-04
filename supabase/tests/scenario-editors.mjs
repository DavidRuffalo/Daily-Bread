// Every group and goal in the 27 acceptance scenarios (07 section 8) can be
// configured in the editors: each stored configuration, opened as a draft and
// sent again, means exactly the same to the database. It also fails if a
// scenario relies on a setting the editors would not show.
import assert from 'node:assert/strict'
import { checkInInput, draftFromConfig, identityPatch } from '../../src/lib/config/draft.ts'
import { draftFromDefinition, effectiveGoal, serializeGoal, sourcesOf } from '../../src/lib/config/goalDraft.ts'
import { createFixtureBuilder } from './fixtures/builder.mjs'
import { scenarios } from './fixtures/scenarios.mjs'
import { createDatabase } from './helpers/database.mjs'

const db = await createDatabase()
await db.exec("set timezone = 'UTC'")
const later = '2027-06-01 00:00:00+00'
const rows = async (sql, params) => (await db.query(sql, params)).rows
const normalized = async (name, ...params) => (await rows(
  `select private.${name}(${params.map((_, index) => `$${index + 1}::jsonb`).join(', ')}) as r`,
  params.map((item) => item === null ? null : JSON.stringify(item))))[0].r

let groups = 0
let goals = 0
for (const [index, { slug, run }] of scenarios.entries()) {
  const label = `scenario ${index + 1} (${slug})`
  await db.exec('begin')
  try {
    const fixture = createFixtureBuilder(db)
    await fixture.people()
    await run(fixture)

    for (const { id, config } of await rows(
      'select g.id, private.group_config_view(g.id, $1) as config from public.groups g', [later])) {
      const draft = draftFromConfig(config)
      const version = config.check_in.pending ?? config.check_in.current
      const stored = {
        name: config.name, description: config.description, icon_key: config.icon_key,
        banner_key: config.banner_key, banner_focus_y: config.banner_focus_y,
        personal_goals_allowed: config.personal_goals_allowed,
        check_in: {
          schedule: version.schedule, mode: version.mode, group_threshold: version.group_threshold,
          widgets: config.check_in.widgets,
          ...(version.weekday_mask && { weekday_mask: version.weekday_mask }),
          ...(version.mode === 'guided' && { question: config.check_in.question }),
        },
      }
      const sent = JSON.parse(JSON.stringify({
        ...identityPatch(draft), personal_goals_allowed: draft.personalGoalsAllowed, check_in: checkInInput(draft.checkIn),
      }))
      assert.deepEqual(await normalized('normalize_group_settings', sent),
        await normalized('normalize_group_settings', stored), `${label}: group ${id}`)
      assert.ok(version.group_threshold === 100 || draft.checkIn.widgets.includes('checkin_streak_group'),
        `${label}: the check-in threshold has no control`)
      groups += 1
    }

    const all = await rows(`
      select private.goal_definition_view(x, g.time_zone, $1) as view, private.goal_stored_definition(x) as stored
      from public.goals x join public.groups g on g.id = x.group_id order by x.created_at, x.id`, [later])
    const sources = sourcesOf(all.map((row) => draftFromDefinition(row.view)))
    for (const { view, stored } of all) {
      const draft = draftFromDefinition(view)
      const source = sources.find((item) => item.id === draft.sourceGoalId)
      const shape = source ? { method: source.method, unit: source.unit || null } : null
      const sent = await normalized('normalize_goal_definition', JSON.parse(JSON.stringify(serializeGoal(draft, sources))), shape)
      const kept = await normalized('normalize_goal_definition', stored, shape)
      assert.deepEqual(sent.errors, [], `${label}: ${view.name}`)
      assert.deepEqual(sent.definition, kept.definition, `${label}: ${view.name}`)
      const { individual } = effectiveGoal(draft, sources)
      assert.ok(!individual || draft.scope !== 'shared' || draft.groupThreshold === 100
        || draft.widgets.includes('goal_streak_group'), `${label}: ${view.name}: the group threshold has no control`)
      goals += 1
    }
  } finally {
    await db.exec('rollback')
  }
}
await db.close()
console.log(`Passed scenario configuration: ${groups} groups and ${goals} goals from ${scenarios.length} scenarios.`)
