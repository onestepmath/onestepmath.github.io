-- 이음: 반 수(1~20, 기본 10)를 관리자가 바꿈. 올해 학년은 081 의 eum_set_grade 그대로.
-- 여러 번 실행해도 안전. 자료는 지우지 않음: 반 수를 줄이면 그 반의 자료는 목록 · 화면에서만 빠지고, 늘리면 다시 보임.
-- 숨긴 반: 학생은 로그인 · 가입 그대로, 전체(0) 것만 보임. 담임은 그 반을 고칠 수 없음(보기만).

-- ── 반 번호 check 를 0~20 / 1~20 으로, 설정 키에 classes 추가 ──
alter table public.eum_notices drop constraint if exists eum_notices_ban_check;
alter table public.eum_notices add constraint eum_notices_ban_check check (ban between 0 and 20);
alter table public.eum_videos drop constraint if exists eum_videos_ban_check;
alter table public.eum_videos add constraint eum_videos_ban_check check (ban between 0 and 20);
alter table public.eum_timetables drop constraint if exists eum_timetables_ban_check;
alter table public.eum_timetables add constraint eum_timetables_ban_check check (ban between 1 and 20);
alter table public.eum_events drop constraint if exists eum_events_ban_check;
alter table public.eum_events add constraint eum_events_ban_check check (ban between 0 and 20);
alter table public.eum_recruits drop constraint if exists eum_recruits_ban_check;
alter table public.eum_recruits add constraint eum_recruits_ban_check check (ban between 0 and 20);
alter table public.eum_forms drop constraint if exists eum_forms_ban_check;
alter table public.eum_forms add constraint eum_forms_ban_check check (ban between 0 and 20);
alter table public.eum_settings drop constraint if exists eum_settings_key_check;
alter table public.eum_settings add constraint eum_settings_key_check
  check (key in ('grade', 'neis', 'classes') or key ~ '^theme(:([1-9]|1[0-9]|20))?$');

-- ── 반 수 ── (교사 가입 · 칠판 반 고르기는 로그인 전이라 anon 도 부름. 숫자 하나만 돌려줌)
create or replace function public.eum_classes()
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select value::int from eum_settings where key = 'classes' and value ~ '^([1-9]|1[0-9]|20)$'), 10);
$$;

