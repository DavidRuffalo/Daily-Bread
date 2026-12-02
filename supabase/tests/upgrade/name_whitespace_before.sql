insert into auth.users (id, email) values
  ('dd000009-0000-4000-8000-000000000001', 'blank-name@example.invalid'),
  ('dd000009-0000-4000-8000-000000000002', 'padded-name@example.invalid');

update public.profiles set display_name = E'\t\n'
where id = 'dd000009-0000-4000-8000-000000000001';
update public.profiles set display_name = U&'\00A0Ada\202F'
where id = 'dd000009-0000-4000-8000-000000000002';

set role authenticated;
select set_config('request.jwt.claim.sub', 'dd000009-0000-4000-8000-000000000001', false);
select public.create_group(E'\t\n', 'dd000009-0000-4000-8000-000000000010');
select public.create_group(U&'\FEFFMorning Readers\2028', 'dd000009-0000-4000-8000-000000000011');
select public.create_group('Evening Readers', 'dd000009-0000-4000-8000-000000000012');

select public.submit_check_in(
  'dd000009-0000-4000-8000-000000000010',
  'dd000009-0000-4000-8000-000000000020',
  'on_track',
  'A note from before the migration'
);
reset role;
select set_config('request.jwt.claim.sub', '', false);

create temp table groups_before as select * from public.groups;
create temp table profiles_before as select * from public.profiles;
create temp table memberships_before as select * from public.group_members;
create temp table check_ins_before as select * from public.check_ins;
