-- Legacy data on the pre-redesign schema, one group per row of the TD-01 8.1 map.
-- 10: weekly open, custom question        20: weekly scheduled, default question
-- 30: weekly paused                       40: weekly scheduling cancelled
-- 50: no weekly row, custom question      60: weekly with a pause still ahead
insert into auth.users (id, email) values
  ('dd000030-0000-4000-8000-000000000001', 'redesign-owner@example.invalid'),
  ('dd000030-0000-4000-8000-000000000002', 'redesign-member@example.invalid'),
  ('dd000030-0000-4000-8000-000000000003', 'redesign-departed@example.invalid');

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000030-0000-4000-8000-000000000001', false);
select public.create_group('Weekly open', 'dd000030-0000-4000-8000-000000000010');
select public.create_group('Weekly scheduled', 'dd000030-0000-4000-8000-000000000020');
select public.create_group('Weekly paused', 'dd000030-0000-4000-8000-000000000030');
select public.create_group('Weekly cancelled', 'dd000030-0000-4000-8000-000000000040');
select public.create_group('Ad hoc only', 'dd000030-0000-4000-8000-000000000050');
select public.create_group('Pause ahead', 'dd000030-0000-4000-8000-000000000060');
select public.set_check_in_prompt('dd000030-0000-4000-8000-000000000010', 'What did you read?');
select public.set_check_in_prompt('dd000030-0000-4000-8000-000000000050', 'What will you try?');
reset role;

insert into public.group_members (group_id, user_id, role, joined_at) values
  ('dd000030-0000-4000-8000-000000000010', 'dd000030-0000-4000-8000-000000000002', 'member', '2026-01-05T12:00:00Z'),
  ('dd000030-0000-4000-8000-000000000010', 'dd000030-0000-4000-8000-000000000003', 'member', '2026-01-05T12:00:00Z');

insert into public.group_weekly_check_in_schedules (group_id, time_zone, revision, starts_at, pauses_at) values
  ('dd000030-0000-4000-8000-000000000010', 'America/Denver', 1, '2026-01-05T07:00:00Z', null),
  ('dd000030-0000-4000-8000-000000000020', 'UTC', 1, '2999-01-07T00:00:00Z', null),
  ('dd000030-0000-4000-8000-000000000030', 'Europe/London', 2, '2026-01-05T00:00:00Z', '2026-02-02T00:00:00Z'),
  ('dd000030-0000-4000-8000-000000000040', 'Asia/Tokyo', 2, null, null),
  ('dd000030-0000-4000-8000-000000000060', 'Asia/Kolkata', 2, '2026-01-04T18:30:00Z', '2999-01-06T18:30:00Z');

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000030-0000-4000-8000-000000000003', false);
select public.submit_check_in(
  'dd000030-0000-4000-8000-000000000010', 'dd000030-0000-4000-8000-000000000101',
  'needs_support', 'Posted before leaving');
select public.leave_group('dd000030-0000-4000-8000-000000000010', '2026-01-05T12:00:00Z');
select set_config('request.jwt.claim.sub', 'dd000030-0000-4000-8000-000000000002', false);
select public.submit_weekly_check_in(
  'dd000030-0000-4000-8000-000000000010', 'dd000030-0000-4000-8000-000000000102',
  (public.get_weekly_check_in('dd000030-0000-4000-8000-000000000010') -> 'period' ->> 'opens_at')::timestamptz,
  'What did you read?', 'on_track', 'Weekly answer before the redesign');
reset role;
select set_config('request.jwt.claim.sub', '', false);

create temp table groups_before as select * from public.groups;
create temp table memberships_before as select * from public.group_members;
create temp table check_ins_before as select * from public.check_ins;
create temp table schedules_before as select * from public.group_weekly_check_in_schedules;