create or replace function public.eum_set_classes(p_count int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.eum_role() is distinct from '관리자' then raise exception '반 수는 관리자만 바꿀 수 있어요.'; end if;
  if p_count is null or p_count < 1 or p_count > 20 then raise exception '반 수는 1~20 사이로 골라 주세요.'; end if;
  insert into eum_settings (key, value) values ('classes', p_count::text)
    on conflict (key) do update set value = excluded.value;
end;
$$;

revoke all on function public.eum_classes(), public.eum_set_classes(int) from public, anon, authenticated;
grant execute on function public.eum_classes() to anon, authenticated;
grant execute on function public.eum_set_classes(int) to authenticated;

-- ── 권한: 담임은 숨긴 반을 고칠 수 없음 ──
create or replace function public.eum_can_edit(p_ban int)
returns boolean language sql stable security definer set search_path = public as $$
  select public.eum_is_head() or exists (
    select 1 from eum_staff
    where active and role = '담임' and ban = p_ban and p_ban <= public.eum_classes()
      and email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- ── 교사 가입 · 승인 · 역할 (079) ──
create or replace function public.eum_signup(p_name text, p_ban int, p_pw text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  n text := regexp_replace(coalesce(p_name, ''), '\s', '', 'g');
  e text;
  u record;
  -- 계정이 있는지, 신청했는지 알 수 없게 같은 말로
  fail constant text := '신청하지 못했어요. 처음이면 암호는 8자 이상, 수학 한 걸음에서 쓰는 이름이면 그 암호를 넣어 주세요. 이미 신청했다면 승인을 기다려 주세요.';
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  delete from public.eum_signup_tries where at < now() - interval '10 minutes';
  if (select count(*) from public.eum_signup_tries) >= 60 then
    return jsonb_build_object('error', '가입 신청이 너무 많아요. 10분 뒤에 다시 해 주세요.');
  end if;
  -- 한 이름으로 암호를 계속 넣어 보지 못하게 10분에 5번
  if (select count(*) from public.eum_signup_tries t where t.email = public.colleague_email(n)) >= 5 then
    return jsonb_build_object('error', '같은 이름으로 너무 여러 번 신청했어요. 10분 뒤에 다시 해 주세요.');
  end if;
  insert into public.eum_signup_tries (email) values (public.colleague_email(n));

  if char_length(n) < 1 or char_length(n) > 10 or n ~ '@' then
    return jsonb_build_object('error', '이름은 1~10글자로 넣어 주세요. @는 넣을 수 없어요.');
  end if;
  if p_ban is not null and (p_ban < 1 or p_ban > public.eum_classes()) then
    return jsonb_build_object('error', '담당 반을 다시 골라 주세요.');
  end if;
  if char_length(coalesce(p_pw, '')) < 1 or char_length(p_pw) > 100 then
    return jsonb_build_object('error', fail);
  end if;
  if (select count(*) from public.eum_signups) >= 30 then
    return jsonb_build_object('error', '승인을 기다리는 신청이 너무 많아요. 부장 선생님께 알려 주세요.');
  end if;

  e := public.colleague_email(n);
  select a.id, a.encrypted_password, a.email_confirmed_at into u
    from auth.users a where lower(a.email) = e limit 1;
  if u.id is not null then
    -- 이미 있는 계정: 그 암호를 아는 사람만 (암호는 바꾸지 않음)
    if u.email_confirmed_at is null or u.encrypted_password is null
       or u.encrypted_password is distinct from crypt(p_pw, u.encrypted_password) then
      return jsonb_build_object('error', fail);
    end if;
  elsif char_length(p_pw) < 8 or exists (select 1 from public.teachers t where lower(t.email) = e) then
    return jsonb_build_object('error', fail);
  end if;
  if exists (select 1 from public.eum_staff s where s.email = e)
     or exists (select 1 from public.eum_signups s where s.email = e) then
    return jsonb_build_object('error', fail);
  end if;

  insert into public.eum_signups (email, name, ban, pw_hash, uid)
    values (e, n, p_ban, crypt(p_pw, gen_salt('bf')), u.id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.eum_approve(p_email text, p_role text, p_ban int)
 returns void language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  s public.eum_signups%rowtype;
  cur uuid;
  nid uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  if p_role is null or p_role not in ('관리자', '부장', '담임', '교사') then raise exception '역할을 다시 골라 주세요.'; end if;
  if p_role = '관리자' and public.eum_role() <> '관리자' then raise exception '관리자는 관리자만 정할 수 있어요.'; end if;
  if p_ban is not null and (p_ban < 1 or p_ban > public.eum_classes()) then raise exception '담당 반을 다시 골라 주세요.'; end if;
  if p_role = '담임' and p_ban is null then raise exception '담임은 담당 반을 골라 주세요.'; end if;

  select * into s from public.eum_signups where email = e for update;
  if not found then raise exception '이미 처리된 신청이에요. 새로고침해 주세요.'; end if;
  if exists (select 1 from public.eum_staff t where t.email = e) then raise exception '이미 이음 교사예요. 신청을 거절해 주세요.'; end if;

  select a.id into cur from auth.users a where lower(a.email) = e limit 1;
  if cur is not null then
    -- 신청 때 암호를 확인한 바로 그 계정일 때만 권한을 붙임 (나중에 생긴 계정은 남의 것일 수 있음)
    if s.uid is distinct from cur then
      raise exception '신청한 뒤에 같은 이름의 계정이 새로 생겼어요. 거절하고 다시 신청을 받아 주세요.';
    end if;
  else
    if exists (select 1 from public.teachers t where lower(t.email) = e) then
      raise exception '수학 한 걸음 교사 명단에 계정 없이 올라 있는 이름이에요. 담당 선생님께 알려 주세요.';
    end if;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', nid, 'authenticated', 'authenticated', e, s.pw_hash, now(),
        '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', s.name), now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (nid::text, nid, jsonb_build_object('sub', nid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  end if;

  insert into public.eum_staff (email, name, role, ban)
    values (e, s.name, p_role, case when p_role in ('담임', '관리자') then p_ban end);
  delete from public.eum_signups where email = e;
end $$;

create or replace function public.eum_set_role(p_email text, p_role text, p_ban int)
 returns void language plpgsql security definer set search_path to 'public' as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  old text;
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  select role into old from public.eum_staff where email = e;
  if not found then raise exception '교사를 찾지 못했어요. 새로고침해 주세요.'; end if;
  if p_role is null or p_role not in ('관리자', '부장', '담임', '교사') then raise exception '역할을 다시 골라 주세요.'; end if;
  if (old = '관리자' or p_role = '관리자') and public.eum_role() <> '관리자' then raise exception '관리자 계정은 관리자만 바꿀 수 있어요.'; end if;
  if e = me and old = '관리자' and p_role <> '관리자' then raise exception '본인의 관리자 권한은 뺄 수 없어요.'; end if;
  if p_ban is not null and (p_ban < 1 or (p_ban > public.eum_classes()
     and p_ban is distinct from (select t.ban from public.eum_staff t where t.email = e))) then raise exception '담당 반을 다시 골라 주세요.'; end if;
  if p_role = '담임' and p_ban is null then raise exception '담임은 담당 반을 골라 주세요.'; end if;
  update public.eum_staff set role = p_role, ban = case when p_role in ('담임', '관리자') then p_ban end where email = e;
end $$;

-- ── 칠판 (081 · 082) ──
create or replace function public.eum_board(p_ban int, p_ver text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.eum_today();
  v_notice jsonb; v_closing jsonb; v_video jsonb; v_nums jsonb; v_ttv text; v_out jsonb; v_ver text;
  v_school jsonb; v_adm jsonb;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                            order by (ban <> 0), created_at, id) filter (where kind = '공지'), '[]'),
         coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                            order by (ban <> 0), created_at, id) filter (where kind = '종례'), '[]')
    into v_notice, v_closing
    from eum_notices
    where ban in (0, p_ban) and v_today between start_date and end_date;

  -- 반 영상이 전체 영상보다 먼저
  select jsonb_build_object('id', video_id, 'title', title, 'mode', mode, 'key', key, 'start', start_sec)
    into v_video
    from eum_videos where day = v_today and ban in (0, p_ban)
    order by ban desc limit 1;

  select coalesce(jsonb_agg(num order by num), '[]'),
         md5(coalesce(string_agg(num || ':' || updated_at::text, ',' order by num), ''))
    into v_nums, v_ttv
    from eum_timetables where ban = p_ban;

  -- 학교 일정: 끝나지 않은 공통 · 우리 반 것
  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', case when end_date > start_date then to_char(end_date, 'YYYY-MM-DD') else '' end,
           't', body, 'cat', category) order by start_date, created_at, id), '[]')
    into v_school
    from (select * from eum_events where ban in (0, p_ban) and end_date >= v_today
          order by start_date, created_at, id limit 150) e;

  -- 대입 일정: 시간표에 필요해 지난 것도 400일 전까지. 내용 · 링크 · 작성자는 보내지 않음
  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''), 't', title, 'cat', category,
           'q', case when tentative then 1 else 0 end) order by start_date, created_at, id), '[]')
    into v_adm
    from (select * from eum_admissions where start_date is not null and coalesce(end_date, start_date) >= v_today - 400
          order by start_date, created_at, id limit 150) a;

  v_out := jsonb_build_object(
    'ok', true, 'today', to_char(v_today, 'YYYY-MM-DD'),
    'notice', v_notice, 'closing', v_closing, 'school', v_school, 'adm', v_adm,
    'video', v_video, 'theme', public.eum_theme_of(p_ban), 'grade', public.eum_grade(),
    'nums', v_nums, 'ttv', v_ttv, 'neis', (select value from eum_settings where key = 'neis'));
  v_ver := md5(v_out::text);
  if p_ver = v_ver then
    return jsonb_build_object('same', true);
  end if;
  return v_out || jsonb_build_object('ver', v_ver);
