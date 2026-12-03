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

grant usage on schema test to anon, authenticated;
grant execute on all functions in schema test to anon, authenticated;
