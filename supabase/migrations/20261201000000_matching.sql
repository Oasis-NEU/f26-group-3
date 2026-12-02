-- Matching: preference/availability/interest-detail tables, block list,
-- matches, and the four functions backend/repositories/matches.repository.js
-- calls. Run in the Supabase SQL editor (or with psql).
--
-- Values use the app's stored codes ('non_binary', '2nd', 'night_out');
-- backend/services/matching/fromRows.js translates them for the engine.
-- The backend uses the service-role key, so RLS is on with no policies
-- (nobody else can touch these tables) and the functions are service-role only.

create table if not exists public.user_matching_prefs (
  user_id uuid primary key references public.users(user_id) on delete cascade,
  gender_pref text[] not null default '{}',          -- empty = open to anyone
  year_pref text[] not null default '{}',            -- empty = open to any year
  group_size_pref text not null default '1on1' check (group_size_pref in ('1on1', 'small', 'large')),
  check (gender_pref <@ array['woman', 'man', 'non_binary', 'prefer_not_to_say']),
  check (year_pref <@ array['1st', '2nd', '3rd', '4th', '5th', 'grad'])
);

create table if not exists public.user_availability (
  user_id uuid not null references public.users(user_id) on delete cascade,
  slot text not null check (slot ~ '^(mon|tue|wed|thu|fri|sat|sun):(morning|afternoon|evening)$'),
  primary key (user_id, slot)
);

-- Specific interests inside a category: a concert id, a course code, a program.
create table if not exists public.user_interest_details (
  user_id uuid not null references public.users(user_id) on delete cascade,
  category text not null check (category in ('concert', 'study', 'cafe', 'night_out', 'gym', 'dialogue')),
  detail text not null check (char_length(detail) between 1 and 60),
  primary key (user_id, category, detail)
);

-- A block or a report; both keep the pair apart in every category.
create table if not exists public.blocks (
  reporter_id uuid not null references public.users(user_id) on delete cascade,
  target_id uuid not null references public.users(user_id) on delete cascade,
  kind text not null default 'block' check (kind in ('block', 'report')),
  created_at timestamptz not null default now(),
  primary key (reporter_id, target_id),
  check (reporter_id <> target_id)
);

-- pending: waiting for answers. active: everyone accepted, chat can open.
-- closed: someone skipped. expired: the next drop replaced it unanswered.
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('concert', 'study', 'cafe', 'night_out', 'gym', 'dialogue')),
  score numeric not null,
  shared_interests text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'active', 'closed', 'expired')),
  created_at timestamptz not null default now()
);

create table if not exists public.match_members (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.users(user_id) on delete cascade,
  response text check (response in ('accepted', 'skipped')),
  note text,
  primary key (match_id, user_id)
);
-- If matches / match_members / blocks already existed from an earlier schema,
-- the create statements above did nothing, so make sure every column we use is there.
alter table public.matches
  add column if not exists category text check (category in ('concert', 'study', 'cafe', 'night_out', 'gym', 'dialogue')),
  add column if not exists score numeric not null default 0,
  add column if not exists shared_interests text[] not null default '{}',
  add column if not exists status text not null default 'pending' check (status in ('pending', 'active', 'closed', 'expired')),
  add column if not exists created_at timestamptz not null default now();
alter table public.match_members
  add column if not exists response text check (response in ('accepted', 'skipped')),
  add column if not exists note text;
alter table public.blocks
  add column if not exists kind text not null default 'block' check (kind in ('block', 'report')),
  add column if not exists created_at timestamptz not null default now();

create index if not exists match_members_user_idx on public.match_members (user_id);
create index if not exists matches_status_idx on public.matches (status);

alter table public.user_matching_prefs enable row level security;
alter table public.user_availability enable row level security;
alter table public.user_interest_details enable row level security;
alter table public.blocks enable row level security;
alter table public.matches enable row level security;
alter table public.match_members enable row level security;