end;
$$;

create or replace function public.eum_board_tt(p_ban int, p_num int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'n', num, 'd', cells, 't',
       -- 기간 안내 글은 그 번호 것이 없으면 같은 반 다른 번호 것
       coalesce(nullif(t.note, ''), (select o.note from eum_timetables o where o.ban = t.ban and o.note <> '' order by o.num desc limit 1), ''))
     from eum_timetables t where ban = p_ban and num = p_num and p_ban <= public.eum_classes()),
    jsonb_build_object('ok', false));
$$;

create or replace function public.eum_list_notices()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_head boolean := public.eum_is_head(); v_mine int := public.eum_my_ban(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ban', ban, 'kind', kind, 'text', body,
      'start', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'author', author, 'canDelete', public.eum_can_edit(ban)) order by created_at, id), '[]')
    into v_list
    from eum_notices
    where end_date >= v_today and ban <= public.eum_classes() and (v_head or ban = 0 or ban = v_mine);
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'notices', v_list);
end;
$$;

create or replace function public.eum_add_notice(p_ban int, p_kind text, p_text text, p_start date, p_end date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_text text := btrim(coalesce(p_text, ''), E' \t\r\n'); v_id uuid;
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상에는 안내를 등록할 권한이 없습니다.'; end if;
  if p_kind is null or p_kind not in ('공지', '종례') then raise exception '구분을 다시 선택해 주세요.'; end if;
  if p_start is null or p_end is null then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
  if p_end < p_start then raise exception '끝나는 날은 시작일보다 빠를 수 없습니다.'; end if;
  if char_length(v_text) < 1 or char_length(v_text) > 500 then raise exception '안내 내용은 1자 이상 500자 이하로 입력해 주세요.'; end if;
  if (select count(*) from eum_notices where ban = p_ban and end_date >= public.eum_today()) >= 100 then
    raise exception '이 대상의 안내가 너무 많아요. 지난 것을 지워 주세요.';
  end if;
  insert into eum_notices (ban, kind, body, start_date, end_date, author)
    values (p_ban, p_kind, v_text, p_start, p_end, coalesce(public.eum_my_name(), ''))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.eum_send_video(p_ban int, p_mode text, p_video_id text, p_start int, p_title text)
returns void language plpgsql security definer set search_path = public as $$
declare v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상에는 영상을 보낼 권한이 없습니다.'; end if;
  if p_mode is null or p_mode not in ('show', 'link') then raise exception '보내는 방식을 다시 선택해 주세요.'; end if;
  if p_video_id is null or p_video_id !~ '^[A-Za-z0-9_-]{11}$' then raise exception '유튜브 영상 주소를 확인해 주세요.'; end if;
  if char_length(v_title) > 60 then raise exception '제목은 60자 이하로 입력해 주세요.'; end if;
  insert into eum_videos (ban, day, mode, video_id, start_sec, title, author, key)
    values (p_ban, public.eum_today(), p_mode, p_video_id, least(greatest(coalesce(p_start, 0), 0), 86400), v_title,
            coalesce(public.eum_my_name(), ''), gen_random_uuid())
    on conflict (ban) do update set day = excluded.day, mode = excluded.mode, video_id = excluded.video_id,
      start_sec = excluded.start_sec, title = excluded.title, author = excluded.author, key = excluded.key;
end;
$$;

create or replace function public.eum_list_videos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_mine int := public.eum_my_ban(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', key, 'ban', ban, 'mode', mode, 'id', video_id, 'start', start_sec, 'title', title,
      'author', author, 'canStop', public.eum_can_edit(ban)) order by ban), '[]')
    into v_list
    from eum_videos where day = public.eum_today() and ban <= public.eum_classes() and (v_head or ban = 0 or ban = v_mine);
  return v_list;
