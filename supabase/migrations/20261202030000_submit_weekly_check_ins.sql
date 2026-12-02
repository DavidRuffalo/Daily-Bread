begin;

alter table public.check_ins
  add column weekly_opens_at timestamptz,
  add column weekly_closes_at timestamptz,
  add column weekly_time_zone text,
  add constraint check_ins_weekly_period_valid check (
    (weekly_opens_at is null and weekly_closes_at is null and weekly_time_zone is null)
    or (weekly_opens_at is not null and weekly_closes_at is not null and weekly_time_zone is not null
      and weekly_opens_at < weekly_closes_at)
  );

create unique index check_ins_one_per_week
  on public.check_ins (group_id, user_id, weekly_opens_at)
  where weekly_opens_at is not null;

-- Keep the existing ad hoc RPC signature and reserve its retries for ad hoc posts.
create or replace function public.submit_check_in(
  target_group_id uuid, check_in_id uuid, check_in_status text, check_in_note text,
  expected_prompt text default null
)
returns public.check_ins
language plpgsql security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  normalized_note text := btrim(check_in_note);
  display_name text;
  current_prompt text;
  result public.check_ins;
begin
  if caller_id is null then
    raise exception 'Sign in to post a check-in.' using errcode = '42501';
  end if;
  perform 1 from public.group_members
    where group_id = target_group_id and user_id = caller_id for key share;
  if not found then
    raise exception 'You must belong to this group to post a check-in.' using errcode = '42501';
  end if;
  if check_in_id is null or check_in_status is null
      or check_in_status not in ('on_track', 'needs_support')
      or normalized_note is null or char_length(normalized_note) not between 1 and 1000
      or normalized_note !~ '[^[:space:]]' then
    raise exception 'Choose a status and write an update between 1 and 1,000 characters.' using errcode = '22023';
  end if;

  -- Return committed retries even if the owner has since changed the question.
  select * into result from public.check_ins where id = check_in_id;
  if found then
    if result.weekly_opens_at is null and result.group_id = target_group_id and result.user_id = caller_id
        and result.status = check_in_status and result.note = normalized_note
        and (expected_prompt is null or result.prompt = expected_prompt) then
      return result;
    end if;
    raise exception 'Unable to post this check-in.' using errcode = '23505';
  end if;

  select check_in_prompt into current_prompt from public.groups
    where id = target_group_id for share;
  if expected_prompt is not null and expected_prompt <> current_prompt then
    raise exception 'The check-in question has changed. Refresh and review it before posting.' using errcode = 'P0002';
  end if;
  select coalesce(profiles.display_name, 'Group member') into display_name
    from public.profiles where id = caller_id;
  display_name := coalesce(display_name, 'Group member');

  insert into public.check_ins (id, group_id, user_id, author_name, status, note, prompt)
    values (check_in_id, target_group_id, caller_id, display_name, check_in_status, normalized_note, current_prompt)
    on conflict (id) do nothing returning * into result;
  if not found then
    select * into result from public.check_ins
      where id = check_in_id and weekly_opens_at is null and group_id = target_group_id and user_id = caller_id
        and status = check_in_status and note = normalized_note
        and (expected_prompt is null or prompt = expected_prompt);
    if not found then
      raise exception 'Unable to post this check-in.' using errcode = '23505';
    end if;
  end if;
  return result;
end;
$$;

create function public.submit_weekly_check_in(
  target_group_id uuid,
  check_in_id uuid,
  expected_opens_at timestamptz,
  expected_prompt text,
  check_in_status text,
  check_in_note text
)
returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC'
as $$
declare
  caller_id uuid := auth.uid();
  normalized_note text := btrim(check_in_note);
  display_name text;
  current_prompt text;
  schedule public.group_weekly_check_in_schedules;
  period record;
  submitted_at timestamptz;
  answer public.check_ins;
begin
  perform 1 from public.group_members
  where group_id = target_group_id and user_id = caller_id for share;
  if not found then
    raise exception 'You must belong to this group to post a weekly check-in.' using errcode = '42501';
  end if;

  if check_in_id is null or expected_opens_at is null or expected_prompt is null
      or check_in_status is null or check_in_status not in ('on_track', 'needs_support')
      or normalized_note is null or char_length(normalized_note) not between 1 and 1000
      or normalized_note !~ '[^[:space:]]' then
    raise exception 'Include the displayed week and question, choose a status, and write an update.'
      using errcode = '22023';
  end if;

  -- A committed retry still works after its window closes or its question changes.
  select * into answer from public.check_ins where id = check_in_id;
  if not found then
    -- Schedule writes and prompt edits use this same group's row.
    select check_in_prompt into strict current_prompt from public.groups
    where id = target_group_id for share;
    select * into schedule from public.group_weekly_check_in_schedules
    where group_id = target_group_id;

    -- A matching answer could have committed while we were acquiring the group lock.
    select * into answer from public.check_ins where id = check_in_id;
    if not found then
      submitted_at := clock_timestamp();
      select * into period from private.current_weekly_check_in_period(schedule, submitted_at);
      if not found or period.opens_at <> expected_opens_at then
        raise exception 'The weekly check-in is closed. Refresh and review the current period.'
          using errcode = 'PT409', detail = 'weekly_period_closed';
      end if;
      if current_prompt <> expected_prompt then
        raise exception 'The weekly question has changed. Refresh and review it before posting.'
          using errcode = 'PT409', detail = 'weekly_prompt_changed';
      end if;

      select p.display_name into display_name from public.profiles p where p.id = caller_id;
      insert into public.check_ins (
        id, group_id, user_id, author_name, status, note, prompt, created_at,
        weekly_opens_at, weekly_closes_at, weekly_time_zone
      ) values (
        check_in_id, target_group_id, caller_id, coalesce(display_name, 'Group member'),
        check_in_status, normalized_note, current_prompt, submitted_at,
        period.opens_at, period.closes_at, period.time_zone
      )
      on conflict do nothing
      returning * into answer;

      if not found then
        select * into answer from public.check_ins where id = check_in_id;
        if not found then
          raise exception 'You already posted a check-in for this week.'
            using errcode = 'PT409', detail = 'weekly_already_submitted';
        end if;
      end if;
    end if;
  end if;

  if answer.group_id <> target_group_id or answer.user_id <> caller_id
      or answer.weekly_opens_at is distinct from expected_opens_at or answer.prompt <> expected_prompt
      or answer.status <> check_in_status or answer.note <> normalized_note then
    raise exception 'This weekly check-in request was already used.'
      using errcode = 'PT409', detail = 'weekly_request_conflict';
  end if;

  return (to_jsonb(answer) - array['weekly_opens_at', 'weekly_closes_at', 'weekly_time_zone'])
    || jsonb_build_object('weekly_period', jsonb_build_object(
      'opens_at', answer.weekly_opens_at, 'closes_at', answer.weekly_closes_at, 'time_zone', answer.weekly_time_zone
    ));
end;
$$;

revoke all on function public.submit_weekly_check_in(uuid, uuid, timestamptz, text, text, text)
from public, anon, authenticated;
grant execute on function public.submit_weekly_check_in(uuid, uuid, timestamptz, text, text, text)
to authenticated;

commit;
