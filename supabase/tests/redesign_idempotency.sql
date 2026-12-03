-- The retry contract (TD-01 section 6.4). 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1, 2, 3);

-- Configured creation.
do $$
declare
  config constant jsonb := '{"name":"Retry","time_zone":"nowhere","check_in":{"widgets":["checkin_total_group","participation_current"]}}';
  first_result jsonb;
  retried jsonb;
begin
  perform test.sign_in(test.id(1));
  first_result := private.create_group_with_config_at(test.id(10), config, '2027-01-04 09:00-06');
  -- Equivalent payloads normalize alike, and the original activation stays.
  retried := private.create_group_with_config_at(test.id(10),
    '{"name":" Retry ","description":null,"check_in":{"schedule":"daily","widgets":["participation_current","checkin_total_group"]},"time_zone":"nowhere"}',
    '2027-01-09 09:00-06');
  assert retried = first_result and (retried ->> 'time_zone_fallback')::boolean;
  assert (select activated_at = '2027-01-04 09:00-06' from public.group_check_in_versions
    where group_id = test.id(10));
  assert (select count(*) = 1 from public.group_members where group_id = test.id(10));
  perform test.fails(
    $q$select private.create_group_with_config_at(test.id(10), '{"name":"Different"}', now())$q$,
    'PT409', 'request_reused');
  perform test.sign_in(test.id(2));
  perform test.fails(format(
    'select private.create_group_with_config_at(test.id(10), %L, now())', config),
    'PT409', 'request_reused');
  perform public.create_group('Legacy', test.id(11));
  perform test.fails(
    $q$select private.create_group_with_config_at(test.id(11), '{"name":"Legacy"}', now())$q$,
    'PT409', 'request_reused');
end;
$$;

select test.join_at(test.id(10), 2, '2027-01-04 10:00-06');
select test.join_at(test.id(10), 3, '2027-01-04 10:00-06');

-- Quick check-in.
do $$
declare
  original jsonb;
begin
  perform test.sign_in(test.id(2));
  original := private.check_in_at(test.id(10), test.id(100), '2027-01-05', null, null, '2027-01-05 23:59:59-06');
  assert private.check_in_at(test.id(10), test.id(100), '2027-01-05', null, null, '2027-01-06 00:00:05-06')
    = original, 'a committed retry still succeeds after the boundary';
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(100), '2027-01-06', null, null, '2027-01-06 00:01-06')$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(101), '2027-01-05', null, null, '2027-01-06 00:00:05-06')$q$,
    'PT409', 'period_changed');

  -- A no-op stores nothing, so it behaves like an uncommitted request.
  perform private.create_post_at(test.id(10), test.id(102), 'Credit first', null, '2027-01-07 08:00-06');
  perform private.check_in_at(test.id(10), test.id(103), '2027-01-07', null, null, '2027-01-07 09:00-06');
  perform private.check_in_at(test.id(10), test.id(103), '2027-01-07', null, null, '2027-01-07 09:01-06');
  assert not exists (select 1 from public.check_in_credits where source_id = test.id(103));
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(103), '2027-01-07', null, null, '2027-01-08 09:00-06')$q$,
    'PT409', 'period_changed');
end;
$$;

-- Posts, reactions and pins.
do $$
declare
  original jsonb;
begin
  perform test.sign_in(test.id(2));
  original := private.create_post_at(test.id(10), test.id(110), 'Once', null, '2027-01-09 23:59-06');
  assert private.create_post_at(test.id(10), test.id(110), ' Once ', null, '2027-01-10 00:01-06') = original;
  assert not exists (select 1 from public.check_in_credits
    where user_id = test.id(2) and period_date = '2027-01-10'), 'a retry earns nothing new';
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(110), 'Changed', null, now())$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(110), 'Once', test.id(102), now())$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select private.create_post_at(test.id(11), test.id(110), 'Once', null, now())$q$,
    'PT409', 'request_reused');
  perform test.sign_in(test.id(3));
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(110), 'Once', null, now())$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select private.check_in_at(test.id(10), test.id(110), '2027-01-09', null, null, '2027-01-09 12:00-06')$q$,
    'PT409', 'request_reused');

  perform private.set_reaction_at(test.id(110), 'encourage', true);
  assert (private.set_reaction_at(test.id(110), 'encourage', true) ->> 'count')::integer = 1;
  perform private.set_reaction_at(test.id(110), 'encourage', false);
  assert (private.set_reaction_at(test.id(110), 'encourage', false) ->> 'count')::integer = 0;

  perform test.sign_in(test.id(1));
  perform private.pin_post_at(test.id(110), '2027-01-10 08:00-06');
  perform private.pin_post_at(test.id(110), '2027-01-10 09:00-06');
  assert (select pinned_at = '2027-01-10 08:00-06' from public.community_pins);
  assert private.unpin_post_at(test.id(10), '2027-01-10 10:00-06');
  assert private.unpin_post_at(test.id(10), '2027-01-10 10:00-06');
end;
$$;

-- Settings: values already stored or pending succeed even with a stale revision.
do $$
declare
  patch constant jsonb := '{"name":"Weekly now","check_in":{"schedule":"weekly"}}';
  saved jsonb;
begin
  perform test.sign_in(test.id(1));
  saved := private.update_group_settings_at(test.id(10), 1, patch, '2027-01-12 12:00-06');
  assert (saved ->> 'config_revision')::integer = 2;
  assert private.update_group_settings_at(test.id(10), 1, patch, '2027-01-13 12:00-06') = saved,
    'the retry neither writes nor moves the pending start';
  perform test.fails(
    $q$select private.update_group_settings_at(test.id(10), 1, '{"name":"Other"}', '2027-01-13 12:00-06')$q$,
    'PT409', 'config_changed');
  assert (private.update_group_settings_at(test.id(10), null, '{}', '2027-01-13 12:00-06')
    ->> 'config_revision')::integer = 2;
end;
$$;

-- Guided answers, then a departed author.
do $$
declare
  original jsonb;
  retried jsonb;
begin
  perform test.sign_in(test.id(1));
  perform test.group_at(20, 1, '2027-01-04 09:00-06', '{"check_in":{"mode":"guided","question":"Why?"}}');
  perform test.join_at(test.id(20), 2, '2027-01-04 10:00-06');
  perform test.sign_in(test.id(2));
  original := private.check_in_at(test.id(20), test.id(200), '2027-01-05', 'Because', 'Why?', '2027-01-05 23:00-06');
  perform test.sign_in(test.id(1));
  perform private.update_group_settings_at(test.id(20), 1, '{"check_in":{"question":"How?"}}', '2027-01-06 09:00-06');
  perform test.sign_in(test.id(2));
  retried := private.check_in_at(test.id(20), test.id(200), '2027-01-05', ' Because ', 'Why?', '2027-01-06 10:00-06');
  assert retried = original, 'the original answer returns after its period and question change';
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(200), '2027-01-05', 'Edited', 'Why?', '2027-01-06 10:00-06')$q$,
    'PT409', 'request_reused');
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(201), '2027-01-05', 'Late', 'How?', '2027-01-06 10:00-06')$q$,
    'PT409', 'period_changed');

  perform test.leave_at(test.id(20), 2, '2027-01-06 11:00-06');
  perform test.fails(
    $q$select private.check_in_at(test.id(20), test.id(200), '2027-01-05', 'Because', 'Why?', '2027-01-06 12:00-06')$q$,
    '42501');
end;
$$;

rollback;