end;
$$;

create or replace function public.eum_board_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  return jsonb_build_object('grade', public.eum_grade(), 'classes', public.eum_classes(),
    'current', (select jsonb_agg(public.eum_theme_of(b) order by b) from generate_series(0, public.eum_classes()) b));
end;
$$;

create or replace function public.eum_set_theme(p_ban int, p_theme text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상의 디자인을 바꿀 권한이 없습니다.'; end if;
  if p_theme is null or p_theme !~ '^(v[1-6]|y[1-4]|y5-(sky|cream|mint|lavender|pink|navy|forest|charcoal))$' then
    raise exception '디자인을 다시 골라 주세요.';
  end if;
  if p_ban = 0 then delete from eum_settings
    where key in (select 'theme:' || b from generate_series(1, public.eum_classes()) b); end if;
  insert into eum_settings (key, value) values (case when p_ban = 0 then 'theme' else 'theme:' || p_ban end, p_theme)
    on conflict (key) do update set value = excluded.value;
end;
$$;

create or replace function public.eum_list_timetables()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('ban', b,
      'nums', (select coalesce(jsonb_agg(num order by num), '[]') from eum_timetables where ban = b)) order by b), '[]')
    into v_list
    from generate_series(1, public.eum_classes()) b where public.eum_can_edit(b);
  return v_list;
