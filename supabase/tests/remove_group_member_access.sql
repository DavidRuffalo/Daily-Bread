begin;

insert into auth.users (id, email) values
  ('dd000014-0000-4000-8000-000000000001', 'remove-owner@example.invalid'),
  ('dd000014-0000-4000-8000-000000000002', 'remove-member@example.invalid'),
  ('dd000014-0000-4000-8000-000000000003', 'remove-peer@example.invalid'),
  ('dd000014-0000-4000-8000-000000000004', 'remove-outsider@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd000014-0000-4000-8000-000000000001', true);
select public.create_group('Removal test group', 'dd000014-0000-4000-8000-000000000010');
select set_config('request.jwt.claim.sub', 'dd000014-0000-4000-8000-000000000004', true);
select public.create_group('Unrelated group', 'dd000014-0000-4000-8000-000000000011');
reset role;

insert into public.group_members (group_id, user_id, role, joined_at) values
  ('dd000014-0000-4000-8000-000000000010', 'dd000014-0000-4000-8000-000000000002', 'member', '2000-01-01T00:00:00.123456Z'),
  ('dd000014-0000-4000-8000-000000000010', 'dd000014-0000-4000-8000-000000000003', 'member', '2000-01-01T00:00:00.123456Z'),
  ('dd000014-0000-4000-8000-000000000011', 'dd000014-0000-4000-8000-000000000002', 'member', '2000-01-01T00:00:00.123456Z');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.list_group_members_for_owner(uuid,integer,integer)', 'execute');
  assert not has_function_privilege(current_user, 'public.remove_group_member(uuid,uuid,timestamptz)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd000014-0000-4000-8000-000000000010';
  unrelated_group constant uuid := 'dd000014-0000-4000-8000-000000000011';
  owner_id constant uuid := 'dd000014-0000-4000-8000-000000000001';
  target_id constant uuid := 'dd000014-0000-4000-8000-000000000002';
  peer_id constant uuid := 'dd000014-0000-4000-8000-000000000003';
  outsider_id constant uuid := 'dd000014-0000-4000-8000-000000000004';
  note_id constant uuid := 'dd000014-0000-4000-8000-000000000020';
  old_join constant timestamptz := '2000-01-01T00:00:00.123456Z';
  invitation text;
  reason text;
begin
  perform set_config('request.jwt.claim.sub', target_id::text, true);
  perform public.submit_check_in(fixture_group, note_id, 'on_track', 'Posted before removal');
  assert not exists (select 1 from public.list_group_members_for_owner(fixture_group)),
    'a member cannot read removal details';
  begin
    perform public.remove_group_member(fixture_group, peer_id, old_join);
    raise exception 'an ordinary member cannot remove a peer';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  assert not exists (select 1 from public.list_group_members_for_owner(fixture_group)),
    'owning another group does not grant access to this roster';
  begin
    perform public.remove_group_member(fixture_group, target_id, old_join);
    raise exception 'an outsider cannot remove a member';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  select token into strict invitation from public.create_group_invite(fixture_group);
  assert (select count(*) = 3 from public.list_group_members_for_owner(fixture_group));
  assert exists (
    select 1 from public.list_group_members_for_owner(fixture_group) roster
    where roster.member_id = target_id and roster.joined_at = old_join
  ), 'the owner sees the member identity and exact membership date';
  assert exists (
    select 1 from public.list_group_members_for_owner(fixture_group) roster
    where roster.is_you and roster.role = 'owner' and roster.member_id is null and roster.joined_at is null
  ), 'the owner cannot select their own row for removal';
  begin
    perform public.remove_group_member(fixture_group, owner_id, now());
    raise exception 'the sole owner cannot remove themselves';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.remove_group_member(unrelated_group, target_id, old_join);
    raise exception 'an owner cannot remove a membership in a different group';
  exception when insufficient_privilege then null;
  end;

  assert public.remove_group_member(fixture_group, target_id, old_join);
  assert not public.remove_group_member(fixture_group, target_id, old_join),
    'retrying a committed removal reports an already absent member';
  assert exists (select 1 from public.group_check_in_history where id = note_id), 'history remains visible to members';
  assert exists (select 1 from public.list_group_members_for_owner(fixture_group) roster where roster.member_id = peer_id);

  perform set_config('request.jwt.claim.sub', target_id::text, true);
  assert not exists (select 1 from public.groups where id = fixture_group);
  assert not exists (select 1 from public.group_check_in_history where id = note_id);
  assert not exists (select 1 from public.list_group_members(fixture_group));
  assert exists (select 1 from public.groups where id = unrelated_group), 'other memberships remain active';
  begin
    perform public.submit_check_in(fixture_group, note_id, 'on_track', 'Posted before removal');
    raise exception 'a removed member cannot replay a check-in';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_weekly_check_in(fixture_group);
    raise exception 'a removed member cannot read the weekly check-in';
  exception when insufficient_privilege then null;
  end;
  perform public.join_group_by_invite(invitation);
  assert exists (select 1 from public.groups where id = fixture_group), 'a valid invite restores access';

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  begin
    perform public.remove_group_member(fixture_group, target_id, old_join);
    raise exception 'an old remove request cannot delete a new membership';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'group_membership_changed';
  end;
  assert exists (
    select 1 from public.list_group_members_for_owner(fixture_group) roster
    where roster.member_id = target_id and roster.joined_at <> old_join
  ), 'the new membership survives the stale request';
end;
$$;
reset role;

rollback;
