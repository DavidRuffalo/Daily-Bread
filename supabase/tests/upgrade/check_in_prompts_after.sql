begin;

do $$
declare
  original constant text := 'Share how you are doing with your goals.';
begin
  assert (select count(*) = 2 from public.groups), 'two legacy groups survive the migration';
  assert (select count(*) = 2 from public.check_ins), 'two legacy check-ins survive the migration';

  assert (select bool_and(check_in_prompt is not distinct from original) from public.groups),
    'legacy groups receive the original group question';
  assert (select bool_and(prompt is not distinct from original) from public.check_ins),
    'legacy check-ins receive the original question they answered';

  assert (
    (select jsonb_agg((to_jsonb(g) - 'check_in_prompt') order by g.id) from public.groups g)
      = (select groups from pg_temp.check_in_upgrade_before)
  ), 'legacy group fields are preserved';
  assert (
    (select jsonb_agg((to_jsonb(c) - 'prompt') order by c.id) from public.check_ins c)
      = (select check_ins from pg_temp.check_in_upgrade_before)
  ), 'legacy check-in fields are preserved';
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dd000008-0000-4000-8000-000000000001', true);

do $$
declare
  study_group constant uuid := 'dd000008-0000-4000-8000-000000000010';
  original_id constant uuid := 'dd000008-0000-4000-8000-000000000020';
  new_id constant uuid := 'dd000008-0000-4000-8000-000000000022';
  original constant text := 'Share how you are doing with your goals.';
  updated constant text := 'What did you read today?';
  posted public.check_ins;
  replayed public.check_ins;
begin
  perform public.set_check_in_prompt(study_group, updated);

  replayed := public.submit_check_in(study_group, original_id, 'on_track', 'Read John');
  assert replayed.id = original_id and replayed.prompt = original,
    'four-argument retry of a pre-upgrade check-in keeps its original question';

  posted := public.submit_check_in(study_group, new_id, 'on_track', 'Read Mark');
  assert posted.id = new_id and posted.prompt = updated,
    'four-argument submission uses the current question';
  replayed := public.submit_check_in(study_group, new_id, 'on_track', 'Read Mark');
  assert replayed = posted, 'four-argument retry returns the committed check-in';

  assert (select count(*) = 3 from public.check_ins), 'legacy retries create no duplicate check-ins';
end;
$$;

reset role;
rollback;
