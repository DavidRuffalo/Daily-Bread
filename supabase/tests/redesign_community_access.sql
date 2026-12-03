-- Posts, replies, reactions, pins, the feed and the groups overview.
-- Users: 1 owner, 2 member, 3 outsider (owns group 20), 4 former member.
-- 2027-01-04 is a Monday; Chicago is UTC-6.
begin;
select test.users(1, 2, 3, 4);
update public.profiles set display_name = 'Ada' where id = test.id(1);
select test.group_at(10, 1, '2027-01-04 09:00-06');
select test.group_at(20, 3, '2027-01-04 09:00-06');
select test.join_at(test.id(10), 2, '2027-01-04 10:00-06');
select test.join_at(test.id(10), 4, '2027-01-04 10:00-06');

select test.sign_in(test.id(4));
select private.create_post_at(test.id(10), test.id(100), 'Before leaving', null, '2027-01-04 11:00-06');
select test.leave_at(test.id(10), 4, '2027-01-04 12:00-06');
select test.sign_in(test.id(3));
select private.create_post_at(test.id(20), test.id(200), 'Other group', null, '2027-01-04 11:00-06');

do $$
declare
  post jsonb;
  reply jsonb;
begin
  perform test.sign_in(test.id(1));
  post := private.create_post_at(test.id(10), test.id(101), E'  Welcome!\n ', null, '2027-01-05 08:00-06');
  assert post ->> 'body' = 'Welcome!' and post ->> 'author_name' = 'Ada';
  assert post ->> 'type' = 'post' and (post ->> 'author_is_you')::boolean;
  perform test.sign_in(test.id(2));
  reply := private.create_post_at(test.id(10), test.id(102), 'Hello', test.id(101), '2027-01-05 09:00-06');
  assert reply ->> 'type' = 'reply' and reply ->> 'author_name' = 'Group member';

  -- One level of threading, inside one group.
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(103), 'Nested', test.id(102), '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_parent');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(103), 'Crossed', test.id(200), '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_parent');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(103), 'Orphan', test.id(999), '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_parent');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(103), E' \n ', null, '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_body');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(103), repeat('x', 2001), null, '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_body');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), null, 'No id', null, '2027-01-05 09:05-06')$q$,
    '22023', 'invalid_request');

  assert (private.set_reaction_at(test.id(101), 'encourage', true) ->> 'count')::integer = 1;
  perform test.fails($q$select private.set_reaction_at(test.id(101), 'angry', true)$q$,
    '22023', 'invalid_reaction');
  perform test.fails($q$select private.set_reaction_at(test.id(101), 'encourage', null)$q$,
    '22023', 'invalid_reaction');
  -- A missing post and another group's post look the same.
  perform test.fails($q$select private.set_reaction_at(test.id(200), 'encourage', true)$q$, '42501');
  perform test.fails($q$select private.set_reaction_at(test.id(999), 'encourage', true)$q$, '42501');

  -- Only the owner features a discussion.
  perform test.fails($q$select private.pin_post_at(test.id(101), '2027-01-05 20:00-06')$q$, '42501');
  perform test.fails($q$select private.unpin_post_at(test.id(10), '2027-01-05 20:00-06')$q$, '42501');
  perform test.sign_in(test.id(3));
  perform test.fails($q$select private.pin_post_at(test.id(101), '2027-01-05 20:00-06')$q$, '42501');
  perform test.fails($q$select private.set_reaction_at(test.id(101), 'encourage', true)$q$, '42501');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(104), 'Intruder', null, '2027-01-05 09:05-06')$q$,
    '42501');
  perform test.sign_in(test.id(4));
  perform test.fails($q$select private.set_reaction_at(test.id(101), 'encourage', true)$q$, '42501');
  perform test.fails(
    $q$select private.create_post_at(test.id(10), test.id(100), 'Before leaving', null, '2027-01-05 09:05-06')$q$,
    '42501');

  perform test.sign_in(test.id(1));
  perform test.fails($q$select private.pin_post_at(test.id(102), '2027-01-05 20:00-06')$q$,
    '22023', 'invalid_post');
  perform test.fails($q$select private.pin_post_at(test.id(999), '2027-01-05 20:00-06')$q$, '42501');
end;
$$;

-- Scenario 22: a pin lasts until the next group-local midnight, one per day.
do $$
declare
  pin jsonb;
  page jsonb;
