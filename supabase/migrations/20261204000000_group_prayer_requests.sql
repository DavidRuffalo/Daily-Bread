begin;

create table public.group_prayer_requests (
  id uuid primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  body text not null check (body = private.trim_name(body) and char_length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);

create index group_prayer_requests_by_group
  on public.group_prayer_requests (group_id, created_at desc, id desc);

alter table public.group_prayer_requests enable row level security;
revoke all on table public.group_prayer_requests from public, anon, authenticated;

create table public.group_prayer_responses (
  request_id uuid not null references public.group_prayer_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (request_id, user_id)
);

alter table public.group_prayer_responses enable row level security;
revoke all on table public.group_prayer_responses from public, anon, authenticated;

create function private.prayer_response_summary(target_request_id uuid, viewer uuid)
returns table (prayer_count bigint, prayed boolean)
language sql stable set search_path = ''
as $$
  select count(*), coalesce(bool_or(r.user_id = viewer), false)
  from public.group_prayer_responses r
  where r.request_id = target_request_id;
$$;

revoke all on function private.prayer_response_summary(uuid,uuid) from public, anon, authenticated;

create function public.get_group_prayer_requests(
  target_group_id uuid, before_created_at timestamptz default null, before_id uuid default null
)
returns table (id uuid, author_name text, body text, created_at timestamptz, prayer_count bigint, prayed boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'Join this group to read prayer requests.' using errcode = '42501';
  end if;
  if (before_created_at is null) <> (before_id is null) then
    raise exception 'Use a complete prayer request cursor.' using errcode = '22023';
  end if;

  return query
    select p.id, p.author_name, p.body, p.created_at, summary.prayer_count, summary.prayed
    from public.group_prayer_requests p
    cross join lateral private.prayer_response_summary(p.id, (select auth.uid())) summary
    where p.group_id = target_group_id
      and (before_id is null or (p.created_at, p.id) < (before_created_at, before_id))
    order by p.created_at desc, p.id desc
    limit 21;
end;
$$;

create function public.post_group_prayer_request(target_group_id uuid, request_id uuid, request_body text)
returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC'
as $$
declare
  viewer uuid := auth.uid();
  clean_body text := private.trim_name(request_body);
  posted public.group_prayer_requests;
begin
  -- Serialize posting with removal from the group.
  perform 1 from public.group_members m
    where m.group_id = target_group_id and m.user_id = viewer
    for key share;
  if not found then
    raise exception 'Join this group to post prayer requests.' using errcode = '42501';
  end if;
  if request_id is null then
    raise exception 'A prayer request needs an ID.' using errcode = '22023', detail = 'invalid_request';
  end if;
  if clean_body is null or char_length(clean_body) not between 1 and 2000 then
    raise exception 'Write between 1 and 2,000 characters.' using errcode = '22023', detail = 'invalid_body';
  end if;

  insert into public.group_prayer_requests (id, group_id, author_id, author_name, body)
    values (request_id, target_group_id, viewer, private.author_name_for(viewer), clean_body)
    on conflict (id) do nothing
    returning * into posted;
  if not found then
    select p.* into posted
    from public.group_prayer_requests p
    where p.id = request_id and p.group_id = target_group_id and p.author_id = viewer and p.body = clean_body;
    if not found then
      raise exception 'This prayer request ID was already used.' using errcode = 'PT409', detail = 'request_reused';
    end if;
  end if;

  return jsonb_build_object(
    'id', posted.id, 'author_name', posted.author_name, 'body', posted.body, 'created_at', posted.created_at
  ) || (select to_jsonb(summary) from private.prayer_response_summary(posted.id, viewer) summary);
end;
$$;

create function public.set_group_prayer_response(target_request_id uuid, active boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  -- Serialize writes to the same request and check membership before either action.
  perform 1
  from public.group_prayer_requests p
  join public.group_members m on m.group_id = p.group_id and m.user_id = viewer
  where p.id = target_request_id
  for no key update of p for key share of m;
  if not found then
    raise exception 'Join this group to respond to prayer requests.' using errcode = '42501';
  end if;
  if active is null then
    raise exception 'Specify whether to record a prayer.' using errcode = '22023', detail = 'invalid_request';
  end if;

  if active then
    insert into public.group_prayer_responses (request_id, user_id)
      values (target_request_id, viewer)
      on conflict do nothing;
  else
    delete from public.group_prayer_responses r
    where r.request_id = target_request_id and r.user_id = viewer;
  end if;

  return (select to_jsonb(summary) from private.prayer_response_summary(target_request_id, viewer) summary);
end;
$$;

revoke all on function public.get_group_prayer_requests(uuid,timestamptz,uuid) from public, anon, authenticated;
revoke all on function public.post_group_prayer_request(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.set_group_prayer_response(uuid,boolean) from public, anon, authenticated;
grant execute on function public.get_group_prayer_requests(uuid,timestamptz,uuid) to authenticated;
grant execute on function public.post_group_prayer_request(uuid,uuid,text) to authenticated;
grant execute on function public.set_group_prayer_response(uuid,boolean) to authenticated;

commit;
