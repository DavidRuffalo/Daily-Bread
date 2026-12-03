-- Grants on every redesign object (TD-01 section 5.1).
begin;

do $$
declare
  table_name text;
  role_name text;
  privilege text;
  fn record;
begin
  foreach table_name in array array[
    'group_membership_spans', 'group_check_in_versions', 'check_in_credits',
    'community_posts', 'community_reactions', 'community_pins', 'goals',
    'goal_target_versions', 'goal_member_targets', 'goal_activity', 'goal_member_achievements'
  ] loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || table_name)::regclass),
      table_name || ' must have row level security';
    assert not exists (select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = table_name), table_name || ' has no policies';
    foreach role_name in array array['anon', 'authenticated'] loop
      foreach privilege in array array['select', 'insert', 'update', 'delete', 'truncate'] loop
        assert not has_table_privilege(role_name, 'public.' || table_name, privilege),
          format('%s must not %s %s', role_name, privilege, table_name);
      end loop;
    end loop;
  end loop;

  -- Only the two helpers that legacy constraints and views need are callable.
  for fn in
    select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname not in ('trim_name', 'weekly_period_snapshot')
  loop
    assert not has_function_privilege('anon', fn.oid, 'execute'), 'anon can run private.' || fn.proname;
    assert not has_function_privilege('authenticated', fn.oid, 'execute'),
      'authenticated can run private.' || fn.proname;
  end loop;

  for fn in
    select p.oid, p.proname, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'validate_group_config', 'create_group_with_config', 'update_group_settings',
      'get_group_config', 'check_in', 'create_post', 'set_reaction', 'pin_post', 'unpin_post',
      'get_group_page', 'get_community_feed', 'get_my_groups_overview', 'save_goal',
      'archive_goal', 'arrange_goals', 'set_my_goal_target', 'record_goal_activity',
      'void_goal_activity', 'get_goal_history', 'list_archived_goals', 'get_check_in_history')
  loop
    assert fn.prosecdef, fn.proname || ' must be security definer';
    assert 'search_path=""' = any (fn.proconfig), fn.proname || ' must pin its search path';
    assert not has_function_privilege('anon', fn.oid, 'execute'), 'anon can run ' || fn.proname;
    assert has_function_privilege('authenticated', fn.oid, 'execute'),
      'members cannot run ' || fn.proname;
  end loop;
  assert (select count(*) = 21 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'validate_group_config', 'create_group_with_config', 'update_group_settings',
      'get_group_config', 'check_in', 'create_post', 'set_reaction', 'pin_post', 'unpin_post',
      'get_group_page', 'get_community_feed', 'get_my_groups_overview', 'save_goal',
      'archive_goal', 'arrange_goals', 'set_my_goal_target', 'record_goal_activity',
      'void_goal_activity', 'get_goal_history', 'list_archived_goals', 'get_check_in_history')),
    'there is exactly one overload of each RPC';
end;
$$;

set local role anon;
select test.fails('select public.get_group_page(test.id(1))', '42501');
select test.fails('select public.get_my_groups_overview()', '42501');
select test.fails('select * from public.community_posts', '42501');
select test.fails('select * from public.goals', '42501');
select test.fails('select public.get_goal_history(test.id(1))', '42501');
reset role;

-- A signed-in role without an identity is refused by every function.
set local role authenticated;
select test.sign_in(null);
select test.fails($q$select public.validate_group_config('{"name":"A"}')$q$, '42501');
select test.fails($q$select public.create_group_with_config(test.id(1), '{"name":"A"}')$q$, '42501');
select test.fails($q$select public.update_group_settings(test.id(1), 1, '{}')$q$, '42501');
select test.fails('select public.get_group_config(test.id(1))', '42501');
select test.fails('select public.check_in(test.id(1), test.id(2), current_date)', '42501');
select test.fails($q$select public.create_post(test.id(1), test.id(2), 'Hi')$q$, '42501');
select test.fails($q$select public.set_reaction(test.id(2), 'encourage', true)$q$, '42501');
select test.fails('select public.pin_post(test.id(2))', '42501');
select test.fails('select public.unpin_post(test.id(1))', '42501');
select test.fails('select public.get_group_page(test.id(1))', '42501');
select test.fails('select public.get_community_feed(test.id(1))', '42501');
select test.fails('select public.get_my_groups_overview()', '42501');
select test.fails('select * from public.check_in_credits', '42501');
select test.fails(
  $q$select private.check_in_at(test.id(1), test.id(2), current_date, null, null, now())$q$, '42501');
reset role;

rollback;
