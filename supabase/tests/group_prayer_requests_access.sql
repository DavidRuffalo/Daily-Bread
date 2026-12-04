begin;

insert into auth.users (id) values
  ('dd000017-0000-4000-8000-000000000001'),
  ('dd000017-0000-4000-8000-000000000002'),
  ('dd000017-0000-4000-8000-000000000003');

set local role anon;
do $$
begin
  assert not has_function_privilege(current_user, 'public.get_group_prayer_requests(uuid,timestamptz,uuid)', 'execute');
  assert not has_function_privilege(current_user, 'public.post_group_prayer_request(uuid,uuid,text)', 'execute');
  assert not has_function_privilege(current_user, 'public.set_group_prayer_response(uuid,boolean)', 'execute');
  assert not has_function_privilege(current_user, 'public.post_group_prayer_update(uuid,uuid,text)', 'execute');
  assert not has_function_privilege(current_user, 'public.set_group_prayer_answered(uuid,boolean)', 'execute');
  assert not has_function_privilege(current_user, 'public.withdraw_group_prayer_request(uuid)', 'execute');
end;
$$;
reset role;

set local role authenticated;
do $$
declare
  owner_id constant uuid := 'dd000017-0000-4000-8000-000000000001';
  member_account constant uuid := 'dd000017-0000-4000-8000-000000000002';
  outsider_id constant uuid := 'dd000017-0000-4000-8000-000000000003';
  prayer_group constant uuid := 'dd000017-0000-4000-8000-000000000010';
  other_group constant uuid := 'dd000017-0000-4000-8000-000000000011';
  prayer_id constant uuid := 'dd000017-0000-4000-8000-000000000020';
  update_id constant uuid := 'dd000017-0000-4000-8000-000000000021';
  posted jsonb;
  posted_update jsonb;
  answered jsonb;
  invitation text;
  membership_date timestamptz;
  oldest record;
