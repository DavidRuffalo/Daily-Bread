do $$
begin
  assert (select bool_and(to_jsonb(g) - 'featured_goal_id' = to_jsonb(b))
    from public.groups g join groups_before b using (id)), 'groups are unchanged';
  assert not exists (select * from credits_before except select * from public.check_in_credits);
  assert not exists (select * from posts_before except select * from public.community_posts);
  assert not exists (select * from versions_before except select * from public.group_check_in_versions);
  assert not exists (select 1 from public.goals), 'no goal is invented';
end;
$$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000050-0000-4000-8000-000000000001', false);
do $$
declare
  grp constant uuid := 'dd000050-0000-4000-8000-000000000010';
  page jsonb;
begin
  -- A creation retried across the upgrade still matches its stored digest.
  assert public.create_group_with_config(grp,
    '{"name":"Before goals","time_zone":"UTC","check_in":{"widgets":["checkin_total_group"]}}')
    ->> 'group_id' = grp::text;

  page := public.get_group_page(grp);
  assert page -> 'goals' = '[]'::jsonb and page -> 'personal_goals' = '[]'::jsonb;
  assert (page -> 'check_in' -> 'widgets' -> 'checkin_total_group' ->> 'total')::integer = 1;
  assert public.get_group_config(grp) -> 'goals' = '[]'::jsonb;
  assert public.get_community_feed(grp) -> 'items' -> 0 ->> 'body' = 'Posted before goals';

  perform public.save_goal('dd000050-0000-4000-8000-000000000201', grp, null,
    '{"name":"Read","method":"complete","rhythm":"daily"}');
  assert jsonb_array_length(public.get_group_page(grp) -> 'goals') = 1;
end;
$$;
reset role;
