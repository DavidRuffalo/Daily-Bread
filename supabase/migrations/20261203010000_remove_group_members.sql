begin;

-- Only owners need the identity and revision of a removable membership.
create function public.list_group_members_for_owner(target_group_id uuid, page_offset integer default 0, page_limit integer default 21)
returns table (display_name text, role text, is_you boolean, member_id uuid, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select profile.display_name, member.role, member.user_id = caller.user_id,
    case when member.role = 'member' then member.user_id end,
    case when member.role = 'member' then member.joined_at end
  from public.group_members caller
  join public.group_members member on member.group_id = caller.group_id
  left join public.profiles profile on profile.id = member.user_id
  where caller.group_id = target_group_id and caller.user_id = (select auth.uid()) and caller.role = 'owner'
  order by (member.role = 'owner') desc, member.joined_at, member.user_id
  offset greatest(page_offset, 0) limit greatest(0, least(page_limit, 101));
$$;

create function public.remove_group_member(
  target_group_id uuid,
  target_member_id uuid,
  expected_joined_at timestamptz
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  membership public.group_members;
begin
  if caller_id is null then
    raise exception 'Sign in to manage group members.' using errcode = '42501';
  end if;
  if target_group_id is null or target_member_id is null or expected_joined_at is null then
    raise exception 'Include the group, member, and membership date.' using errcode = '22023';
  end if;

  perform 1 from public.group_members
  where group_id = target_group_id and user_id = caller_id and role = 'owner'
  for key share;
  if not found then
    raise exception 'Only the group owner can remove members.' using errcode = '42501';
  end if;
  if target_member_id = caller_id then
    raise exception 'The owner must keep their group membership.' using errcode = '42501';
  end if;

  -- Serialize with posting, leaving, and removal of the same membership.
  select * into membership from public.group_members
  where group_id = target_group_id and user_id = target_member_id for update;
  if not found then
    return false;
  end if;
  if membership.role <> 'member' then
    raise exception 'Only regular members can be removed.' using errcode = '42501';
  end if;
  if membership.joined_at is distinct from expected_joined_at then
    raise exception 'This group membership has changed.'
      using errcode = 'PT409', detail = 'group_membership_changed';
  end if;

  delete from public.group_members where group_id = target_group_id and user_id = target_member_id;
  return true;
end;
$$;

revoke all on function public.list_group_members_for_owner(uuid,integer,integer) from public, anon, authenticated;
revoke all on function public.remove_group_member(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.list_group_members_for_owner(uuid,integer,integer) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid, timestamptz) to authenticated;

commit;
