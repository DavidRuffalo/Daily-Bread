begin;

insert into auth.users (id, email)
values ('dd000008-0000-4000-8000-000000000001', 'upgrade-owner@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd000008-0000-4000-8000-000000000001', true);
update public.profiles
set display_name = 'Legacy owner'
where id = auth.uid();

select public.create_group('Study group', 'dd000008-0000-4000-8000-000000000010');
select public.create_group('Prayer group', 'dd000008-0000-4000-8000-000000000011');
select public.submit_check_in(
  'dd000008-0000-4000-8000-000000000010',
  'dd000008-0000-4000-8000-000000000020',
  'on_track', 'Read John'
);
select public.submit_check_in(
  'dd000008-0000-4000-8000-000000000011',
  'dd000008-0000-4000-8000-000000000021',
  'needs_support', 'Missed a day'
);
reset role;

-- Record the original rows so the upgrade check compares every legacy field.
create temporary table check_in_upgrade_before as
select
  (select jsonb_agg(to_jsonb(g) order by g.id) from public.groups g) as groups,
  (select jsonb_agg(to_jsonb(c) order by c.id) from public.check_ins c) as check_ins;

commit;
