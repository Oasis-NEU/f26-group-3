-- Student-editable matching preferences, plus contact details on active matches.
-- Run after 20261201000000_matching.sql.

-- All of one student's preferences as { availability, genderPref, yearPref, groupSize, details }.
create or replace function public.get_matching_prefs(p_user_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'availability', coalesce((select jsonb_agg(slot order by slot) from user_availability where user_id = p_user_id), '[]'),
    'genderPref', coalesce((select to_jsonb(gender_pref) from user_matching_prefs where user_id = p_user_id), '[]'),
    'yearPref', coalesce((select to_jsonb(year_pref) from user_matching_prefs where user_id = p_user_id), '[]'),
    'groupSize', coalesce((select group_size_pref from user_matching_prefs where user_id = p_user_id), '1on1'),
    'details', coalesce((
      select jsonb_object_agg(category, details) from (
        select category, jsonb_agg(detail order by detail) as details
        from user_interest_details where user_id = p_user_id group by category) d), '{}'));
$$;

-- Replaces everything in one transaction, so a failed save leaves the old preferences intact.
create or replace function public.save_matching_prefs(p_user_id uuid, p_prefs jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into user_matching_prefs (user_id, gender_pref, year_pref, group_size_pref)
  values (
    p_user_id,
    array(select jsonb_array_elements_text(p_prefs->'genderPref')),
    array(select jsonb_array_elements_text(p_prefs->'yearPref')),
    coalesce(p_prefs->>'groupSize', '1on1'))
  on conflict (user_id) do update set
    gender_pref = excluded.gender_pref, year_pref = excluded.year_pref, group_size_pref = excluded.group_size_pref;

  delete from user_availability where user_id = p_user_id;
  insert into user_availability (user_id, slot)
  select p_user_id, jsonb_array_elements_text(p_prefs->'availability');

  delete from user_interest_details where user_id = p_user_id;
  insert into user_interest_details (user_id, category, detail)
  select p_user_id, d.key, v
  from jsonb_each(coalesce(p_prefs->'details', '{}')) d, jsonb_array_elements_text(d.value) v;
end;
$$;

-- Same as before, but once everyone has accepted (status 'active') the other
-- members' username and email are included so they can get in touch.
create or replace function public.get_my_matches(p_user_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'category', m.category, 'status', m.status,
    'sharedInterests', m.shared_interests, 'myResponse', me.response, 'note', me.note,
    'createdAt', m.created_at,
    'members', (
      select coalesce(jsonb_agg(
        jsonb_build_object('firstName', i.first_name, 'year', i.academic_year, 'campus', i.campus)
        || case when m.status = 'active'
             then jsonb_build_object('username', u.username, 'email', u.northeastern_email)
             else '{}'::jsonb end
        order by mm.user_id), '[]')
      from match_members mm
      join user_information i on i.user_id = mm.user_id
      join users u on u.user_id = mm.user_id
      where mm.match_id = m.id and mm.user_id <> p_user_id)
  ) order by m.created_at desc), '[]')
  from matches m
  join match_members me on me.match_id = m.id and me.user_id = p_user_id
  where m.status in ('pending', 'active')
    and not exists (
      select 1 from match_members o join blocks k
        on (k.reporter_id = o.user_id and k.target_id = p_user_id)
        or (k.reporter_id = p_user_id and k.target_id = o.user_id)
      where o.match_id = m.id and o.user_id <> p_user_id);
$$;

revoke all on function public.get_matching_prefs(uuid) from public, anon, authenticated;
revoke all on function public.save_matching_prefs(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.get_my_matches(uuid) from public, anon, authenticated;
grant execute on function public.get_matching_prefs(uuid) to service_role;
grant execute on function public.save_matching_prefs(uuid, jsonb) to service_role;
grant execute on function public.get_my_matches(uuid) to service_role;
