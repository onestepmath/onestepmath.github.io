-- 이음 2단계: 전자칠판 (공지·종례, 영상, 개인 시간표, 올해 학년·디자인). 새 것만 추가, 여러 번 실행해도 안전.
-- 표는 직접 권한 없음(RLS 켜고 정책 없음). 읽기·쓰기는 아래 함수로만.
-- 칠판(로그인 없음)은 eum_board · eum_board_tt 두 함수만 쓴다. 작성자 계정은 내보내지 않는다.
-- 고치는 권한은 원본 규칙: 부장·관리자는 전체(0)와 모든 반, 담임은 자기 반, 교사는 보기만 (078 eum_can_edit).

create table if not exists public.eum_notices (
  id         uuid primary key default gen_random_uuid(),
  ban        int  not null check (ban between 0 and 10),          -- 0 = 전체(공통)
  kind       text not null default '공지' check (kind in ('공지', '종례')),
  body       text not null check (char_length(body) between 1 and 500),
  start_date date not null,
  end_date   date not null,
  author     text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  check (end_date >= start_date)
);

-- 대상(전체/반)마다 마지막 영상 하나. 보낸 날(한국 시간)에만 칠판에 나온다.
create table if not exists public.eum_videos (
  ban       int  primary key check (ban between 0 and 10),
  day       date not null,
  mode      text not null check (mode in ('show', 'link')),
  video_id  text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  start_sec int  not null default 0 check (start_sec between 0 and 86400),
  title     text not null default '' check (char_length(title) <= 60),
  author    text not null default '',
  key       uuid not null default gen_random_uuid()
);

-- 개인 시간표: 반·번호만. 학생 이름은 저장하지 않는다. cells = 월~금 × 1~7교시 글자
create table if not exists public.eum_timetables (
  ban        int not null check (ban between 1 and 10),
  num        int not null check (num between 1 and 60),
  cells      jsonb not null check (jsonb_typeof(cells) = 'array' and char_length(cells::text) <= 4000),
  note       text not null default '' check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (ban, num)
);

-- 'grade' = 올해 학년, 'theme' = 전체 디자인, 'theme:3' = 3반 디자인
create table if not exists public.eum_settings (
  key   text primary key check (key in ('grade', 'neis') or key ~ '^theme(:([1-9]|10))?$'),  -- neis(급식 학교 코드)는 DB에만 넣음
  value text not null check (char_length(value) <= 20)
);

alter table public.eum_notices    enable row level security;
alter table public.eum_videos     enable row level security;
alter table public.eum_timetables enable row level security;
alter table public.eum_settings   enable row level security;
revoke all on public.eum_notices, public.eum_videos, public.eum_timetables, public.eum_settings from anon, authenticated;

-- ── 도우미 (밖에서 부를 수 없음) ──
create or replace function public.eum_today()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Seoul')::date;
$$;

create or replace function public.eum_theme_of(p_ban int)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select value from eum_settings where p_ban > 0 and key = 'theme:' || p_ban),
    (select value from eum_settings where key = 'theme'), 'v5');
$$;

create or replace function public.eum_grade()
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select value::int from eum_settings where key = 'grade' and value in ('1', '2', '3')), 3);
$$;

create or replace function public.eum_my_name()
returns text language sql stable security definer set search_path = public as $$
  select name from eum_staff where active and email = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.eum_my_ban()
returns int language sql stable security definer set search_path = public as $$
  select ban from eum_staff where active and email = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- ── 칠판 (로그인 없음) ──
-- 바뀐 것이 없으면(p_ver 가 같으면) {"same":true} 만 돌려 전송량을 아낀다.
create or replace function public.eum_board(p_ban int, p_ver text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.eum_today();
  v_notice jsonb; v_closing jsonb; v_video jsonb; v_nums jsonb; v_ttv text; v_out jsonb; v_ver text;
begin
  if p_ban is null or p_ban < 1 or p_ban > 10 then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '올바른 반 번호를 입력해 주세요.');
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

  -- school · adm (일정 · 입시)은 다음 단계에서 채운다.
  v_out := jsonb_build_object(
    'ok', true, 'today', to_char(v_today, 'YYYY-MM-DD'),
    'notice', v_notice, 'closing', v_closing, 'school', '[]'::jsonb, 'adm', '[]'::jsonb,
    'video', v_video, 'theme', public.eum_theme_of(p_ban), 'grade', public.eum_grade(),
    'nums', v_nums, 'ttv', v_ttv, 'neis', (select value from eum_settings where key = 'neis'));
  v_ver := md5(v_out::text);
  if p_ver = v_ver then
    return jsonb_build_object('same', true);
  end if;
  return v_out || jsonb_build_object('ver', v_ver);
end;
$$;

-- 개인 시간표: 한 사람 것만
create or replace function public.eum_board_tt(p_ban int, p_num int)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'n', num, 'd', cells, 't',
       -- 기간 안내 글은 그 번호 것이 없으면 같은 반 다른 번호 것
       coalesce(nullif(t.note, ''), (select o.note from eum_timetables o where o.ban = t.ban and o.note <> '' order by o.num desc limit 1), ''))
     from eum_timetables t where ban = p_ban and num = p_num),
    jsonb_build_object('ok', false));
$$;

