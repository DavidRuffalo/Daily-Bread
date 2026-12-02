begin;

create function public.leave_group(target_group_id uuid, expected_joined_at timestamptz)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  membership public.group_members;
begin
  if caller_id is null then
    raise exception 'Sign in to leave a group.' using errcode = '42501';
  end if;
  if target_group_id is null or expected_joined_at is null then
    raise exception 'Include the group and its membership date.' using errcode = '22023';
  end if;

  select * into membership from public.group_members
  where group_id = target_group_id and user_id = caller_id for update;
  if not found then
    return false;
  end if;
  if membership.role = 'owner' then
    raise exception 'The owner must keep their group membership.' using errcode = '42501';
  end if;
  if membership.joined_at is distinct from expected_joined_at then
    raise exception 'Your group membership has changed.'
      using errcode = 'PT409', detail = 'group_membership_changed';
  end if;

  delete from public.group_members
  where group_id = target_group_id and user_id = caller_id;
  return true;
end;
$$;

revoke all on function public.leave_group(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.leave_group(uuid, timestamptz) to authenticated;

commit;
