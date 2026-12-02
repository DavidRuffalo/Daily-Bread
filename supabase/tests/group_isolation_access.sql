begin;

insert into auth.users (id, email) values
  ('dd000009-0000-4000-8000-000000000001', 'mixed-role-owner@example.invalid'),
  ('dd000009-0000-4000-8000-000000000002', 'other-groups-owner@example.invalid');

set local role authenticated;
-- Use the JSON claims form of the authenticated identity.
select set_config('request.jwt.claim.sub', '', true);
do $$
declare
  mixed_user constant uuid := 'dd000009-0000-4000-8000-000000000001';
  other_owner constant uuid := 'dd000009-0000-4000-8000-000000000002';
  owned_group constant uuid := 'dd000009-0000-4000-8000-000000000010';
  joined_group constant uuid := 'dd000009-0000-4000-8000-000000000011';
  private_group constant uuid := 'dd000009-0000-4000-8000-000000000012';
  owned_post constant uuid := 'dd000009-0000-4000-8000-000000000020';
  joined_owner_post constant uuid := 'dd000009-0000-4000-8000-000000000021';
  private_post constant uuid := 'dd000009-0000-4000-8000-000000000022';
  joined_member_post constant uuid := 'dd000009-0000-4000-8000-000000000023';
  original_owned_question constant text := 'What did you read today?';
  updated_owned_question constant text := 'What will you read next?';
  joined_question constant text := 'What helped you stay consistent?';
  private_question constant text := 'How can we support each other?';
  invitation text;
  posted public.check_ins;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', mixed_user)::text, true);
  perform public.create_group('Owned group', owned_group);
  perform public.set_check_in_prompt(owned_group, original_owned_question);
  perform public.submit_check_in(owned_group, owned_post, 'on_track', 'Read today', original_owned_question);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_owner)::text, true);
  perform public.create_group('Joined group', joined_group);
  perform public.create_group('Private group', private_group);
  perform public.set_check_in_prompt(joined_group, joined_question);
  perform public.set_check_in_prompt(private_group, private_question);
  perform public.submit_check_in(joined_group, joined_owner_post, 'on_track', 'Made time today', joined_question);
  perform public.submit_check_in(private_group, private_post, 'needs_support', 'Private group answer', private_question);
  select token into strict invitation from public.create_group_invite(joined_group);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', mixed_user)::text, true);
  assert (select array_agg(id order by id) from public.groups) = array[owned_group],
    'an owner can see only their own group before joining';
  perform public.join_group_by_invite(invitation);

  assert (select array_agg(id order by id) from public.groups) = array[owned_group, joined_group],
    'joining one group exposes exactly that group alongside the owned group';
  assert (select array_agg(role order by group_id) from public.group_members) = array['owner', 'member'],
    'roles apply per group and members see only their own memberships';
  assert (select array_agg(id order by id) from public.check_ins) = array[owned_post, joined_owner_post],
    'the caller sees history only in the two groups they belong to';

  perform public.set_check_in_prompt(owned_group, updated_owned_question);
  assert (select array_agg(check_in_prompt order by id) from public.groups)
    = array[updated_owned_question, joined_question], 'editing the owned group leaves the joined group question intact';
  assert (select prompt from public.check_ins where id = owned_post) = original_owned_question,
    'existing history keeps its question';

  posted := public.submit_check_in(
    joined_group, joined_member_post, 'needs_support', 'Joined group answer', joined_question
  );
  assert posted.group_id = joined_group and posted.user_id = mixed_user and posted.prompt = joined_question,
    'the mixed-role member can post using the joined group question';

  begin
    perform public.set_check_in_prompt(joined_group, 'Denied');
    raise exception 'ownership of one group grants no prompt editing in another group';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_group_invite(joined_group);
    raise exception 'ownership of one group grants no invite creation in another group';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.revoke_group_invite(joined_group);
    raise exception 'ownership of one group grants no invite revocation in another group';
  exception when insufficient_privilege then null;
  end;
  assert (select already_member from public.preview_group_invite(invitation)),
    'denied invite changes leave the joined group invitation valid';

  begin
    perform public.submit_check_in(joined_group, owned_post, 'on_track', 'Read today');
    raise exception 'membership in both groups does not allow reuse of a request ID across groups';
  exception when unique_violation then null;
  end;
  begin
    perform public.submit_check_in(private_group, joined_member_post, 'needs_support', 'Joined group answer');
    raise exception 'membership in another group with the same owner grants no posting access';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.check_ins set group_id = joined_group where id = owned_post;
    raise exception 'directly moving a check-in between two accessible groups must fail';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.group_members set role = 'owner' where group_id = joined_group;
    raise exception 'a member cannot directly change their role in the joined group';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
delete from public.group_members
where group_id = 'dd000009-0000-4000-8000-000000000011'
  and user_id = 'dd000009-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dd000009-0000-4000-8000-000000000001"}', true);
do $$
begin
  assert (select array_agg(id) from public.groups)
    = array['dd000009-0000-4000-8000-000000000010'::uuid],
    'losing membership in one group preserves access to the owned group';
  assert (select array_agg(id) from public.check_ins)
    = array['dd000009-0000-4000-8000-000000000020'::uuid],
    'losing membership hides all joined group history, including the former member answer';
  begin
    perform public.submit_check_in(
      'dd000009-0000-4000-8000-000000000011', 'dd000009-0000-4000-8000-000000000023',
      'needs_support', 'Joined group answer', 'What helped you stay consistent?'
    );
    raise exception 'continued access to the owned group grants no replay access to the former group';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"dd000009-0000-4000-8000-000000000002"}', true);
do $$
begin
  assert exists (
    select 1 from public.check_ins
    where id = 'dd000009-0000-4000-8000-000000000023'
      and group_id = 'dd000009-0000-4000-8000-000000000011'
      and prompt = 'What helped you stay consistent?'
  ), 'membership removal preserves the old answer for the group owner';
end;
$$;

reset role;
rollback;
