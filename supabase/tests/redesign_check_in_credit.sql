-- What earns check-in credit (07 section 3; TD-02 section 5).
-- Groups: 10 daily quick, 20 daily guided, 30 Mon/Wed/Fri quick, 40 weekly quick.
-- 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1, 2, 3, 4);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.group_at(20, 1, '2027-01-04 09:00-06',
  '{"check_in":{"mode":"guided","question":"What is one percent better?"}}');
select test.group_at(30, 1, '2027-01-04 09:00-06',
  '{"check_in":{"schedule":"weekdays","weekday_mask":21}}');
select test.group_at(40, 1, '2027-01-04 09:00-06', '{"check_in":{"schedule":"weekly"}}');
select test.join_at(test.id(g), m, '2027-01-04 10:00-06')
from unnest(array[10, 20, 30, 40]) g cross join unnest(array[2, 3, 4]) m;

-- Scenario 1: a quick daily group with no goals.
do $$
declare
  result jsonb;
begin
  perform test.sign_in(test.id(2));
  perform private.create_post_at(test.id(10), test.id(100), 'Morning', null, '2027-01-05 07:00-06');
  perform private.create_post_at(test.id(10), test.id(101), 'Again', test.id(100), '2027-01-05 08:00-06');
  assert (select count(*) = 1 and bool_and(source = 'post' and source_id = test.id(100))
    from public.check_in_credits where user_id = test.id(2)), 'one credit, from the first action';
  result := private.check_in_at(test.id(10), test.id(102), '2027-01-05', null, null, '2027-01-05 09:00-06');
  assert (result ->> 'credited')::boolean and result ->> 'source' = 'post';
  assert result ->> 'answer' is null;

  -- A reply alone also qualifies; a reaction never does.
  perform test.sign_in(test.id(3));
  perform private.set_reaction_at(test.id(100), 'encourage', true);
  assert not exists (select 1 from public.check_in_credits where user_id = test.id(3));
  perform private.create_post_at(test.id(10), test.id(103), 'Nice', test.id(100), '2027-01-05 09:30-06');
  assert (select source = 'reply' from public.check_in_credits where user_id = test.id(3));

  -- The direct action is textless (Q1); blank text counts as no text.
  perform test.sign_in(test.id(4));
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(104), '2027-01-05', 'words', null, '2027-01-05 10:00-06')$q$,
    '22023', 'answer_not_accepted');
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(104), '2027-01-04', null, null, '2027-01-05 10:00-06')$q$,
    'PT409', 'period_changed');
  perform test.fails(
    $q$select private.check_in_at(test.id(10), null, '2027-01-05', null, null, '2027-01-05 10:00-06')$q$,
    '22023', 'invalid_request');
  result := private.check_in_at(test.id(10), test.id(104), '2027-01-05', E' \n', null, '2027-01-05 10:00-06');
  assert result ->> 'source' = 'check_in';
  assert (select count(*) = 3 from public.community_posts where group_id = test.id(10)),
    'a textless check-in publishes nothing';

  -- Day boundaries follow the group zone.
  perform private.check_in_at(test.id(10), test.id(105), '2027-01-05', null, null, '2027-01-05 23:59:59-06');
  perform private.check_in_at(test.id(10), test.id(106), '2027-01-06', null, null, '2027-01-06 00:00:00-06');
  assert (select count(*) = 2 from public.check_in_credits
    where group_id = test.id(10) and user_id = test.id(4));

  -- Nothing can be credited before the expectation began.
  assert not private.grant_credit(test.id(10), test.id(1), 'post', test.id(199), '2027-01-04 08:59-06');
  assert private.grant_credit(test.id(10), test.id(1), 'post', test.id(199), '2027-01-04 09:00-06');
  assert not private.grant_credit(test.id(10), test.id(1), 'reply', test.id(198), '2027-01-04 10:00-06');
end;
$$;

-- Scenarios 2 and 21: only the guided answer credits, and it publishes once.
do $$
declare
  result jsonb;