end;
$$;

create or replace function public.eum_save_timetables(p_students jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s jsonb; v_day jsonb; v_cell jsonb; v_ban int; v_num int; v_seen text[] := '{}'; v_bans int[] := '{}'; v_out jsonb;
begin
  if not public.eum_is_staff() then raise exception '부장과 담임만 할 수 있습니다.'; end if;
  if p_students is null or jsonb_typeof(p_students) <> 'array' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  if jsonb_array_length(p_students) = 0 then raise exception '넣을 시간표가 없습니다.'; end if;
  if jsonb_array_length(p_students) > 600 then raise exception '한 번에 600명까지 넣을 수 있습니다. 반을 나눠 올려 주세요.'; end if;

  for s in select value from jsonb_array_elements(p_students) loop
    if jsonb_typeof(s) <> 'object' or coalesce(s ->> 'b', '') !~ '^[0-9]{1,2}$' or coalesce(s ->> 'n', '') !~ '^[0-9]{1,2}$'
       or coalesce(jsonb_typeof(s -> 't'), '') <> 'string' or coalesce(jsonb_typeof(s -> 'd'), '') <> 'array' then
      raise exception '입력 값이 올바르지 않습니다.';
    end if;
    v_ban := (s ->> 'b')::int;
    v_num := (s ->> 'n')::int;
    if v_ban < 1 or v_ban > public.eum_classes() then raise exception '반을 골라 주세요. (1~%)', public.eum_classes(); end if;
    if not public.eum_can_edit(v_ban) then raise exception '%반은 올릴 수 없습니다. 담임은 자기 반만 올립니다.', v_ban; end if;
    if v_num < 1 or v_num > 60 then raise exception '번호를 1~60 숫자로 적어 주세요.'; end if;
    if (v_ban || '-' || v_num) = any (v_seen) then raise exception '%반 %번 표가 두 개 있습니다.', v_ban, v_num; end if;
    v_seen := v_seen || (v_ban || '-' || v_num);
    if char_length(s ->> 't') > 300 then raise exception '기간 안내 글은 300자까지입니다.'; end if;
    if jsonb_array_length(s -> 'd') <> 5 then raise exception '입력 값이 올바르지 않습니다.'; end if;
    for v_day in select value from jsonb_array_elements(s -> 'd') loop
      if jsonb_typeof(v_day) <> 'array' then raise exception '입력 값이 올바르지 않습니다.'; end if;
      if jsonb_array_length(v_day) <> 7 then raise exception '입력 값이 올바르지 않습니다.'; end if;
      for v_cell in select value from jsonb_array_elements(v_day) loop
        if jsonb_typeof(v_cell) <> 'string' or char_length(v_cell #>> '{}') > 60 then raise exception '입력 값이 올바르지 않습니다.'; end if;
      end loop;
    end loop;
    if not (v_ban = any (v_bans)) then v_bans := v_bans || v_ban; end if;
  end loop;

  perform pg_advisory_xact_lock(hashtext('eum_timetables'));
  select jsonb_agg(jsonb_build_object('ban', b,
      'count', (select count(*) from jsonb_array_elements(p_students) e where (e ->> 'b')::int = b),
      'before', (select count(*) from eum_timetables where ban = b)) order by b)
    into v_out from unnest(v_bans) b;
  delete from eum_timetables where ban = any (v_bans);
  insert into eum_timetables (ban, num, cells, note)
    select (e ->> 'b')::int, (e ->> 'n')::int, e -> 'd', btrim(e ->> 't', E' \t\r\n')
    from jsonb_array_elements(p_students) e;
  return jsonb_build_object('bans', v_out);
end;
$$;

-- ── 일정 (082) ──
create or replace function public.eum_check_event(p_date date, p_end date, p_ban int, p_cat text, p_text text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상의 일정을 넣을 권한이 없습니다.'; end if;
  if p_cat is null or p_cat not in ('', '학사', '시험', '행사', '기타') then raise exception '분류를 다시 선택해 주세요.'; end if;
  if p_date is null or p_end is null or p_date < date '2000-01-01' or p_end > date '2100-12-31' then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
  if p_end < p_date then raise exception '끝나는 날은 시작일보다 빠를 수 없습니다.'; end if;
  if p_end - p_date > 100 then raise exception '기간은 100일 이하로 넣어 주세요.'; end if;
  if char_length(coalesce(p_text, '')) < 1 or char_length(p_text) > 100 then raise exception '내용은 1자 이상 100자 이하로 입력해 주세요.'; end if;
end;
$$;

create or replace function public.eum_list_events()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_from date; v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  -- 지난 학년도 3월 1일부터
  v_from := make_date((extract(year from v_today - interval '2 months'))::int - 1, 3, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'date', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'ban', ban, 'category', category, 'text', body, 'author', author,
      'canEdit', public.eum_can_edit(ban)) order by start_date, created_at, id), '[]')
    into v_list from eum_events where end_date >= v_from and ban <= public.eum_classes();
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_list);
end;
$$;