-- Everything the engine needs for one drop, as the JSON buildMatchingInputs reads.
-- Only students who confirmed their email and finished their profile are included.
create or replace function public.load_matching_inputs() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'created_at', a.created_at))
      from auth.users a join public.users u on u.user_id = a.id
      where a.email_confirmed_at is not null), '[]'),
    'profiles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', i.user_id, 'campus', i.campus, 'year', i.academic_year,
        'gender', coalesce(i.gender, 'prefer_not_to_say'),
        'gender_pref', coalesce(p.gender_pref, '{}'), 'year_pref', coalesce(p.year_pref, '{}'),
        'group_size_pref', coalesce(p.group_size_pref, '1on1')))
      from public.user_information i left join public.user_matching_prefs p using (user_id)), '[]'),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', i.user_id, 'category', c.category,
        'interest_details', coalesce((
          select jsonb_agg(d.detail order by d.detail) from public.user_interest_details d
          where d.user_id = i.user_id and d.category = c.category), '[]')))
      from public.user_information i, unnest(coalesce(i.interests, '{}')) as c(category)), '[]'),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', user_id, 'slot', slot)) from public.user_availability), '[]'),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('reporter_id', reporter_id, 'target_id', target_id)) from public.blocks), '[]'),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'category', category)) from public.matches), '[]'),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('match_id', match_id, 'user_id', user_id)) from public.match_members), '[]')
  );
$$;

-- Replaces the open quests with a new drop. Returns { expired, saved, skipped },
-- or { error: 'drop_in_progress' } if another drop is saving right now.
-- A match is skipped if a member was deleted or a pair got blocked after the
-- inputs were loaded.
create or replace function public.save_quest_drop(p_matches jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_expired int;
  v_saved int := 0;
  v_skipped int := 0;
  m jsonb;
  v_id uuid;
begin
  if not pg_try_advisory_xact_lock(hashtext('save_quest_drop')) then
    return jsonb_build_object('error', 'drop_in_progress');
  end if;

  update matches set status = 'expired' where status = 'pending';
  get diagnostics v_expired = row_count;

  for m in select * from jsonb_array_elements(p_matches) loop
    if exists (
        select 1 from jsonb_array_elements(m->'members') a(x)
        where not exists (select 1 from users u where u.user_id = (a.x->>'userId')::uuid))
      or exists (
        select 1 from jsonb_array_elements(m->'members') a(x), jsonb_array_elements(m->'members') b(y), blocks k
        where k.reporter_id = (a.x->>'userId')::uuid and k.target_id = (b.y->>'userId')::uuid)
    then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into matches (category, score, shared_interests)
    values (
      m->>'category',
      (m->>'score')::numeric,
      array(select jsonb_array_elements_text(m->'sharedInterests')))
    returning id into v_id;

    insert into match_members (match_id, user_id, note)
    select v_id, (x->>'userId')::uuid, x->>'note' from jsonb_array_elements(m->'members') x;
    v_saved := v_saved + 1;
  end loop;

  return jsonb_build_object('expired', v_expired, 'saved', v_saved, 'skipped', v_skipped);
end;
$$;

-- The user's open quests. Other members show first name, year and campus only.
create or replace function public.get_my_matches(p_user_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'category', m.category, 'status', m.status,
    'sharedInterests', m.shared_interests, 'myResponse', me.response, 'note', me.note,
    'createdAt', m.created_at,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'firstName', i.first_name, 'year', i.academic_year, 'campus', i.campus) order by mm.user_id), '[]')
      from match_members mm join user_information i on i.user_id = mm.user_id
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

-- One member's answer. Returns { status } (the match's status afterwards) or
-- { error: 'not_found' | 'already_answered' | 'not_pending' }. Anyone who is
-- not a member gets not_found, so ids can't be probed.
create or replace function public.respond_to_match(p_match_id uuid, p_user_id uuid, p_accepted boolean)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_status text;
  v_response text;
begin
  select m.status, mm.response into v_status, v_response
  from matches m join match_members mm on mm.match_id = m.id
  where m.id = p_match_id and mm.user_id = p_user_id
  for update of m; -- serializes two people answering at once

  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_response is not null then return jsonb_build_object('error', 'already_answered'); end if;
  if v_status <> 'pending' then return jsonb_build_object('error', 'not_pending'); end if;

  update match_members set response = case when p_accepted then 'accepted' else 'skipped' end
  where match_id = p_match_id and user_id = p_user_id;

  if not p_accepted then
    v_status := 'closed';
  elsif not exists (
    select 1 from match_members where match_id = p_match_id and response is distinct from 'accepted') then
    v_status := 'active';
  end if;
  update matches set status = v_status where id = p_match_id;
  return jsonb_build_object('status', v_status);
end;
$$;

revoke all on function public.load_matching_inputs() from public, anon, authenticated;
revoke all on function public.save_quest_drop(jsonb) from public, anon, authenticated;
revoke all on function public.get_my_matches(uuid) from public, anon, authenticated;
revoke all on function public.respond_to_match(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.load_matching_inputs() to service_role;
grant execute on function public.save_quest_drop(jsonb) to service_role;
grant execute on function public.get_my_matches(uuid) to service_role;
grant execute on function public.respond_to_match(uuid, uuid, boolean) to service_role;
