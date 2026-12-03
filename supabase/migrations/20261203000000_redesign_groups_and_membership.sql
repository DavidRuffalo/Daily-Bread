begin;

-- Redesign M1: group identity, group time zone, and membership history.
-- Design: docs/redesign/technical-designs/TD-01 sections 4.1 and 4.2.

alter table public.groups
  add column description text not null default ''
    constraint groups_description_valid check (
      description = private.trim_name(description) and char_length(description) <= 500
    ),
  add column icon_key text not null default 'sprout'
    constraint groups_icon_key_valid check (icon_key ~ '^[a-z0-9-]{1,40}$'),
  add column banner_key text not null default 'default'
    constraint groups_banner_key_valid check (banner_key ~ '^[a-z0-9-]{1,40}$'),
  add column banner_focus_y smallint not null default 50
    constraint groups_banner_focus_valid check (banner_focus_y between 0 and 100),
  -- Captured at creation and never edited. RPCs validate the name.
  add column time_zone text not null default 'America/Chicago',
  add column check_in_widgets text[] not null default array['participation_current']
    constraint groups_check_in_widgets_valid check (
      check_in_widgets <@ array[
        'participation_current', 'checkin_streak_personal', 'checkin_streak_group',
        'checkin_total_personal', 'checkin_total_group'
      ]::text[]
    ),
  add column personal_goals_allowed boolean not null default false,
  add column config_revision integer not null default 1
    constraint groups_config_revision_valid check (config_revision > 0),
  -- Set only by configured creation, so its retries can be recognized.
  add column creation_digest text;

-- Keep zones that owners already configured. Everything else uses the default.
update public.groups g
set time_zone = s.time_zone
from public.group_weekly_check_in_schedules s
where s.group_id = g.id;

-- One row per stretch of membership. leave_group deletes the membership row,
-- so history needs its own table.
create table public.group_membership_spans (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null,
  left_at timestamptz,
  check (left_at is null or left_at >= joined_at)
);

create unique index group_membership_spans_open_idx
  on public.group_membership_spans (group_id, user_id) where left_at is null;
create index group_membership_spans_group_idx
  on public.group_membership_spans (group_id, joined_at);
create index group_membership_spans_user_idx
  on public.group_membership_spans (user_id);

alter table public.group_membership_spans enable row level security;
revoke all on public.group_membership_spans from public, anon, authenticated;
revoke all on sequence public.group_membership_spans_id_seq from public, anon, authenticated;

create function private.open_membership_span()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.group_membership_spans (group_id, user_id, joined_at)
  values (new.group_id, new.user_id, new.joined_at);
  return null;
end;
$$;

-- clock_timestamp() is read after the membership row lock was granted, so a
-- departure that waited across a period boundary cannot rewrite the old period.
create function private.close_membership_span()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.group_membership_spans
  set left_at = greatest(clock_timestamp(), joined_at)
  where group_id = old.group_id and user_id = old.user_id and left_at is null;
  return null;
end;
$$;

revoke all on function private.open_membership_span() from public, anon, authenticated;
revoke all on function private.close_membership_span() from public, anon, authenticated;

create trigger open_membership_span after insert on public.group_members
  for each row execute function private.open_membership_span();
create trigger close_membership_span after delete on public.group_members
  for each row execute function private.close_membership_span();

-- Creating the triggers above blocks concurrent membership writes until commit.
-- Departures before this migration cannot be recovered and are not invented.
insert into public.group_membership_spans (group_id, user_id, joined_at)
select group_id, user_id, joined_at from public.group_members;

commit;