create or replace function public.eum_student_schedule(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_ban int; v_today date := public.eum_today(); v_events jsonb; v_adm jsonb;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = trim(p_no);
  -- 이번 학년도 3월 1일부터
  select coalesce(jsonb_agg(jsonb_build_object(
      'date', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'ban', ban, 'category', category, 'text', body) order by start_date, created_at, id), '[]')
    into v_events from eum_events
    where ban in (0, v_ban) and ban <= public.eum_classes() and end_date >= make_date((extract(year from v_today - interval '2 months'))::int, 3, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link) order by created_at desc, id), '[]')
    into v_adm from eum_admissions;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_events, 'admissions', v_adm);
end;
$$;

-- ── 신청 · 설문지 (083) ──
create or replace function public.eum_targets()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b order by b), '[]') from generate_series(0, public.eum_classes()) b
   where public.eum_is_staff() and public.eum_can_edit(b);
$$;

create or replace function public.eum_read_ban(p text)
returns int language plpgsql stable set search_path = public as $$
begin
  if coalesce(p, '') !~ '^([0-9]|1[0-9]|20)$' then raise exception '대상을 다시 선택해 주세요.'; end if;
  if p::int > public.eum_classes() then raise exception '대상을 다시 선택해 주세요.'; end if;
  return p::int;
end;
$$;

create or replace function public.eum_list_recruits()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_mine int; v_scope int; v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select ban into v_mine from eum_staff
    where active and role = '담임' and email = public.eum_my_email();
  -- 0 = 모든 신청자, 1 이상 = 그 반만, -1 = 명단 없음
  v_scope := case when v_head then 0 when v_mine > 0 and v_mine <= public.eum_classes() then v_mine else -1 end;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'text', r.body, 'date', coalesce(to_char(r.deadline, 'YYYY-MM-DD'), ''),
      'ban', r.ban, 'question', r.question, 'closed', r.closed, 'author', r.author,
      'canEdit', public.eum_can_edit_own(r.ban, r.owner),
      'total', (select count(*) from eum_applies a where a.recruit_id = r.id),
      'options', (select jsonb_agg(jsonb_build_object(
          'name', o.v ->> 'name', 'cap', (o.v ->> 'cap')::int,
          'count', (select count(*) from eum_applies a where a.recruit_id = r.id and a.choice = o.v ->> 'name'),
          'seen', (select count(*) from eum_applies a where a.recruit_id = r.id and a.choice = o.v ->> 'name'
                     and (v_scope = 0 or a.ban = v_scope))) order by o.i)
        from jsonb_array_elements(r.options) with ordinality o(v, i)),
      'people', (select coalesce(jsonb_agg(jsonb_build_object(
          'sid', a.student_no, 'name', a.student_name, 'ban', a.ban, 'choice', a.choice, 'answer', a.answer,
          'at', to_char(a.applied_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'))
          order by coalesce((select o.i from jsonb_array_elements(r.options) with ordinality o(v, i)
                             where o.v ->> 'name' = a.choice limit 1), 999), a.ban, a.student_no), '[]')
        from eum_applies a where a.recruit_id = r.id and (v_scope = 0 or a.ban = v_scope))
    ) order by r.created_at desc, r.id), '[]')
    into v_list
    from eum_recruits r
    -- 담임에게는 다른 반만 대상인 모집을 보내지 않음
    where r.ban <= public.eum_classes() and (v_scope <= 0 or r.ban in (0, v_scope));

  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'scope', v_scope,
                            'targets', public.eum_targets(), 'items', v_list);
