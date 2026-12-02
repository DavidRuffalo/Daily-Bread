begin;

insert into auth.users (id, email) values
  ('dd000011-0000-4000-8000-000000000001', 'leave-owner@example.invalid'),
  ('dd000011-0000-4000-8000-000000000002', 'leave-member@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd000011-0000-4000-8000-000000000001', true);
select public.create_group('Group to leave', 'dd000011-0000-4000-8000-000000000010');
select set_config('request.jwt.claim.sub', 'dd000011-0000-4000-8000-000000000002', true);
select public.create_group('Separate group', 'dd000011-0000-4000-8000-000000000011');
reset role;

insert into public.group_members (group_id, user_id, role, joined_at) values
  ('dd000011-0000-4000-8000-000000000010', 'dd000011-0000-4000-8000-000000000002', 'member', '2000-01-01T00:00:00Z');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.leave_group(uuid,timestamptz)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd000011-0000-4000-8000-000000000010';
  separate_group constant uuid := 'dd000011-0000-4000-8000-000000000011';
  owner_id constant uuid := 'dd000011-0000-4000-8000-000000000001';
  member_id constant uuid := 'dd000011-0000-4000-8000-000000000002';
  note_id constant uuid := 'dd000011-0000-4000-8000-000000000020';
  old_join constant timestamptz := '2000-01-01T00:00:00Z';
  invitation text;
  reason text;
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  select token into strict invitation from public.create_group_invite(fixture_group);
  begin
    perform public.leave_group(fixture_group, (select joined_at from public.group_members where group_id = fixture_group));
    raise exception 'the only owner cannot leave';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', member_id::text, true);
  perform public.submit_check_in(fixture_group, note_id, 'on_track', 'Posted before leaving');
  assert public.leave_group(fixture_group, old_join), 'a member can leave their own group';
  assert not public.leave_group(fixture_group, old_join), 'retry succeeds as an already absent membership';
  assert not exists (select 1 from public.groups where id = fixture_group);
  assert not exists (select 1 from public.check_ins where id = note_id);
  assert exists (select 1 from public.groups where id = separate_group), 'other group access stays intact';
  begin
    perform public.submit_check_in(fixture_group, note_id, 'on_track', 'Posted before leaving');
    raise exception 'a former member cannot replay a check-in';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert exists (select 1 from public.check_ins where id = note_id), 'history survives leaving';
  assert exists (select 1 from public.group_members where group_id = fixture_group and role = 'owner');

  perform set_config('request.jwt.claim.sub', member_id::text, true);
  perform public.join_group_by_invite(invitation);
  assert exists (select 1 from public.group_members where group_id = fixture_group and role = 'member');
  begin
    perform public.leave_group(fixture_group, old_join);
    raise exception 'an old leave request must not delete the new membership';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'group_membership_changed';
  end;
  assert exists (select 1 from public.check_ins where id = note_id), 'an invite can restore access as a member';
end;
$$;
reset role;

rollback;
