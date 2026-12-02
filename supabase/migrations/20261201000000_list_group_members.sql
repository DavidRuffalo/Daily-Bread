begin;

create function public.list_group_members(target_group_id uuid)
returns table (display_name text, role text, is_you boolean)
language sql stable security definer set search_path = ''
as $$
  select profile.display_name, member.role, member.user_id = caller.user_id
  from public.group_members caller
  join public.group_members member on member.group_id = caller.group_id
  left join public.profiles profile on profile.id = member.user_id
  where caller.group_id = target_group_id and caller.user_id = (select auth.uid())
  order by (member.role = 'owner') desc, member.joined_at, member.user_id;
$$;

revoke all on function public.list_group_members(uuid) from public, anon, authenticated;
grant execute on function public.list_group_members(uuid) to authenticated;

commit;