end;
$$;

create or replace function public.eum_list_forms()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'link', link, 'text', body,
      'date', coalesce(to_char(deadline, 'YYYY-MM-DD'), ''), 'ban', ban, 'author', author,
      'canEdit', public.eum_can_edit_own(ban, owner)) order by created_at desc, id), '[]')
    into v_list from eum_forms where ban <= public.eum_classes();
  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'targets', public.eum_targets(), 'items', v_list);
end;
$$;

create or replace function public.eum_student_forms(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb; v_ban int; v_today date := public.eum_today(); v_no text := trim(coalesce(p_no, ''));
  v_key text := lower(regexp_replace(coalesce(p_name, ''), '\s', '', 'g'));
  v_rec jsonb; v_forms jsonb;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no;

  -- 마감된 것은 자기가 신청한 것만. 다른 학생은 인원 수(남은 자리)만
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'text', r.body, 'date', coalesce(to_char(r.deadline, 'YYYY-MM-DD'), ''),
      'ban', r.ban, 'question', r.question, 'open', s.open,
      'mine', case when m.id is null then null else jsonb_build_object('choice', m.choice, 'answer', m.answer) end,
      'options', (select jsonb_agg(jsonb_build_object(
          'name', o.v ->> 'name', 'cap', (o.v ->> 'cap')::int,
          'left', case when (o.v ->> 'cap')::int = 0 then null else greatest(0, (o.v ->> 'cap')::int -
                    (select count(*) from eum_applies a where a.recruit_id = r.id and a.choice = o.v ->> 'name')::int) end) order by o.i)
        from jsonb_array_elements(r.options) with ordinality o(v, i))
    ) order by r.created_at desc, r.id), '[]')
    into v_rec
    from eum_recruits r
    cross join lateral (select not r.closed and (r.deadline is null or r.deadline >= v_today) as open) s
    left join eum_applies m on m.recruit_id = r.id and m.student_no = v_no
      and lower(regexp_replace(m.student_name, '\s', '', 'g')) = v_key
    where r.ban in (0, v_ban) and r.ban <= public.eum_classes() and (s.open or m.id is not null);

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', title, 'link', link, 'text', body, 'date', coalesce(to_char(deadline, 'YYYY-MM-DD'), ''), 'ban', ban)
      order by created_at desc, id), '[]')
    into v_forms from eum_forms where ban in (0, v_ban) and ban <= public.eum_classes();

  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'recruits', v_rec, 'forms', v_forms);
end;
$$;

create or replace function public.eum_student_apply(p_no text, p_name text, p_pin text, p_id uuid, p_choice text, p_answer text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb; s public.eum_roster%rowtype; r public.eum_recruits%rowtype; o jsonb; v_own bigint; v_old text; v_taken int;
  v_reply text := public.eum_clean_line(p_answer); v_key text; v_no text := trim(coalesce(p_no, ''));
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select * into s from eum_roster where student_no = v_no;
  if s.consent_ver is null then return jsonb_build_object('error', '동의해야 쓸 수 있어요.'); end if;
  if char_length(v_reply) > 100 then return jsonb_build_object('ok', false, 'message', '답은 100자 이하로 입력해 주세요.'); end if;

  select * into r from eum_recruits where id = p_id for update;
  if not found or r.ban not in (0, s.ban) or r.ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'closed', true, 'message', '없어진 모집입니다. 새로고침해 주세요.');
  end if;
  if r.closed or r.deadline < public.eum_today() then
    return jsonb_build_object('ok', false, 'closed', true, 'message', '마감된 모집입니다.');
  end if;
  select x.v into o from jsonb_array_elements(r.options) x(v) where x.v ->> 'name' = p_choice;
  if o is null then return jsonb_build_object('ok', false, 'message', '항목을 골라 주세요.'); end if;
  if r.question <> '' and v_reply = '' then return jsonb_build_object('ok', false, 'message', '질문에 답해 주세요.'); end if;
  if r.question = '' then v_reply := ''; end if;

  v_key := lower(regexp_replace(s.student_name, '\s', '', 'g'));
  select id, choice into v_own, v_old from eum_applies
    where recruit_id = r.id and student_no = v_no and lower(regexp_replace(student_name, '\s', '', 'g')) = v_key;
  -- 이미 그 항목이면 정원이 차 있어도 답을 고칠 수 있음
  if (o ->> 'cap')::int > 0 and v_old is distinct from p_choice then
    select count(*) into v_taken from eum_applies where recruit_id = r.id and choice = p_choice;
    if v_taken >= (o ->> 'cap')::int then
      return jsonb_build_object('ok', false, 'full', true, 'message', '정원이 찼습니다. 다른 항목을 골라 주세요.');
    end if;
  end if;

  if v_own is null then
    insert into eum_applies (recruit_id, student_no, student_name, ban, choice, answer)
      values (r.id, v_no, s.student_name, s.ban, p_choice, v_reply);
  else
    update eum_applies set ban = s.ban, choice = p_choice, answer = v_reply, applied_at = now() where id = v_own;
  end if;
  return jsonb_build_object('ok', true, 'changed', v_own is not null);
