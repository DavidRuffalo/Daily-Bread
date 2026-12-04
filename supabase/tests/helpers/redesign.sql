-- Helpers for the redesign suites, loaded once into a disposable database.
-- Suites roll back their own rows; these functions stay.
create schema test;

create function test.id(n integer) returns uuid
language sql immutable
as $$ select ('ee000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

create function test.sign_in(user_id uuid) returns void
language sql
as $$ select set_config('request.jwt.claim.sub', coalesce(user_id::text, ''), true) $$;

create function test.users(variadic numbers integer[]) returns void
language sql
as $$
  insert into auth.users (id, email)
  select test.id(n), 'user' || n || '@example.invalid' from unnest(numbers) n
$$;

-- A configured group owned by user `owner`, activated at a chosen instant.
create function test.group_at(
  group_number integer, owner integer, activated timestamptz, config jsonb default '{}'
) returns uuid
language plpgsql
as $$
begin
  perform test.sign_in(test.id(owner));
  perform private.create_group_with_config_at(
    test.id(group_number), jsonb_build_object('name', 'Fixture group') || config, activated);
  return test.id(group_number);
end;
$$;

create function test.join_at(group_id uuid, member integer, joined timestamptz) returns void
language sql
as $$
  insert into public.group_members (group_id, user_id, role, joined_at)
  values ($1, test.id(member), 'member', joined)
$$;

create function test.leave_at(group_id uuid, member integer, departed timestamptz) returns void
language plpgsql
as $$
declare
  span bigint;
begin
  select s.id into strict span from public.group_membership_spans s
  where s.group_id = leave_at.group_id and s.user_id = test.id(member) and s.left_at is null;
  delete from public.group_members m
  where m.group_id = leave_at.group_id and m.user_id = test.id(member);
  update public.group_membership_spans s set left_at = departed where s.id = span;
end;
$$;

-- Runs a statement that must fail with this SQLSTATE and, optionally, detail.
create function test.fails(statement text, expected_code text, expected_detail text default null)
returns void
language plpgsql
as $$
declare
  actual_code text;
  actual_detail text;
  message text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_code = returned_sqlstate,
      actual_detail = pg_exception_detail, message = message_text;
    if actual_code <> expected_code
        or (expected_detail is not null and actual_detail is distinct from expected_detail) then
      raise exception 'Expected % %, got % % (%): %', expected_code, expected_detail,
        actual_code, actual_detail, message, statement;
    end if;
    return;
  end;
  raise exception 'Expected % % but the statement succeeded: %', expected_code, expected_detail, statement;
end;
$$;

-- Goal fixtures. `actor` signs in; `at_time` is the authoritative clock.
create function test.goal_at(
  goal integer, grp integer, actor integer, at_time timestamptz, definition jsonb
) returns jsonb
language plpgsql
as $$
begin
  perform test.sign_in(test.id(actor));
  return private.save_goal_at(test.id(goal), test.id(grp), null, definition, at_time);
end;
$$;

-- Records progress for the date shown at `at_time`, answering the current prompt.
create function test.record_at(
  goal integer, actor integer, at_time timestamptz, kind text, amount numeric default null,
  response text default null
) returns jsonb
language plpgsql
as $$
declare
  zone text;
  prompt text;
begin
  select g.time_zone, private.goal_prompt(x) into strict zone, prompt
  from public.goals x join public.groups g on g.id = x.group_id where x.id = test.id(goal);
  perform test.sign_in(test.id(actor));
  return private.record_goal_activity_at(
    test.id(goal), gen_random_uuid(), private.local_date_of(at_time, zone), kind, amount,
    response, case when response is not null then prompt end, at_time);
end;
$$;

-- One goal of the page as `viewer` sees it at `at_time`.
create function test.goal_view(goal integer, viewer integer, at_time timestamptz) returns jsonb
language plpgsql
as $$
declare
  page jsonb;
begin
  perform test.sign_in(test.id(viewer));
  page := private.get_group_page_at(
    (select x.group_id from public.goals x where x.id = test.id(goal)), at_time);
  return (select g from jsonb_array_elements((page -> 'goals') || (page -> 'personal_goals')) g
    where g ->> 'id' = test.id(goal)::text);
end;
$$;

create function test.outcomes(goal integer, member integer, at_time timestamptz) returns text[]
language sql
as $$
  select array_agg(o.outcome order by o.period_date)
  from public.goals x
  join public.groups g on g.id = x.group_id
  cross join lateral private.personal_goal_outcomes(x, test.id(member), g.time_zone, at_time) o
  where x.id = test.id(goal)
$$;

create function test.group_outcomes(goal integer, at_time timestamptz) returns text[]
language sql
as $$
  select array_agg(o.outcome order by o.period_date)
  from public.goals x
  join public.groups g on g.id = x.group_id
  cross join lateral private.group_goal_outcomes(x, g.time_zone, at_time) o
  where x.id = test.id(goal)
$$;

grant usage on schema test to anon, authenticated;
grant execute on all functions in schema test to anon, authenticated;
