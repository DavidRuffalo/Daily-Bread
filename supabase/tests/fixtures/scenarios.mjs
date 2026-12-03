// The 27 acceptance scenarios of 07 section 8, in its order. Each returns what
// the frontend would read. Expected results are asserted in
// tests/unit/fixtures.test.ts.
import { at } from './builder.mjs'

const members = [2, 3, 4]
const quick = (widgets = ['participation_current'], extra = {}) => ({ check_in: { widgets, ...extra } })

export const scenarios = [
  { slug: 'daily-quick', title: 'Daily quick check-in, no goals', run: async (f) => {
    await f.group(10, { name: 'Focus Accountability', icon_key: 'mindful',
      ...quick(['participation_current', 'checkin_streak_personal', 'checkin_total_personal']) },
    { members })
    await f.legacyCheckIn(900, 10, 2, at(5, '09:00'), 'on_track', 'Kept the morning plan.')
    await f.checkIn(10, 1, at(12, '07:00'))
    const post = await f.post(10, 2, at(13, '08:00'), 'Starting the day with a walk.')
    await f.react(3, post.id)
    await f.post(10, 1, at(13, '08:30'), 'Good to hear.', post.id)
    return {
      pages: { owner: await f.page(10, 1, at(13)), reactor: await f.page(10, 3, at(13)) },
      feeds: { reactor: await f.feed(10, 3) },
    }
  } },

  { slug: 'guided-daily', title: 'Guided daily check-in', run: async (f) => {
    await f.group(10, { name: '1% Better',
      check_in: { mode: 'guided', question: 'What got 1% better today?' } }, { members })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Practice', method: 'complete', rhythm: 'daily' })
    await f.record(20, 2, at(13, '08:00'), 'complete')
    await f.checkIn(10, 3, at(13, '09:00'), 'Wrote one page before work.')
    return {
      pages: { loggedOnly: await f.page(10, 2, at(13)), answered: await f.page(10, 3, at(13)) },
      feeds: { answered: await f.feed(10, 3) },
    }
  } },

  { slug: 'reading-thresholds', title: 'Check-in and reading streaks at two thresholds', run: async (f) => {
    await f.group(10, { name: 'Seek First', icon_key: 'book',
      ...quick(['participation_current', 'checkin_streak_group', 'checkin_streak_personal']) }, { members })
    const reading = { method: 'complete', rhythm: 'daily', response_mode: 'optional',
      widgets: ['completion_calendar', 'goal_streak_personal', 'goal_streak_group'] }
    await f.goal(20, 10, at(11, '00:00'), { ...reading, name: 'Read together', group_threshold: 100 })
    await f.goal(21, 10, at(11, '00:00'), { ...reading, name: 'Read, most of us', group_threshold: 75 })
    for (const person of [1, 2, 3]) {
      await f.record(20, person, at(13, `08:0${person}`), 'complete')
      await f.record(21, person, at(13, `08:1${person}`), 'complete')
    }
    await f.checkIn(10, 4, at(13, '09:00'))
    return { pages: { owner: await f.page(10, 1, at(13)), notRead: await f.page(10, 4, at(13)) } }
  } },

  { slug: 'weekly-workouts', title: 'Weekly add target with unequal members', run: async (f) => {
    await f.group(10, { name: 'Iron Pumpers', icon_key: 'dumbbell' }, { members: [2, 3] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Workouts', method: 'add', unit: 'workouts', rhythm: 'weekly', target: 4,
      widgets: ['accomplishments_group', 'combined_attainment', 'members_meeting_targets', 'progress_history_personal'] })
    await f.record(20, 1, at(12, '07:00'), 'add', 8)
    await f.record(20, 2, at(12, '08:00'), 'add', 2)
    await f.record(20, 3, at(13, '07:00'), 'add', 3)
    return { pages: { member: await f.page(10, 2, at(15)) } }
  } },

  { slug: 'reading-campaign', title: 'Daily completion with a collective campaign target', run: async (f) => {
    await f.group(10, { name: 'Reading campaign', icon_key: 'book' }, { members })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Daily reading', method: 'complete', participation: 'both',
      rhythm: 'daily', collective_rhythm: 'one_time', collective_target: 8, deadline_date: '2027-02-28',
      widgets: ['completion_calendar', 'accomplishments_personal', 'contribution_breakdown', 'collective_milestone_detail'] })
    let achieving
    for (const day of [12, 13]) {
      for (const person of [1, 2, 3, 4]) achieving = await f.record(20, person, at(day, `08:0${person}`), 'complete')
    }
    return {
      pages: { member: await f.page(10, 4, at(13)) },
      feeds: { member: await f.feed(10, 4) },
      records: { achieving },
    }
  } },

  { slug: 'personal-goals', title: 'Personal goals and no shared goals', run: async (f) => {
    await f.group(10, { name: 'Personal Growth', personal_goals_allowed: true }, { members })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Pages', scope: 'personal', method: 'add', unit: 'pages',
      rhythm: 'weekly', target: 50 }, { by: 2 })
    await f.goal(21, 10, at(11, '08:05'), { name: 'Stretch', scope: 'personal', method: 'complete', rhythm: 'daily',
      response_mode: 'required', response_prompt: 'How did it feel?',
      widgets: ['completion_calendar', 'goal_streak_personal'] }, { by: 2 })
    await f.goal(22, 10, at(11, '08:10'), { name: 'Resting pulse', scope: 'personal', method: 'update', unit: 'bpm',
      direction: 'decrease', rhythm: 'one_time', target: 60 }, { by: 2 })
    await f.record(20, 2, at(12, '08:00'), 'add', 20)
    await f.record(21, 2, at(12, '08:05'), 'complete', null, 'Easier than last week.')
    await f.record(22, 2, at(12, '08:10'), 'update', 72)
    return {
      pages: { creator: await f.page(10, 2, at(13)), other: await f.page(10, 1, at(13)) },
      histories: { otherViewsCreator: await f.history(21, 1, at(13)) },
    }
  } },

  { slug: 'savings', title: 'One-time update goal with an increasing target', run: async (f) => {
    await f.group(10, { name: 'Savings circle', icon_key: 'savings', check_in: { schedule: 'weekly' } },
      { members: [2] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Emergency fund', method: 'update', unit: 'dollars',
      direction: 'increase', rhythm: 'one_time', target: 1000 })
    await f.record(20, 2, at(11, '09:00'), 'update', 450)
    await f.record(20, 2, at(13, '09:00'), 'update', 600)
    return {
      pages: { member: await f.page(10, 2, at(13)) },
      histories: { member: await f.history(20, 2, at(13)) },
    }
  } },

  { slug: 'selected-weekdays', title: 'Selected weekdays with a weekly add goal', run: async (f) => {
    await f.group(10, { name: 'Study group', icon_key: 'school',
      check_in: { schedule: 'weekdays', weekday_mask: 21 } }, { members: [2, 3] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Study hours', method: 'add', unit: 'hours', participation: 'both',
      rhythm: 'weekly', target: 5, collective_rhythm: 'weekly', collective_target: 12 })
    await f.checkIn(10, 2, at(11, '09:00'))
    // Tuesday expects no check-in; the record is still kept.
    await f.record(20, 2, at(12, '19:00'), 'add', 2)
    return {
      pages: { offDay: await f.page(10, 2, at(12, '20:00')), nextDay: await f.page(10, 2, at(13, '00:00')) },
      checkInHistories: { member: await f.checkInHistory(10, 2, at(13)) },
    }
  } },

  { slug: 'diet-response', title: 'Daily completion with a required response', run: async (f) => {
    await f.group(10, { name: 'Diet', icon_key: 'meal',
      ...quick(['participation_current', 'checkin_streak_personal']) }, { members: [2, 3] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Eat to plan', method: 'complete', rhythm: 'daily',
      response_mode: 'required', widgets: ['completion_calendar', 'goal_streak_personal'] })
    await f.record(20, 2, at(13, '20:00'), 'incomplete')
    await f.record(20, 3, at(13, '20:05'), 'complete', null, 'Cooked at home.')
    return { pages: { notYet: await f.page(10, 2, at(13, '21:00')), done: await f.page(10, 3, at(13, '21:00')) } }
  } },

  { slug: 'cleanup', title: 'Collective-only add goal', run: async (f) => {
    await f.group(10, { name: 'Neighborhood cleanup', icon_key: 'cleanup' }, { members })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Bags of litter', method: 'add', unit: 'bags',
      participation: 'collective', collective_rhythm: 'one_time', collective_target: 30,
      widgets: ['accomplishments_group', 'contribution_breakdown', 'collective_milestone_detail'] })
    await f.record(20, 1, at(12, '10:00'), 'add', 6)
    await f.record(20, 2, at(13, '10:00'), 'add', 5)
    return { pages: { member: await f.page(10, 2, at(13)) } }
  } },

  { slug: 'running-sprint', title: 'A sprint linked to a weekly add goal', run: async (f) => {
    await f.group(10, { name: 'Run club', icon_key: 'run' }, { members: [2] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Weekly miles', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 })
    await f.record(20, 2, at(11, '07:00'), 'add', 4)
    await f.goal(21, 10, at(12, '00:00'), { name: '50-mile sprint', kind: 'linked_campaign', source_goal_id: f.id(20),
      collective_target: 50, widgets: ['contribution_breakdown'] })
    await f.record(20, 2, at(12, '07:00'), 'add', 5)
    const running = await f.page(10, 2, at(12))
    const achieving = await f.record(20, 1, at(13, '07:00'), 'add', 45)
    return {
      pages: { running, achieved: await f.page(10, 2, at(13)) },
      feeds: { member: await f.feed(10, 2) },
      histories: { sprint: await f.history(21, 2, at(13)) },
      records: { achieving },
    }
  } },

  { slug: 'bird-challenge', title: 'An independent challenge beside a running goal', run: async (f) => {
    await f.group(10, { name: 'Trail friends', icon_key: 'bird' }, { members: [2] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Weekly miles', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 })
    await f.goal(21, 10, at(11, '00:00'), { name: 'Bird sightings', kind: 'independent_campaign', method: 'add',
      unit: 'sightings', collective_target: 40, deadline_date: '2027-01-31', response_mode: 'optional',
      response_prompt: 'What did you see?' })
    await f.record(21, 2, at(13, '07:00'), 'add', 3, 'Two jays and a heron.')
    return {
      pages: { member: await f.page(10, 2, at(13)) },
      histories: { challenge: await f.history(21, 2, at(13)) },
    }
  } },

  { slug: 'thirty-days', title: 'A 30-day completion goal activated on January 15', run: async (f) => {
    await f.group(10, { name: 'Thirty days' }, { members: [2] })
    await f.goal(20, 10, at(15, '09:00'), { name: 'Daily walk', method: 'complete', rhythm: 'every_30_days', target: 30 })
    await f.record(20, 2, at(15, '18:00'), 'complete')
    await f.record(20, 2, at(16, '18:00'), 'complete')
    return {
      pages: { firstCycle: await f.page(10, 2, at(20)), secondCycle: await f.page(10, 2, '2027-02-14 12:00:00-06') },
    }
  } },

  { slug: 'friday-joiner', title: 'A member joins on Friday', run: async (f) => {
    await f.group(10, { name: 'Weekly four' }, { members })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Workouts', method: 'add', unit: 'workouts', rhythm: 'weekly', target: 4,
      widgets: ['accomplishments_group', 'combined_attainment', 'members_meeting_targets'] })
    for (const person of [1, 2, 3, 4]) await f.record(20, person, at(13, `07:0${person}`), 'add', 4)
    await f.join(10, 5, at(15, '08:00'))
    await f.record(20, 5, at(15, '09:00'), 'add', 1)
    return { pages: { newcomer: await f.page(10, 5, at(15)), owner: await f.page(10, 1, at(15)) } }
  } },

  { slug: 'departure', title: 'A member departs during a period', run: async (f) => {
    await f.group(10, { name: 'Pages together' }, { members: [2, 3] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Pages', method: 'add', unit: 'pages', participation: 'both',
      rhythm: 'weekly', target: 10, collective_rhythm: 'weekly', collective_target: 40,
      widgets: ['goal_streak_group', 'accomplishments_group', 'members_meeting_targets', 'contribution_breakdown'] })
    await f.record(20, 1, at(12, '08:00'), 'add', 12)
    await f.record(20, 2, at(12, '09:00'), 'add', 11)
    await f.record(20, 3, at(12, '10:00'), 'add', 4)
    const before = await f.page(10, 1, at(12))
    await f.leave(10, 3, at(13, '09:00'))
    return { pages: { before, after: await f.page(10, 1, at(13)) } }
  } },

  { slug: 'group-time-zone', title: 'A Chicago group across a daylight-saving change', run: async (f) => {
    await f.group(10, { name: 'Chicago group' }, { created: '2027-03-08 08:00:00-06', members: [2], joined: '2027-03-08 08:30:00-06' })
    return {
      pages: {
        beforeChange: await f.page(10, 2, '2027-03-13 23:30:00-06'),
        changeDay: await f.page(10, 2, '2027-03-14 23:30:00-05'),
      },
    }
  } },

  { slug: 'weekly-partial', title: 'A weekly goal created on Thursday', run: async (f) => {
    await f.group(10, { name: 'Mid-week start' }, { members: [2] })
    await f.goal(20, 10, at(14, '09:00'), { name: 'Practice sessions', method: 'add', unit: 'sessions', rhythm: 'weekly',
      target: 3, widgets: ['goal_streak_personal', 'progress_history_personal'] })
    await f.record(20, 2, at(14, '10:00'), 'add', 1)
    return { pages: { member: await f.page(10, 2, at(14)) } }
  } },

  { slug: 'gallery-extremes', title: 'Every widget selected, and none', run: async (f) => {
    const build = async (number, all) => {
      await f.group(number, { name: all ? 'Everything' : 'Nothing extra', personal_goals_allowed: true,
        ...quick(all ? ['participation_current', 'checkin_streak_personal', 'checkin_streak_group',
          'checkin_total_personal', 'checkin_total_group'] : []) }, { members: [2, 3] })
      const goals = [
        [{ name: 'Walk', method: 'complete', participation: 'both', rhythm: 'daily', collective_rhythm: 'weekly',
          collective_target: 15 }, ['completion_calendar', 'goal_streak_personal', 'goal_streak_group',
          'accomplishments_personal', 'accomplishments_group', 'combined_attainment', 'members_meeting_targets',
          'contribution_breakdown', 'progress_history_personal', 'collective_milestone_detail']],
        [{ name: 'Miles', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 }, ['goal_streak_personal',
          'goal_streak_group', 'accomplishments_personal', 'accomplishments_group', 'combined_attainment',
          'members_meeting_targets', 'progress_history_personal']],
        [{ name: 'Savings', method: 'update', unit: 'dollars', direction: 'increase', rhythm: 'weekly', target: 500 },
          ['goal_streak_personal', 'goal_streak_group', 'members_meeting_targets', 'measurement_history',
            'progress_history_personal']],
      ]
      for (const [index, [definition, widgets]] of goals.entries()) {
        const goal = number + 1 + index
        await f.goal(goal, number, at(11, '00:00'), { ...definition, widgets: all ? widgets : [] })
        for (const day of [11, 12, 13]) {
          await f.record(goal, 2, at(day, `0${index + 6}:00`), definition.method,
            definition.method === 'complete' ? null : definition.method === 'add' ? day - 8 : day * 30)
        }
      }
      return f.page(number, 2, at(13))
    }
    return { pages: { maximum: await build(100, true), minimum: await build(200, false) } }
  } },

  { slug: 'default-group', title: 'A new group with only a name', run: async (f) => {
    const created = await f.group(10, { name: 'Just a name' }, { created: at(13, '09:00') })
    return {
      pages: { owner: await f.page(10, 1, at(13)) },
      configs: { owner: await f.config(10, at(13)) },
      created,
    }
  } },

  { slug: 'widget-defaults', title: 'Default widgets for each method', run: async (f) => {
    await f.group(10, { name: 'Defaults' })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Daily complete', method: 'complete', rhythm: 'daily' })
    await f.goal(21, 10, at(11, '08:01'), { name: 'Weekly add', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 })
    await f.goal(22, 10, at(11, '08:02'), { name: 'Update', method: 'update', unit: 'kg', direction: 'decrease',
      rhythm: 'one_time', target: 70 })
    return { pages: { owner: await f.page(10, 1, at(13)) }, configs: { owner: await f.config(10, at(13)) } }
  } },

  { slug: 'answer-and-response', title: 'A guided answer and a goal response', run: async (f) => {
    await f.group(10, { name: 'Reflect', check_in: { mode: 'guided', question: 'What mattered today?' } }, { members: [2] })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Journal', method: 'complete', rhythm: 'daily', response_mode: 'optional' })
    const answered = await f.checkIn(10, 2, at(13, '08:00'), 'A long call with family.')
    await f.record(20, 2, at(13, '08:30'), 'complete', null, 'Kept this one private to the goal.')
    await f.post(10, 1, at(13, '09:00'), 'Thank you for sharing.', answered.answer.id)
    return {
      pages: { member: await f.page(10, 2, at(13)) },
      feeds: { member: await f.feed(10, 2) },
      histories: { member: await f.history(20, 2, at(13)) },
    }
  } },

  { slug: 'pin-and-deadline', title: 'A daily pin and a date-only deadline', run: async (f) => {
    await f.group(10, { name: 'Midnight' }, { members: [2] })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Letters', kind: 'independent_campaign', method: 'add', unit: 'letters',
      collective_target: 20, deadline_date: '2027-01-13' })
    const post = await f.post(10, 1, at(13, '08:00'), 'What are you writing today?')
    await f.pin(post.id, at(13, '08:05'))
    const beforeMidnight = await f.page(10, 2, at(13, '23:59'))
    return {
      pages: { beforeMidnight, afterMidnight: await f.page(10, 2, at(14, '00:00')) },
      feeds: { member: await f.feed(10, 2) },
    }
  } },

  { slug: 'no-eligible-members', title: 'A streak period with no eligible members', run: async (f) => {
    await f.group(10, { name: 'First morning', ...quick(['participation_current', 'checkin_streak_group']) },
      { created: at(13, '09:00') })
    await f.goal(20, 10, at(13, '09:05'), { name: 'Stretch', method: 'complete', rhythm: 'daily',
      widgets: ['goal_streak_group', 'members_meeting_targets', 'combined_attainment'] })
    return { pages: { owner: await f.page(10, 1, at(13)) } }
  } },

  { slug: 'individual-and-collective', title: 'Individual and collective targets together', run: async (f) => {
    await f.group(10, { name: 'Both ways' }, { members: [2, 3] })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Kilometres', method: 'add', unit: 'km', participation: 'both',
      rhythm: 'weekly', target: 10, collective_rhythm: 'weekly', collective_target: 20,
      widgets: ['goal_streak_group', 'combined_attainment', 'collective_milestone_detail'] })
    await f.record(20, 1, at(12, '08:00'), 'add', 25)
    return { pages: { member: await f.page(10, 2, at(13)) } }
  } },

  { slug: 'newcomer-partial', title: 'A newcomer misses a partial first period', run: async (f) => {
    await f.group(10, { name: 'Welcome week' })
    await f.goal(20, 10, at(11, '00:00'), { name: 'Pages', method: 'add', unit: 'pages', rhythm: 'weekly', target: 50,
      widgets: ['goal_streak_personal', 'progress_history_personal'] })
    await f.join(10, 2, at(14, '09:00'))
    await f.record(20, 2, at(14, '10:00'), 'add', 5)
    return {
      pages: { duringPartial: await f.page(10, 2, at(15)), nextWeek: await f.page(10, 2, at(19)) },
      histories: { newcomer: await f.history(20, 2, at(19)) },
    }
  } },

  { slug: 'one-time-challenge', title: 'A one-time completion challenge', run: async (f) => {
    await f.group(10, { name: 'Show up once' }, { members })
    await f.goal(20, 10, at(11, '08:00'), { name: 'Visit the garden', kind: 'independent_campaign', method: 'complete',
      collective_target: 4, widgets: ['contribution_breakdown', 'collective_milestone_detail'] })
    for (const person of [2, 3]) await f.record(20, person, at(12, `10:0${person}`), 'complete')
    return { pages: { done: await f.page(10, 2, at(13)), open: await f.page(10, 4, at(13)) } }
  } },

  { slug: 'feature-then-clear', title: 'Feature a goal, then clear the feature', run: async (f) => {
    await f.group(10, { name: 'Spotlight' }, { members: [2] })
    await f.goal(20, 10, at(11, '08:00'), { name: 'First', method: 'complete', rhythm: 'daily' })
    await f.goal(21, 10, at(11, '08:01'), { name: 'Second', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 })
    const arranged = await f.arrange(10, 1, [20, 21], 21, at(12))
    const featured = await f.page(10, 2, at(12))
    await f.arrange(10, arranged.config_revision, [20, 21], null, at(13))
    return { pages: { featured, cleared: await f.page(10, 2, at(13)) }, configs: { featured: arranged } }
  } },
]
