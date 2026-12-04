// One result of every redesign RPC, and the refusals the interface must handle.
import { at } from './builder.mjs'

export async function contracts(f) {
  const results = {}
  const errors = {}
  const keep = (rpc, result) => {
    (results[rpc] ??= []).push(result)
    return result
  }
  const config = { name: 'Contracts', description: 'Every result once.', time_zone: 'America/Chicago',
    personal_goals_allowed: true }

  await f.signIn(1)
  keep('validate_group_config', await f.value('public.validate_group_config($1::jsonb)', [JSON.stringify(config)]))
  keep('validate_group_config', await f.value('public.validate_group_config($1::jsonb)', [JSON.stringify({
    name: '', check_in: { mode: 'guided' }, goals: [{ id: f.id(20), name: 'Empty' }] })]))
  keep('create_group_with_config', await f.group(10, config, { members: [2, 3] }))

  const quick = keep('check_in', await f.checkIn(10, 2, at(11, '08:00')))
  const post = keep('create_post', await f.post(10, 3, at(11, '08:30'), 'Morning all.'))
  keep('create_post', await f.post(10, 1, at(11, '08:45'), 'Morning.', post.id))
  keep('set_reaction', await f.react(1, post.id))
  keep('pin_post', await f.pin(post.id, at(11, '09:00')))

  await f.signIn(1)
  keep('update_group_settings', await f.value('private.update_group_settings_at($1, $2, $3::jsonb, $4)', [
    f.id(10), 1, JSON.stringify({ check_in: { mode: 'guided', question: 'What did you learn?', schedule: 'weekly' } }),
    at(11, '10:00')]))
  errors.config_changed = await f.refusal(() => f.value('private.update_group_settings_at($1, $2, $3::jsonb, $4)',
    [f.id(10), 1, JSON.stringify({ name: 'Stale' }), at(11, '10:05')]))
  keep('get_group_config', await f.config(10, at(11, '10:10')))

  keep('save_goal', await f.goal(20, 10, at(11, '11:00'), { name: 'Reading', method: 'add', unit: 'pages',
    rhythm: 'weekly', target: 50, personalized: true, response_mode: 'optional' }))
  await f.goal(21, 10, at(11, '11:01'), { name: 'Stretch', method: 'complete', rhythm: 'daily',
    response_mode: 'required' })
  keep('save_goal', await f.goal(20, 10, at(11, '11:02'), { name: 'Reading hour' }, { revision: 1 }))
  keep('set_my_goal_target', await f.value('test.sign_in($1)', [f.id(2)]).then(() =>
    f.value('private.set_my_goal_target_at($1, $2, $3)', [f.id(20), 40, at(11, '12:00')])))
  const recorded = keep('record_goal_activity', await f.record(20, 2, at(11, '13:00'), 'add', 12.5, 'Chapter two.'))
  await f.signIn(2)
  keep('void_goal_activity', await f.value('private.void_goal_activity_at($1, $2)',
    [recorded.activity.id, at(11, '13:05')]))

  errors.response_required = await f.refusal(() => f.record(21, 3, at(11, '14:00'), 'complete'))
  await f.record(21, 3, at(11, '14:01'), 'complete', null, 'Done.')
  errors.already_completed = await f.refusal(() => f.record(21, 3, at(11, '14:02'), 'complete', null, 'Again.'))
  errors.invalid_goal = await f.refusal(() => f.goal(22, 10, at(11, '14:03'), { name: 'Empty' }))
  errors.invalid_group = await f.refusal(() => f.group(30, { name: '' }))
  errors.forbidden = await f.refusal(() => f.page(10, 5, at(11, '14:04')))
  errors.prompt_changed = await f.refusal(async () => {
    await f.signIn(3)
    await f.value('private.record_goal_activity_at($1, $2, $3, $4, null, $5, $6, $7)',
      [f.id(21), f.request(), '2027-01-12', 'complete', 'Done.', 'An old question?', at(12, '08:00')])
  })
  errors.date_changed = await f.refusal(async () => {
    await f.signIn(2)
    await f.value('private.record_goal_activity_at($1, $2, $3, $4, $5, null, null, $6)',
      [f.id(20), f.request(), '2027-01-11', 'add', 1, at(12, '08:00')])
  })

  keep('arrange_goals', await f.arrange(10, 2, [21, 20], 20, at(12, '09:00')))
  await f.signIn(1)
  keep('archive_goal', await f.value('private.archive_goal_at($1, $2, $3)', [f.id(21), 1, at(12, '10:00')]))
  keep('list_archived_goals', await f.value('private.list_archived_goals_for($1)', [f.id(10)]))
  keep('get_goal_history', await f.history(20, 1, at(12, '11:00'), 2))
  keep('get_check_in_history', await f.checkInHistory(10, 2, at(12, '11:00')))
  keep('get_group_page', await f.page(10, 2, at(11, '15:00')))
  // The weekly guided change has taken over by the following Monday.
  keep('check_in', await f.checkIn(10, 3, at(18, '08:00'), 'Patience.'))
  keep('get_my_groups_overview', await f.overview(2, at(18, '09:00')))
  keep('get_community_feed', await f.feed(10, 2, 1))
  keep('get_community_feed', await f.feed(10, 2))
  await f.signIn(1)
  keep('unpin_post', await f.value('private.unpin_post_at($1, $2)', [f.id(10), at(11, '16:00')]))

  if (!quick.credited) throw new Error('The quick check-in should be credited.')
  return { results, errors }
}