begin
  assert not has_table_privilege(current_user, 'public.group_prayer_requests', 'select');
  assert not has_table_privilege(current_user, 'public.group_prayer_requests', 'insert');
  assert not has_table_privilege(current_user, 'public.group_prayer_responses', 'select');
  assert not has_table_privilege(current_user, 'public.group_prayer_responses', 'insert');
  assert not has_table_privilege(current_user, 'public.group_prayer_updates', 'select');
  assert not has_table_privilege(current_user, 'public.group_prayer_updates', 'insert');

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform public.create_group('Prayer group', prayer_group);
  select token into strict invitation from public.create_group_invite(prayer_group);

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  perform public.create_group('Different group', other_group);
  perform public.post_group_prayer_request(other_group, gen_random_uuid(), 'A separate request');

  perform set_config('request.jwt.claim.sub', member_account::text, true);
  perform public.join_group_by_invite(invitation);
  begin
    perform public.post_group_prayer_request(prayer_group, gen_random_uuid(), E' \t\n ');
    assert false, 'blank requests must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.post_group_prayer_request(prayer_group, gen_random_uuid(), repeat('x', 2001));
    assert false, 'oversized requests must be rejected';
  exception when invalid_parameter_value then null;
  end;
  posted := public.post_group_prayer_request(prayer_group, prayer_id, '  Pray for my interview.  ');
  assert posted->>'body' = 'Pray for my interview.';
  assert posted->>'author_name' = 'Group member';
  assert posted @> '{"prayer_count":0,"prayed":false}';
  assert posted @> '{"mine":true,"answered_at":null,"updates":[]}';
  assert posted = public.post_group_prayer_request(prayer_group, prayer_id, 'Pray for my interview.');
  assert (select count(*) from public.get_group_prayer_requests(prayer_group)) = 1;
  begin
    perform public.post_group_prayer_request(prayer_group, prayer_id, 'An edited request');
    assert false, 'an existing id cannot change the request';
  exception when sqlstate 'PT409' then null;
  end;
  assert public.set_group_prayer_response(prayer_id, true) = '{"prayer_count":1,"prayed":true}';
  assert public.set_group_prayer_response(prayer_id, true) = '{"prayer_count":1,"prayed":true}',
    'repeating a prayer response cannot count twice';
  posted_update := public.post_group_prayer_update(prayer_id, update_id, '  The interview went well. ');
  assert posted_update->>'body' = 'The interview went well.';
  assert posted_update = public.post_group_prayer_update(prayer_id, update_id, 'The interview went well.'),
    'the same update is returned when a response needs to be retried';
  begin
    perform public.post_group_prayer_update(prayer_id, update_id, 'An edited update');
    assert false, 'a reused ID cannot replace an update';
  exception when sqlstate 'PT409' then null;
  end;
  answered := public.set_group_prayer_answered(prayer_id, true);
  assert answered->>'answered_at' is not null;
  assert answered = public.set_group_prayer_answered(prayer_id, true), 'retry preserves the original answered date';
  assert public.set_group_prayer_answered(prayer_id, false) = '{"answered_at":null}';
  perform public.set_group_prayer_answered(prayer_id, true);

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  begin
    perform public.get_group_prayer_requests(prayer_group);
    assert false, 'members of another group cannot read this board';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_group_prayer_request(prayer_group, prayer_id, 'Pray for my interview.');
    assert false, 'a non-member cannot post or replay a known request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_group_prayer_response(prayer_id, true);
    assert false, 'an outsider cannot respond to a known prayer request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_group_prayer_request(prayer_id);
    assert false, 'an outsider cannot withdraw a known prayer request';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert (select count(*) from public.get_group_prayer_requests(prayer_group)) = 1;
  assert exists (
    select 1 from public.get_group_prayer_requests(prayer_group) r
    where r.id = prayer_id and r.prayer_count = 1 and not r.prayed and not r.mine
      and r.answered_at is not null and r.updates = jsonb_build_array(posted_update)
  ), 'another member sees the update, status, count and their own response state';
  begin
    perform public.post_group_prayer_update(prayer_id, gen_random_uuid(), 'An owner update');
    assert false, 'a group owner cannot add updates to another member request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_group_prayer_answered(prayer_id, false);
    assert false, 'a group owner cannot change another member request status';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.withdraw_group_prayer_request(prayer_id);
    assert false, 'a group owner cannot withdraw a member request';
  exception when insufficient_privilege then null;
  end;
  assert public.set_group_prayer_response(prayer_id, true) = '{"prayer_count":2,"prayed":true}';
  assert public.set_group_prayer_response(prayer_id, false) = '{"prayer_count":1,"prayed":false}';
  assert public.set_group_prayer_response(prayer_id, false) = '{"prayer_count":1,"prayed":false}',
    'undo only clears the caller response, even when retried';
  for i in 1..21 loop
    perform public.post_group_prayer_request(prayer_group, gen_random_uuid(), 'Follow-up ' || i);
  end loop;
  assert (select count(*) from public.get_group_prayer_requests(prayer_group)) = 21;
  select r.created_at, r.id into strict oldest from public.get_group_prayer_requests(prayer_group) r
    order by r.created_at, r.id limit 1;
  assert (select count(*) from public.get_group_prayer_requests(prayer_group, oldest.created_at, oldest.id)) = 1;

  perform set_config('request.jwt.claim.sub', member_account::text, true);
  assert public.withdraw_group_prayer_request(prayer_id);
  assert public.withdraw_group_prayer_request(prayer_id), 'retrying withdrawal is safe';
  begin
    perform public.post_group_prayer_request(prayer_group, prayer_id, 'Pray for my interview.');
    assert false, 'retrying the original submission must not restore a withdrawn request';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.post_group_prayer_update(prayer_id, update_id, 'The interview went well.');
    assert false, 'withdrawn requests cannot be updated';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.set_group_prayer_answered(prayer_id, false);
    assert false, 'withdrawn requests cannot be reopened';
  exception when sqlstate 'PT409' then null;
  end;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert not exists (select 1 from public.get_group_prayer_requests(prayer_group) r where r.id = prayer_id);
  select r.created_at, r.id into strict oldest from public.get_group_prayer_requests(prayer_group) r
    order by r.created_at, r.id limit 1;
  assert not exists (select 1 from public.get_group_prayer_requests(prayer_group, oldest.created_at, oldest.id));
  begin
    perform public.set_group_prayer_response(prayer_id, true);
    assert false, 'a stale card cannot accept a new response after withdrawal';
  exception when sqlstate 'PT409' then null;
  end;

  select r.joined_at into strict membership_date from public.list_group_members_for_owner(prayer_group) r
    where r.member_id = member_account;
  assert public.remove_group_member(prayer_group, member_account, membership_date);
  perform set_config('request.jwt.claim.sub', member_account::text, true);
  begin
    perform public.post_group_prayer_update(prayer_id, update_id, 'The interview went well.');
    assert false, 'a removed author cannot replay an update';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_group_prayer_answered(prayer_id, false);
    assert false, 'a removed author cannot reopen the request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_group_prayer_requests(prayer_group);
    assert false, 'a removed member cannot read the board';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_group_prayer_response(prayer_id, false);
    assert false, 'a removed member cannot change a prior response';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_group_prayer_request(prayer_group, prayer_id, 'Pray for my interview.');
    assert false, 'a removed member cannot replay their previous request';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

do $$
declare
  prayer_id constant uuid := 'dd000017-0000-4000-8000-000000000020';
begin
  assert exists (
    select 1 from public.group_prayer_requests p
    where p.id = prayer_id and p.withdrawn_at is not null and p.body is null and p.author_name is null and p.answered_at is null
  ), 'only retry metadata remains for a withdrawn request';
  assert not exists (select 1 from public.group_prayer_updates u where u.request_id = prayer_id);
  assert not exists (select 1 from public.group_prayer_responses r where r.request_id = prayer_id);
end;
$$;

rollback;
