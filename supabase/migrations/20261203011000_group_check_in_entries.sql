begin;

-- Members can review shared answers, old status updates, and their own credited
-- periods. Another person's private goal activity is never included.
create function public.get_group_check_in_entries(
  target_group_id uuid, entry_filter text default 'all',
  before_time timestamptz default null, before_key text default null, page_size integer default 21
)
returns table (
  entry_key text, posted_at timestamptz, author_name text, status text,
  question text, answer text, opens_at timestamptz, closes_at timestamptz, time_zone text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.group_members m where m.group_id = target_group_id and m.user_id = viewer
  ) then
    raise exception 'Join this group to see its check-ins.' using errcode = '42501';
  end if;
  if entry_filter is null or entry_filter not in ('all', 'mine', 'needs_support')
    or page_size is null or page_size not between 1 and 101
    or (before_time is null) <> (before_key is null) then
    raise exception 'Invalid check-in history request.' using errcode = '22023';
  end if;

  return query
    with entries as (
      select 'legacy:' || c.id as key, c.created_at as event_at, c.author_name as author,
        c.status as state, c.prompt as prompt, c.note as note, c.weekly_opens_at as starts,
        c.weekly_closes_at as ends, c.weekly_time_zone as zone
      from public.check_ins c where c.group_id = target_group_id
        and (entry_filter <> 'mine' or c.user_id = viewer)
        and (entry_filter <> 'needs_support' or c.status = 'needs_support')
      union all
      select 'answer:' || p.id, p.created_at, p.author_name, 'answered', p.prompt, p.body,
        cr.opens_at, cr.closes_at, g.time_zone
      from public.community_posts p
      join public.groups g on g.id = p.group_id
      left join public.check_in_credits cr on cr.group_id = p.group_id and cr.user_id = p.author_id
        and cr.period_date = p.period_date
      where p.group_id = target_group_id and p.kind = 'check_in_answer'
        and entry_filter <> 'needs_support' and (entry_filter <> 'mine' or p.author_id = viewer)
      union all
      select 'credit:' || cr.period_date, cr.credited_at, 'You', 'checked_in', '', '',
        cr.opens_at, cr.closes_at, g.time_zone
      from public.check_in_credits cr join public.groups g on g.id = cr.group_id
      where cr.group_id = target_group_id and cr.user_id = viewer and entry_filter <> 'needs_support'
        and not exists (
          select 1 from public.community_posts p where p.group_id = cr.group_id and p.author_id = viewer
            and p.kind = 'check_in_answer' and p.period_date = cr.period_date
        )
    )
    select e.key, e.event_at, e.author, e.state, e.prompt, e.note, e.starts, e.ends, e.zone
    from entries e
    where before_time is null or (e.event_at, e.key) < (before_time, before_key)
    order by e.event_at desc, e.key desc limit page_size;
end;
$$;

revoke all on function public.get_group_check_in_entries(uuid,text,timestamptz,text,integer) from public, anon, authenticated;
grant execute on function public.get_group_check_in_entries(uuid,text,timestamptz,text,integer) to authenticated;

commit;