end;
$$;

create or replace function public.eum_student_cancel(p_no text, p_name text, p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; s public.eum_roster%rowtype; r public.eum_recruits%rowtype; v_no text := trim(coalesce(p_no, ''));
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select * into s from eum_roster where student_no = v_no;
  select * into r from eum_recruits where id = p_id for update;
  if not found or r.ban not in (0, s.ban) or r.ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'closed', true, 'message', '없어진 모집입니다. 새로고침해 주세요.');
  end if;
  if r.closed or r.deadline < public.eum_today() then
    return jsonb_build_object('ok', false, 'closed', true, 'message', '마감된 모집입니다.');
  end if;
  delete from eum_applies where recruit_id = r.id and student_no = v_no
    and lower(regexp_replace(student_name, '\s', '', 'g')) = lower(regexp_replace(s.student_name, '\s', '', 'g'));
  return jsonb_build_object('ok', true);
end;
$$;

-- ── 함수 권한 (078~083 과 같게) ──
revoke all on function
  public.eum_signup(text, int, text),
  public.eum_board(int, text),
  public.eum_board_tt(int, int),
  public.eum_student_schedule(text, text, text),
  public.eum_student_forms(text, text, text),
  public.eum_student_apply(text, text, text, uuid, text, text),
  public.eum_student_cancel(text, text, text, uuid),
  public.eum_can_edit(int),
  public.eum_approve(text, text, int),
  public.eum_set_role(text, text, int),
  public.eum_list_notices(),
  public.eum_add_notice(int, text, text, date, date),
  public.eum_send_video(int, text, text, int, text),
  public.eum_list_videos(),
  public.eum_board_settings(),
  public.eum_set_theme(int, text),
  public.eum_list_timetables(),
  public.eum_save_timetables(jsonb),
  public.eum_list_events(),
  public.eum_list_recruits(),
  public.eum_list_forms(),
  public.eum_check_event(date, date, int, text, text),
  public.eum_targets(),
  public.eum_read_ban(text)
  from public, anon, authenticated;
grant execute on function
  public.eum_signup(text, int, text),
  public.eum_board(int, text),
  public.eum_board_tt(int, int),
  public.eum_student_schedule(text, text, text),
  public.eum_student_forms(text, text, text),
  public.eum_student_apply(text, text, text, uuid, text, text),
  public.eum_student_cancel(text, text, text, uuid)
  to anon, authenticated;
grant execute on function
  public.eum_can_edit(int),
  public.eum_approve(text, text, int),
  public.eum_set_role(text, text, int),
  public.eum_list_notices(),
  public.eum_add_notice(int, text, text, date, date),
  public.eum_send_video(int, text, text, int, text),
  public.eum_list_videos(),
  public.eum_board_settings(),
  public.eum_set_theme(int, text),
  public.eum_list_timetables(),
  public.eum_save_timetables(jsonb),
  public.eum_list_events(),
  public.eum_list_recruits(),
  public.eum_list_forms()
  to authenticated;