-- ── 교사: 공지 · 종례 ──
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
    where end_date >= v_today and (v_head or ban = 0 or ban = v_mine);
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'notices', v_list);
end;
$$;

create or replace function public.eum_add_notice(p_ban int, p_kind text, p_text text, p_start date, p_end date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_text text := btrim(coalesce(p_text, ''), E' \t\r\n'); v_id uuid;
begin
  if p_ban is null or p_ban < 0 or p_ban > 10 then raise exception '대상 반을 다시 선택해 주세요.'; end if;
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

create or replace function public.eum_delete_notice(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select ban into v_ban from eum_notices where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없는 안내입니다.'; end if;
  if not public.eum_can_edit(v_ban) then raise exception '이 안내를 삭제할 권한이 없습니다.'; end if;
  delete from eum_notices where id = p_id;
end;
$$;

-- ── 교사: 영상 ──
create or replace function public.eum_send_video(p_ban int, p_mode text, p_video_id text, p_start int, p_title text)
returns void language plpgsql security definer set search_path = public as $$
declare v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  if p_ban is null or p_ban < 0 or p_ban > 10 then raise exception '대상 반을 다시 선택해 주세요.'; end if;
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
    from eum_videos where day = public.eum_today() and (v_head or ban = 0 or ban = v_mine);
  return v_list;
end;
$$;

create or replace function public.eum_stop_video(p_key uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select ban into v_ban from eum_videos where key = p_key for update;
  if not found then raise exception '이미 끝났거나 바뀐 영상입니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit(v_ban) then raise exception '이 영상을 끝낼 권한이 없습니다.'; end if;
  delete from eum_videos where key = p_key;
end;
$$;

-- ── 교사: 올해 학년 · 칠판 디자인 ──
create or replace function public.eum_board_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  return jsonb_build_object('grade', public.eum_grade(),
    'current', (select jsonb_agg(public.eum_theme_of(b) order by b) from generate_series(0, 10) b));
end;
$$;

-- p_ban 0 = 전체(부장·관리자). 전체를 바꾸면 반마다 따로 정한 것은 지워진다.
create or replace function public.eum_set_theme(p_ban int, p_theme text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ban is null or p_ban < 0 or p_ban > 10 then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상의 디자인을 바꿀 권한이 없습니다.'; end if;
  if p_theme is null or p_theme !~ '^(v[1-6]|y[1-4]|y5-(sky|cream|mint|lavender|pink|navy|forest|charcoal))$' then
    raise exception '디자인을 다시 골라 주세요.';
  end if;
  if p_ban = 0 then delete from eum_settings where key like 'theme:%'; end if;
  insert into eum_settings (key, value) values (case when p_ban = 0 then 'theme' else 'theme:' || p_ban end, p_theme)
    on conflict (key) do update set value = excluded.value;
end;
$$;

create or replace function public.eum_set_grade(p_grade int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eum_is_head() then raise exception '부장이나 관리자만 바꿀 수 있습니다.'; end if;
  if p_grade is null or p_grade not in (1, 2, 3) then raise exception '학년을 다시 골라 주세요.'; end if;
  insert into eum_settings (key, value) values ('grade', p_grade::text)
    on conflict (key) do update set value = excluded.value;
end;
$$;

-- ── 교사: 개인 시간표 ──
-- 올릴 수 있는 반과 지금 들어 있는 번호
create or replace function public.eum_list_timetables()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('ban', b,
      'nums', (select coalesce(jsonb_agg(num order by num), '[]') from eum_timetables where ban = b)) order by b), '[]')
    into v_list
    from generate_series(1, 10) b where public.eum_can_edit(b);
  return v_list;
end;
$$;

-- p_students: [{ b: 반, n: 번호, t: 안내 글, d: [월~금마다 1~7교시 글자] }]
-- 하나라도 틀리면 아무것도 저장하지 않는다. 올린 반만 새 것으로 바뀐다. b·n·t·d 외의 값은 읽지 않는다.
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
    if v_ban < 1 or v_ban > 10 then raise exception '반을 골라 주세요. (1~10)'; end if;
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

-- ── 함수 권한 ──
revoke all on function
  public.eum_today(), public.eum_theme_of(int), public.eum_grade(), public.eum_my_name(), public.eum_my_ban(),
  public.eum_board(int, text), public.eum_board_tt(int, int),
  public.eum_list_notices(), public.eum_add_notice(int, text, text, date, date), public.eum_delete_notice(uuid),
  public.eum_send_video(int, text, text, int, text), public.eum_list_videos(), public.eum_stop_video(uuid),
  public.eum_board_settings(), public.eum_set_theme(int, text), public.eum_set_grade(int),
  public.eum_list_timetables(), public.eum_save_timetables(jsonb)
  from public, anon, authenticated;
grant execute on function public.eum_board(int, text), public.eum_board_tt(int, int) to anon, authenticated;
grant execute on function
  public.eum_list_notices(), public.eum_add_notice(int, text, text, date, date), public.eum_delete_notice(uuid),
  public.eum_send_video(int, text, text, int, text), public.eum_list_videos(), public.eum_stop_video(uuid),
  public.eum_board_settings(), public.eum_set_theme(int, text), public.eum_set_grade(int),
  public.eum_list_timetables(), public.eum_save_timetables(jsonb)
  to authenticated;