begin
  perform test.sign_in(test.id(2));
  perform private.create_post_at(test.id(20), test.id(200), 'Just chatting', null, '2027-01-05 07:00-06');
  perform private.create_post_at(test.id(20), test.id(201), 'Me too', test.id(200), '2027-01-05 07:05-06');
  assert not exists (select 1 from public.check_in_credits where group_id = test.id(20));
  assert not private.grant_credit(test.id(20), test.id(2), 'goal_activity', test.id(299), '2027-01-05 07:10-06');
  assert (private.get_group_page_at(test.id(20), '2027-01-05 07:15-06')
    -> 'check_in' -> 'me' ->> 'answer_required')::boolean;

  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(202), '2027-01-05', null, null, '2027-01-05 08:00-06')$q$,
    '22023', 'answer_required');
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(202), '2027-01-05', 'Slept early', 'An old question?', '2027-01-05 08:00-06')$q$,
    'PT409', 'question_changed');
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(202), '2027-01-05', 'Slept early', null, '2027-01-05 08:00-06')$q$,
    'PT409', 'question_changed');
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(202), '2027-01-05', repeat('x', 1001), 'What is one percent better?', '2027-01-05 08:00-06')$q$,
    '22023', 'invalid_answer');

  result := private.check_in_at(test.id(20), test.id(202), '2027-01-05', ' Slept early ',
    'What is one percent better?', '2027-01-05 08:00-06');
  assert result ->> 'source' = 'check_in_answer';
  assert result -> 'answer' ->> 'body' = 'Slept early';
  assert result -> 'answer' ->> 'prompt' = 'What is one percent better?';
  assert result -> 'answer' ->> 'type' = 'check_in_answer';
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(203), '2027-01-05', 'A second answer', 'What is one percent better?', '2027-01-05 09:00-06')$q$,
    'PT409', 'already_answered');

  perform test.sign_in(test.id(3));
  perform private.create_post_at(test.id(20), test.id(204), 'Well done', test.id(202), '2027-01-05 09:30-06');
  assert not exists (select 1 from public.check_in_credits
    where group_id = test.id(20) and user_id = test.id(3)), 'replying to an answer is not answering';
  assert (select count(*) = 1 from public.community_posts where kind = 'check_in_answer');
  assert (select count(*) = 1 from public.check_in_credits where group_id = test.id(20));
end;
$$;

-- Scenario 8 (check-in part): off days expect nothing and keep activity.
do $$
declare
  page jsonb;
begin
  perform test.sign_in(test.id(2));
  perform private.create_post_at(test.id(30), test.id(300), 'Tuesday note', null, '2027-01-05 12:00-06');
  assert not exists (select 1 from public.check_in_credits where group_id = test.id(30));
  assert exists (select 1 from public.community_posts where id = test.id(300));
  perform test.fails(
    $q$select private.check_in_at(test.id(30), test.id(301), '2027-01-05', null, null, '2027-01-05 12:00-06')$q$,
    'PT409', 'no_open_period');
  page := private.get_group_page_at(test.id(30), '2027-01-05 12:00-06');
  assert page -> 'check_in' ->> 'period' is null;
  assert (page -> 'check_in' ->> 'next_opens_at')::timestamptz = '2027-01-06 00:00-06';
  assert not (page -> 'check_in' -> 'me' ->> 'answer_required')::boolean;
  assert (page -> 'check_in' -> 'widgets' -> 'participation_current' ->> 'eligible')::integer = 0;
  perform private.create_post_at(test.id(30), test.id(302), 'Wednesday note', null, '2027-01-06 12:00-06');
  assert (select period_date = '2027-01-06' from public.check_in_credits where group_id = test.id(30));

  -- A weekly group credits once from Monday through Sunday.
  perform private.create_post_at(test.id(40), test.id(400), 'Tuesday', null, '2027-01-05 12:00-06');
  perform private.create_post_at(test.id(40), test.id(401), 'Sunday', null, '2027-01-10 23:00-06');
  perform private.create_post_at(test.id(40), test.id(402), 'Next week', null, '2027-01-11 00:00-06');
  assert (select array_agg(period_date order by period_date) = array[date '2027-01-04', date '2027-01-11']
    from public.check_in_credits where group_id = test.id(40));
end;
$$;

rollback;
