-- Data created with the M1 to M5 functions, before goals exist.
insert into auth.users (id, email) values
  ('dd000050-0000-4000-8000-000000000001', 'goals-owner@example.invalid'),
  ('dd000050-0000-4000-8000-000000000002', 'goals-member@example.invalid');

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000050-0000-4000-8000-000000000001', false);
select public.create_group_with_config('dd000050-0000-4000-8000-000000000010',
  '{"name":"Before goals","time_zone":"UTC","check_in":{"widgets":["checkin_total_group"]}}');
reset role;
insert into public.group_members (group_id, user_id, role) values
  ('dd000050-0000-4000-8000-000000000010', 'dd000050-0000-4000-8000-000000000002', 'member');
set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000050-0000-4000-8000-000000000002', false);
select public.create_post('dd000050-0000-4000-8000-000000000010',
  'dd000050-0000-4000-8000-000000000101', 'Posted before goals');
reset role;
select set_config('request.jwt.claim.sub', '', false);

create temp table groups_before as select * from public.groups;
create temp table credits_before as select * from public.check_in_credits;
create temp table posts_before as select * from public.community_posts;
create temp table versions_before as select * from public.group_check_in_versions;