begin
  perform test.sign_in(test.id(1));
  perform private.pin_post_at(test.id(100), '2027-01-05 19:00-06');
  pin := private.pin_post_at(test.id(101), '2027-01-05 20:00-06');
  assert pin ->> 'local_date' = '2027-01-05';
  assert (pin ->> 'expires_at')::timestamptz = '2027-01-06 00:00-06';
  assert (select count(*) = 1 from public.community_pins), 'a second pin replaces the first';
  perform test.sign_in(test.id(2));
  page := private.get_group_page_at(test.id(10), '2027-01-05 23:59:59-06');
  assert page -> 'pin' -> 'post' ->> 'id' = test.id(101)::text;
  assert (page -> 'pin' -> 'post' -> 'reactions' -> 'encourage' ->> 'mine')::boolean;
  assert private.get_group_page_at(test.id(10), '2027-01-06 00:00-06') ->> 'pin' is null;
  perform test.sign_in(test.id(1));
  perform private.pin_post_at(test.id(101), '2027-01-06 08:00-06');
  assert private.unpin_post_at(test.id(10), '2027-01-06 09:00-06');
  assert (select count(*) = 1 from public.community_pins), 'unpinning clears only today';
  assert exists (select 1 from public.community_posts where id = test.id(101));
end;
$$;

-- The feed merges legacy check-ins and pages with a stable cursor.
insert into public.check_ins (id, group_id, user_id, author_name, status, note, created_at) values
  (test.id(301), test.id(10), test.id(4), 'Departed', 'needs_support', 'Old note', '2027-01-04 11:30-06'),
  (test.id(302), test.id(10), test.id(1), 'Ada', 'on_track', 'Tied time', '2027-01-05 08:00-06'),
  (test.id(303), test.id(20), test.id(3), 'Other', 'on_track', 'Other group note', '2027-01-05 08:00-06');

do $$
declare
  page jsonb;
  seen text[] := '{}';
  cursor_value jsonb;
  pages integer := 0;
begin
  perform test.sign_in(test.id(2));
  loop
    page := public.get_community_feed(
      test.id(10), (cursor_value ->> 'created_at')::timestamptz, (cursor_value ->> 'id')::uuid, 1);
    pages := pages + 1;
    seen := seen || array(select item ->> 'id' from jsonb_array_elements(page -> 'items') item);
    cursor_value := page -> 'next_cursor';
    exit when cursor_value is null or jsonb_typeof(cursor_value) = 'null' or pages > 10;
  end loop;
  assert seen = array[test.id(302), test.id(101), test.id(301), test.id(100)]::text[], seen::text;
  assert pages = 4, 'the last page has no cursor';

  page := public.get_community_feed(test.id(10));
  assert jsonb_array_length(page -> 'items') = 4;
  assert jsonb_typeof(page -> 'next_cursor') = 'null';
  assert page -> 'items' -> 0 ->> 'type' = 'legacy_check_in';
  assert page -> 'items' -> 1 -> 'replies' -> 0 ->> 'body' = 'Hello';
  assert (page -> 'items' -> 1 -> 'reactions' -> 'encourage' ->> 'count')::integer = 1;
  assert page -> 'items' -> 2 ->> 'status' = 'needs_support';
  assert jsonb_typeof(page -> 'items' -> 2 -> 'weekly_period') = 'null';

  perform test.fails($q$select public.get_community_feed(test.id(10), null, null, 0)$q$,
    '22023', 'invalid_page');
  perform test.fails($q$select public.get_community_feed(test.id(10), null, null, 51)$q$,
    '22023', 'invalid_page');
  perform test.fails($q$select public.get_community_feed(test.id(10), now(), null, 5)$q$,
    '22023', 'invalid_page');
  perform test.fails('select public.get_community_feed(test.id(20))', '42501');

  assert not private.set_reaction_at(test.id(101), 'encourage', false) -> 'active' = 'true';
  assert (private.set_reaction_at(test.id(101), 'encourage', false) ->> 'count')::integer = 0;
end;
$$;

do $$
declare
  overview jsonb;
begin
  perform test.sign_in(test.id(2));
  overview := private.get_my_groups_overview_at('2027-01-05 10:00-06');
  assert jsonb_array_length(overview) = 1, 'only current memberships are listed';
  assert overview -> 0 ->> 'role' = 'member';
  assert (overview -> 0 ->> 'member_count')::integer = 2;
  assert overview -> 0 -> 'check_in' -> 'period' ->> 'date' = '2027-01-05';
  assert (overview -> 0 -> 'check_in' ->> 'credited')::boolean;
  assert (overview -> 0 -> 'check_in' ->> 'eligible')::integer = 2;
  assert (overview -> 0 -> 'check_in' ->> 'credited_count')::integer = 2;
  perform test.sign_in(test.id(4));
  assert private.get_my_groups_overview_at('2027-01-05 10:00-06') = '[]'::jsonb;
end;
$$;

rollback;
