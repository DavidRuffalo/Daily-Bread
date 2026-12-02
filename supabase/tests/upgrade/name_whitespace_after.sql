do $$
begin
  assert (select count(*) = 3 from public.groups), 'all fixture groups survive';
  assert (
    select bool_and(to_jsonb(g) = jsonb_set(to_jsonb(b), '{name}', to_jsonb(
      case b.id
        when 'dd000009-0000-4000-8000-000000000010' then 'Untitled group'
        when 'dd000009-0000-4000-8000-000000000011' then 'Morning Readers'
        else b.name
      end
    )))
    from public.groups g join groups_before b using (id)
  ), 'only legacy group name whitespace changes';
  assert (select count(*) = 2 from public.profiles), 'both profiles survive';
  assert (
    select bool_and(to_jsonb(p) = jsonb_set(to_jsonb(b), '{display_name}',
      case b.id
        when 'dd000009-0000-4000-8000-000000000001' then 'null'::jsonb
        else to_jsonb('Ada'::text)
      end
    ))
    from public.profiles p join profiles_before b using (id)
  ), 'only legacy profile name whitespace changes';
  assert (
    select array_agg(to_jsonb(m) order by group_id, user_id) from public.group_members m
  ) = (
    select array_agg(to_jsonb(m) order by group_id, user_id) from memberships_before m
  ), 'group memberships stay intact';
  assert (select to_jsonb(c) from public.check_ins c) = (select to_jsonb(c) from check_ins_before c),
    'the historical check-in, including its author snapshot, stays intact';
end;
$$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000009-0000-4000-8000-000000000001', false);
do $$
declare
  retried_group public.groups;
  posted_check_in public.check_ins;
begin
  retried_group := public.create_group(U&'\FEFFMorning Readers\2028', 'dd000009-0000-4000-8000-000000000011');
  assert retried_group.name = 'Morning Readers', 'legacy padded request can be retried';

  posted_check_in := public.submit_check_in(
    'dd000009-0000-4000-8000-000000000010',
    'dd000009-0000-4000-8000-000000000021',
    'on_track',
    'A note after the migration'
  );
  assert posted_check_in.author_name = 'Group member', 'new posts use the existing fallback for cleared names';
end;
$$;
reset role;
