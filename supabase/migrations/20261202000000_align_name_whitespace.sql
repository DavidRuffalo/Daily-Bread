begin;

create schema if not exists private;

-- Match the whitespace and line terminators removed by JavaScript trim().
create function private.trim_name(value text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select pg_catalog.btrim(
    value,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'
  );
$$;

-- The checks also run for trusted writers. The helper lives outside the API schema.
grant execute on function private.trim_name(text) to public;

alter table public.profiles drop constraint profiles_display_name_valid;
alter table public.groups drop constraint groups_name_valid;

-- Keep group IDs and memberships. A blank profile uses the existing unset state.
update public.profiles
set display_name = nullif(private.trim_name(display_name), '')
where display_name is distinct from private.trim_name(display_name);

update public.groups
set name = coalesce(nullif(private.trim_name(name), ''), 'Untitled group')
where name is distinct from private.trim_name(name);

alter table public.profiles
  add constraint profiles_display_name_valid check (
    display_name is null
    or (display_name = private.trim_name(display_name)
        and char_length(display_name) between 1 and 80)
  );

alter table public.groups
  add constraint groups_name_valid check (
    name = private.trim_name(name) and char_length(name) between 1 and 80
  );

create or replace function public.create_group(group_name text, group_id uuid)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  normalized_name text := private.trim_name(group_name);
  result public.groups;
begin
  if caller_id is null then
    raise exception 'Sign in to create a group.' using errcode = '42501';
  end if;
  if normalized_name is null or char_length(normalized_name) not between 1 and 80 then
    raise exception 'Use a group name between 1 and 80 characters.' using errcode = '22023';
  end if;
  if group_id is null then
    raise exception 'A group ID is required.' using errcode = '22023';
  end if;

  insert into public.groups (id, name, created_by)
    values (group_id, normalized_name, caller_id)
    on conflict (id) do nothing
    returning * into result;

  if found then
    insert into public.group_members (group_id, user_id, role)
      values (result.id, caller_id, 'owner');
  else
    -- Retrying a request whose response was lost must not create a duplicate.
    select * into result from public.groups
      where id = group_id and created_by = caller_id and name = normalized_name;
    if not found then
      raise exception 'Unable to create this group.' using errcode = '23505';
    end if;
  end if;

  return result;
end;
$$;

commit;
