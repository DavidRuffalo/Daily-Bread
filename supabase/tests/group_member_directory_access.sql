begin;

insert into auth.users (id, email) values
  ('dd00000f-0000-4000-8000-000000000001', 'roster-owner@example.invalid'),
  ('dd00000f-0000-4000-8000-000000000002', 'roster-member@example.invalid'),
  ('dd00000f-0000-4000-8000-000000000003', 'roster-outsider@example.invalid');
update public.profiles set display_name = 'Group Owner' where id = 'dd00000f-0000-4000-8000-000000000001';
update public.profiles set display_name = 'Private Group Owner' where id = 'dd00000f-0000-4000-8000-000000000003';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd00000f-0000-4000-8000-000000000001', true);
select public.create_group('Roster fixture', 'dd00000f-0000-4000-8000-000000000010');
select set_config('request.jwt.claim.sub', 'dd00000f-0000-4000-8000-000000000003', true);
select public.create_group('Private roster fixture', 'dd00000f-0000-4000-8000-000000000011');
reset role;

insert into public.group_members (group_id, user_id, role) values
  ('dd00000f-0000-4000-8000-000000000010', 'dd00000f-0000-4000-8000-000000000002', 'member');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.list_group_members(uuid)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  roster_group constant uuid := 'dd00000f-0000-4000-8000-000000000010';
  private_group constant uuid := 'dd00000f-0000-4000-8000-000000000011';
  roster jsonb;
begin
  assert (select count(*) = 0 from public.list_group_members(roster_group)),
    'an outsider who owns another group cannot read this group roster';
  assert (select count(*) = 0 from public.list_group_members(null)),
    'a null group returns an empty result';

  perform set_config('request.jwt.claim.sub', 'dd00000f-0000-4000-8000-000000000001', true);
  select jsonb_agg(to_jsonb(member)) into roster from public.list_group_members(roster_group) member;
  assert roster = '[
    {"display_name":"Group Owner","role":"owner","is_you":true},
    {"display_name":null,"role":"member","is_you":false}
  ]'::jsonb, 'the owner sees the group order and only the three roster fields';

  perform set_config('request.jwt.claim.sub', 'dd00000f-0000-4000-8000-000000000002', true);
  select jsonb_agg(to_jsonb(member)) into roster from public.list_group_members(roster_group) member;
  assert roster = '[
    {"display_name":"Group Owner","role":"owner","is_you":false},
    {"display_name":null,"role":"member","is_you":true}
  ]'::jsonb, 'ordinary members see the roster and only their own row has is_you';
  assert (select count(*) = 0 from public.list_group_members(private_group)),
    'membership of one group grants no access to another';
  assert (select count(*) = 1 from public.profiles), 'the normal profile policy still exposes only the caller';
end;
$$;
reset role;

delete from public.group_members where user_id = 'dd00000f-0000-4000-8000-000000000002';

set local role authenticated;
do $$
begin
  assert (select count(*) = 0 from public.list_group_members('dd00000f-0000-4000-8000-000000000010')),
    'leaving a group removes roster access';
end;
$$;
reset role;

rollback;
