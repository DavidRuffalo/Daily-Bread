begin;

insert into auth.users (id, email) values
  ('dd000010-0000-4000-8000-000000000001', 'rename-owner@example.invalid'),
  ('dd000010-0000-4000-8000-000000000002', 'rename-member@example.invalid'),
  ('dd000010-0000-4000-8000-000000000003', 'rename-outsider@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd000010-0000-4000-8000-000000000001', true);
select public.create_group('Original name', 'dd000010-0000-4000-8000-000000000010');
reset role;

insert into public.group_members (group_id, user_id, role) values
  ('dd000010-0000-4000-8000-000000000010', 'dd000010-0000-4000-8000-000000000002', 'member');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.rename_group(uuid,text,text)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  fixture_group constant uuid := 'dd000010-0000-4000-8000-000000000010';
  saved_name text;
  invitation text;
  reason text;
  invalid_name text;
begin
  perform public.submit_check_in(fixture_group, 'dd000010-0000-4000-8000-000000000020', 'on_track', 'Before rename');
  select token into strict invitation from public.create_group_invite(fixture_group);

  foreach invalid_name in array array[null, E'\t\n', U&'\00A0\3000', repeat('x', 81)] loop
    begin
      perform public.rename_group(fixture_group, invalid_name, 'Original name');
      raise exception 'blank or overlong group names must fail';
    exception when invalid_parameter_value then null;
    end;
  end loop;

  saved_name := public.rename_group(fixture_group, E'\tNew name\n', 'Original name');
  assert saved_name = 'New name';
  assert public.rename_group(fixture_group, 'New name', 'Original name') = saved_name,
    'an exact retry can confirm the saved name';
  begin
    perform public.rename_group(fixture_group, 'Stale rename', 'Original name');
    raise exception 'a stale editor must not overwrite the name';
  exception when sqlstate 'PT409' then
    get stacked diagnostics reason = pg_exception_detail;
    assert reason = 'group_name_changed';
  end;

  assert (select group_name = 'New name' from public.preview_group_invite(invitation)),
    'the existing invitation still opens the renamed group';
  assert (select note = 'Before rename' from public.check_ins where group_id = fixture_group),
    'group history survives the rename';

  perform set_config('request.jwt.claim.sub', 'dd000010-0000-4000-8000-000000000002', true);
  assert (select name = 'New name' from public.groups where id = fixture_group);
  begin
    perform public.rename_group(fixture_group, 'Member attempt', 'New name');
    raise exception 'a member cannot rename the group';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', 'dd000010-0000-4000-8000-000000000003', true);
  begin
    perform public.rename_group(fixture_group, 'Outsider attempt', 'New name');
    raise exception 'an outsider cannot rename the group';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

rollback;
