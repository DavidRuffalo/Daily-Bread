-- Membership history follows the existing RPCs (TD-01 section 4.2).
begin;
select test.users(1, 2, 3);

set local role authenticated;
do $$
declare
  invitation text;
  joined timestamptz;
begin
  perform test.sign_in(test.id(1));
  perform public.create_group('Legacy path', test.id(10));
  select token into strict invitation from public.create_group_invite(test.id(10));
  perform test.sign_in(test.id(2));
  perform public.join_group_by_invite(invitation);
  perform public.join_group_by_invite(invitation);
  select joined_at into strict joined from public.group_members where user_id = test.id(2);
  assert public.leave_group(test.id(10), joined);
  assert not public.leave_group(test.id(10), joined);
  perform public.join_group_by_invite(invitation);
  perform public.create_post(test.id(10), test.id(100), 'Back again');
end;
$$;
reset role;

do $$
begin
  assert (select count(*) = 1 from public.group_check_in_versions
    where group_id = test.id(10) and schedule = 'daily' and mode = 'quick'
      and group_threshold = 100), 'the legacy create path gets default settings';
  assert (select time_zone = 'America/Chicago' from public.groups where id = test.id(10));
  assert (select count(*) = 1 from public.group_membership_spans
    where user_id = test.id(1) and left_at is null);
  assert (select count(*) = 2 and count(left_at) = 1 and bool_and(left_at >= joined_at or left_at is null)
    from public.group_membership_spans where user_id = test.id(2)),
    'leaving closes a span and rejoining opens another';
  assert (select count(*) = 1 from public.check_in_credits where user_id = test.id(2));
end;
$$;

-- Administrative deletions still cascade cleanly (TD-02 section 8.4).
insert into public.community_reactions (post_id, user_id, kind)
values (test.id(100), test.id(1), 'encourage');
insert into public.community_pins (group_id, local_date, post_id, expires_at, pinned_by)
values (test.id(10), current_date, test.id(100), now() + interval '1 day', test.id(1));

delete from auth.users where id = test.id(2);
do $$
begin
  assert not exists (select 1 from public.group_membership_spans where user_id = test.id(2));
  assert not exists (select 1 from public.check_in_credits where user_id = test.id(2));
  assert not exists (select 1 from public.community_posts);
  assert not exists (select 1 from public.community_pins);
  assert not exists (select 1 from public.community_reactions);
end;
$$;

select test.sign_in(test.id(1));
select private.create_post_at(test.id(10), test.id(101), 'Owner post', null, now());
select private.pin_post_at(test.id(101));
delete from public.groups where id = test.id(10);
do $$
begin
  assert not exists (select 1 from public.group_membership_spans);
  assert not exists (select 1 from public.group_check_in_versions);
  assert not exists (select 1 from public.check_in_credits);
  assert not exists (select 1 from public.community_posts);
end;
$$;

-- Deleting the account that owns a configured group removes it too.
select test.group_at(20, 3, now());
select private.create_post_at(test.id(20), test.id(102), 'Soon gone', null, now());
delete from auth.users where id = test.id(3);
do $$
begin
  assert not exists (select 1 from public.groups where id = test.id(20));
  assert not exists (select 1 from public.check_in_credits);
end;
$$;

rollback;
