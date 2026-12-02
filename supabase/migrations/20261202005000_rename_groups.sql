begin;

create function public.rename_group(target_group_id uuid, new_name text, expected_name text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  normalized_name text := private.trim_name(new_name);
  current_name text;
begin
  perform 1 from public.group_members
  where group_id = target_group_id and user_id = auth.uid() and role = 'owner'
  for share;
  if not found then
    raise exception 'Only the group owner can rename the group.' using errcode = '42501';
  end if;

  if normalized_name is null or char_length(normalized_name) not between 1 and 80 then
    raise exception 'Use a group name between 1 and 80 characters.' using errcode = '22023';
  end if;
  if expected_name is null then
    raise exception 'Include the group name shown before editing.' using errcode = '22023';
  end if;

  select name into strict current_name from public.groups
  where id = target_group_id for no key update;
  if current_name = normalized_name then
    return current_name;
  end if;
  if current_name is distinct from expected_name then
    raise exception 'The group name has changed. Refresh it before saving again.'
      using errcode = 'PT409', detail = 'group_name_changed';
  end if;

  update public.groups set name = normalized_name where id = target_group_id;
  return normalized_name;
end;
$$;

revoke all on function public.rename_group(uuid, text, text) from public, anon, authenticated;
grant execute on function public.rename_group(uuid, text, text) to authenticated;

commit;
