-- 106: 이음 '상담 예약' (담임 > 상담, 학생 화면 > 상담). 100 · 105 다음. 여러 번 실행해도 안전.
-- 표는 직접 접근 없음 → 함수로만. 상담 내용 · 메모는 저장하지 않음 (시간과 학번뿐).
-- 교사: 담임 = 자기 반, 부장 · 관리자 = 모든 반 (eum_can_edit). 대리 지정은 상담에 적용하지 않음.
-- 학생: eum_student_verify(학번, 이름, 비밀번호). 자기 반의 앞으로 빈 시간만 보고, 다른 학생 이름은 주지 않음.
-- 다가오는 예약은 학생마다 하나. 선생님이 정한 시간(by_teacher)은 학생이 못 바꿈.
-- 예약을 바꾸는 함수는 모두 반마다 잠금(advisory lock)을 잡아, 같은 칸을 동시에 눌러도 한 명만 됨.
-- 상담 시간을 열면 그 반 공지에 '상담 신청 받아요' 한 줄이 저절로 생김 (칠판 · 학생 화면 · 알림 > 공지). 반마다 하나.
-- 전자칠판(로그인 없음): 그 반의 앞으로 빈 시간을 보고 학번만으로 신청. 신청만 되고 취소 · 옮기기는 안 됨. 이름 · 학번 · 예약은 내보내지 않음.
-- 학생 함수의 거절: 로그인 문제는 {"error"}(화면이 로그아웃), 예약 문제는 {"ok":false,"message"}.

create table if not exists public.eum_counsel (
  id         bigint generated always as identity primary key,
  ban        int not null check (ban between 1 and 20),
  day        date not null,
  start_min  int not null check (start_min between 0 and 1439),   -- 0시부터 몇 분 (한국 시각)
  minutes    int not null check (minutes between 5 and 120),
  student_no text,                                                -- null = 빈 시간
  by_teacher boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  unique (ban, day, start_min)
);
alter table public.eum_counsel enable row level security;
revoke all on public.eum_counsel from public, anon, authenticated;
create index if not exists eum_counsel_student on public.eum_counsel (student_no) where student_no is not null;

-- 상담 자동 공지 표시. 선생님이 쓴 공지는 ''
alter table public.eum_notices add column if not exists auto text not null default '';
create unique index if not exists eum_notices_counsel on public.eum_notices (ban) where auto = 'counsel';
-- 선생님이 자동 공지의 글 · 날짜를 고치면 그때부터 선생님 글 (다음에 열 때 덮어쓰거나 지우지 않음)
create or replace function public.eum_notice_unauto()
returns trigger language plpgsql set search_path = public as $$
begin
  new.auto := '';
  return new;
end $$;
drop trigger if exists eum_notice_unauto on public.eum_notices;
create trigger eum_notice_unauto before update of body, start_date, end_date, image on public.eum_notices for each row
  when (old.auto <> '' and ((new.body, new.start_date, new.end_date) is distinct from (old.body, old.start_date, old.end_date)
        or (new.image <> '' and new.image is distinct from old.image)))
  execute function public.eum_notice_unauto();

-- ── 안에서만 쓰는 함수 ──
create or replace function public.eum_counsel_lock(p_ban int)
returns void language sql security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('eum_counsel'), p_ban);
$$;
create or replace function public.eum_counsel_now()
returns timestamp language sql stable set search_path = public as $$
  select now() at time zone 'Asia/Seoul';
$$;
-- 아직 시작 전인가
create or replace function public.eum_counsel_ahead(p_day date, p_start int)
returns boolean language sql stable set search_path = public as $$
  select p_day::timestamp + make_interval(mins => p_start) > public.eum_counsel_now();
$$;
create or replace function public.eum_counsel_time(p_start int)
returns text language sql immutable set search_path = public as $$
  select lpad((p_start / 60)::text, 2, '0') || ':' || lpad((p_start % 60)::text, 2, '0');
$$;
create or replace function public.eum_counsel_can(p_ban int)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_ban between 1 and public.eum_classes()
    and public.eum_role() in ('관리자', '부장', '담임') and public.eum_can_edit(p_ban), false);
$$;
create or replace function public.eum_counsel_json(s public.eum_counsel)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', s.id, 'day', to_char(s.day, 'YYYY-MM-DD'), 'time', public.eum_counsel_time(s.start_min), 'minutes', s.minutes);
$$;

-- 그 반의 상담 자동 공지를 앞으로 남은 시간에 맞춰 새로 씀. 남은 시간이 없으면 지움. 마지막 상담 날까지만 보임.
-- p_new = 새로 열 때(없으면 만듦). 아니면 이미 있는 것만 고침. 부르는 쪽이 반 잠금을 잡은 뒤에 부름
create or replace function public.eum_counsel_notice(p_ban int, p_new boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_from date; v_to date; v_start date; v_span text; v_had boolean;
begin
  delete from eum_notices where ban = p_ban and auto = 'counsel' returning start_date into v_start;
  v_had := found;
  if not v_had and not p_new then return; end if;
  select min(day), max(day) into v_from, v_to from eum_counsel where ban = p_ban and student_no is null and public.eum_counsel_ahead(day, start_min);
  if v_from is null then return; end if;
  v_span := to_char(v_from, 'FMMM/FMDD') || case when v_to > v_from then '~' || to_char(v_to, 'FMMM/FMDD') else '' end;
  insert into eum_notices (ban, kind, body, start_date, end_date, author, auto)
    values (p_ban, '공지', '상담 신청 받아요 | ' || v_span || ' · 칠판의 [상담 신청] 또는 이음 앱에서',
      case when p_new then public.eum_today() else least(v_start, v_to) end, v_to, coalesce(public.eum_my_name(), ''), 'counsel');
end $$;

-- 명단에서 빠지거나 이름이 바뀌면(새 학년) 예약을 비움. 반을 옮기면 옛 반의 앞으로 예약을 비움
create or replace function public.eum_roster_drop_counsel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update eum_counsel set student_no = null, by_teacher = false where student_no = old.student_no;
  elsif new.student_no <> old.student_no
     or regexp_replace(new.student_name, '\s', '', 'g') <> regexp_replace(old.student_name, '\s', '', 'g') then
    update eum_counsel set student_no = null, by_teacher = false where student_no in (old.student_no, new.student_no);
  elsif new.ban is distinct from old.ban then
    update eum_counsel set student_no = null, by_teacher = false
     where student_no = old.student_no and ban is distinct from new.ban and public.eum_counsel_ahead(day, start_min);
  end if;
  return null;
end $$;
drop trigger if exists eum_roster_drop_counsel on public.eum_roster;
create trigger eum_roster_drop_counsel after delete or update of student_no, student_name, ban on public.eum_roster
  for each row execute function public.eum_roster_drop_counsel();

-- ── 교사 ──
-- 그 반의 오늘부터의 시간 + 명단
create or replace function public.eum_counsel_list(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_counsel_can(p_ban) then raise exception '이 반의 상담은 볼 수 없어요.'; end if;
  return jsonb_build_object(
    'now', to_char(public.eum_counsel_now(), 'YYYY-MM-DD HH24:MI'),
    'slots', coalesce((select jsonb_agg(public.eum_counsel_json(s) || jsonb_build_object('no', s.student_no, 'name', r.student_name, 'by_teacher', s.by_teacher) order by s.day, s.start_min)
      from eum_counsel s left join eum_roster r on r.student_no = s.student_no
      where s.ban = p_ban and s.day >= public.eum_counsel_now()::date), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('no', student_no, 'name', student_name) order by student_no) from eum_roster where ban = p_ban), '[]'::jsonb));
end $$;

-- 한꺼번에 열기: 기간 · 요일(0=일 … 6=토) · 시작~끝 · 한 명당 분. 지난 시각 · 겹치는 시간은 건너뜀. 만든 수를 돌려줌
create or replace function public.eum_counsel_open(p_ban int, p_from date, p_to date, p_dows int[], p_start text, p_end text, p_minutes int)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_a int; v_z int; v_t int; v_day date; v_n int := 0;
begin
  if not public.eum_counsel_can(p_ban) then raise exception '이 반의 상담 시간은 열 수 없어요.'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception '시작일과 끝나는 날을 확인해 주세요.'; end if;
  if p_from < public.eum_counsel_now()::date then raise exception '오늘부터 열 수 있어요.'; end if;
  if p_to - p_from > 92 then raise exception '한 번에 석 달까지 열 수 있어요.'; end if;
  if coalesce(cardinality(p_dows), 0) = 0 then raise exception '요일을 골라 주세요.'; end if;
  if coalesce(p_start, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_end, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception '시작 시각과 끝 시각을 넣어 주세요.';
  end if;
  if p_minutes is null or p_minutes not between 5 and 120 then raise exception '한 명당 시간은 5~120분이에요.'; end if;
  v_a := split_part(p_start, ':', 1)::int * 60 + split_part(p_start, ':', 2)::int;
  v_z := split_part(p_end, ':', 1)::int * 60 + split_part(p_end, ':', 2)::int;
  if v_a + p_minutes > v_z then raise exception '시작 · 끝 시각 사이에 한 명이 들어갈 수 없어요.'; end if;
  perform public.eum_counsel_lock(p_ban);
  for v_day in select d::date from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d loop
    continue when not (extract(dow from v_day)::int = any (p_dows));
    v_t := v_a;
    while v_t + p_minutes <= v_z loop
      if public.eum_counsel_ahead(v_day, v_t) and not exists (select 1 from eum_counsel
          where ban = p_ban and day = v_day and start_min < v_t + p_minutes and v_t < start_min + minutes) then
        insert into eum_counsel (ban, day, start_min, minutes, updated_by) values (p_ban, v_day, v_t, p_minutes, v_email);
        v_n := v_n + 1;
        if v_n > 600 then raise exception '한 번에 600칸까지 열 수 있어요. 기간을 나눠 주세요.'; end if;
      end if;
      v_t := v_t + p_minutes;
    end loop;
  end loop;
  perform public.eum_counsel_notice(p_ban, true);
  return v_n;
end $$;

-- 빈 시간에 학생 지정. p_move = 이미 다른 예약이 있으면 옮김
create or replace function public.eum_counsel_assign(p_id bigint, p_no text, p_move boolean)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_counsel%rowtype; v_old public.eum_counsel%rowtype; v_ban int; v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select ban into v_ban from eum_counsel where id = p_id;
  if not public.eum_counsel_can(v_ban) then raise exception '이 상담 시간은 바꿀 수 없어요. 새로고침해 주세요.'; end if;
  perform public.eum_counsel_lock(v_ban);
  select * into s from eum_counsel where id = p_id for update;
  if not found then raise exception '없어진 시간이에요. 새로고침해 주세요.'; end if;
  if s.student_no is not null then raise exception '이미 예약된 시간이에요. 새로고침해 주세요.'; end if;
  if not public.eum_counsel_ahead(s.day, s.start_min) then raise exception '지난 시간이에요.'; end if;
  if not exists (select 1 from eum_roster where student_no = p_no and ban = v_ban) then raise exception '우리 반 학생을 골라 주세요.'; end if;
  select * into v_old from eum_counsel where student_no = p_no and public.eum_counsel_ahead(day, start_min) limit 1;
  if found then
    if not coalesce(p_move, false) then raise exception '이 학생은 이미 예약이 있어요. 새로고침해 주세요.'; end if;
    update eum_counsel set student_no = null, by_teacher = false, updated_by = v_email, updated_at = now()
     where student_no = p_no and public.eum_counsel_ahead(day, start_min);
  end if;
  update eum_counsel set student_no = p_no, by_teacher = true, updated_by = v_email, updated_at = now() where id = p_id;
end $$;

-- 예약 취소 (시간은 빈 시간으로 남음)
create or replace function public.eum_counsel_release(p_id bigint, p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  select ban into v_ban from eum_counsel where id = p_id;
  if not public.eum_counsel_can(v_ban) then raise exception '이 상담 시간은 바꿀 수 없어요. 새로고침해 주세요.'; end if;
  perform public.eum_counsel_lock(v_ban);
  update eum_counsel set student_no = null, by_teacher = false, updated_by = lower(auth.jwt() ->> 'email'), updated_at = now() where id = p_id and student_no = p_no;
  if not found then raise exception '그 사이에 예약이 바뀌었어요. 새로고침해 주세요.'; end if;
end $$;

-- 빈 시간 하나 지우기
create or replace function public.eum_counsel_remove(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  select ban into v_ban from eum_counsel where id = p_id;
  if not public.eum_counsel_can(v_ban) then raise exception '이 상담 시간은 지울 수 없어요. 새로고침해 주세요.'; end if;
  perform public.eum_counsel_lock(v_ban);
  delete from eum_counsel where id = p_id and student_no is null;
  if not found then raise exception '그 사이에 예약된 시간이에요. 새로고침해 주세요.'; end if;
  perform public.eum_counsel_notice(v_ban, false);
end $$;

-- 기간 안의 남은 빈 시간 모두 지우기 (예약된 칸은 그대로). 지운 수
create or replace function public.eum_counsel_clear(p_ban int, p_from date, p_to date)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not public.eum_counsel_can(p_ban) then raise exception '이 반의 상담 시간은 지울 수 없어요.'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception '시작일과 끝나는 날을 확인해 주세요.'; end if;
  perform public.eum_counsel_lock(p_ban);
  delete from eum_counsel where ban = p_ban and day between greatest(p_from, public.eum_counsel_now()::date) and p_to and student_no is null;
  get diagnostics v_n = row_count;
  perform public.eum_counsel_notice(p_ban, false);
  return v_n;
end $$;

-- 일정 [오늘]: 내 담당 반의 오늘 예약 (담당 반이 없으면 빈 목록)
create or replace function public.eum_counsel_today()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ban int;
begin
  select ban into v_ban from eum_staff where active and email = lower(coalesce(auth.jwt() ->> 'email', ''));
  if not public.eum_counsel_can(v_ban) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('time', public.eum_counsel_time(s.start_min), 'no', s.student_no, 'name', r.student_name) order by s.start_min)
    from eum_counsel s join eum_roster r on r.student_no = s.student_no
    where s.ban = v_ban and s.day = public.eum_counsel_now()::date), '[]'::jsonb);
end $$;

-- ── 학생 (로그인 없이 부름) ──
-- {"slots": 자기 반의 앞으로 빈 시간, "mine": 내 다가오는 예약 | null}
create or replace function public.eum_student_counsel(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_no text := trim(coalesce(p_no, '')); v_ban int;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no;
  if v_ban > public.eum_classes() then v_ban := null; end if;
  return jsonb_build_object(
    'slots', coalesce((select jsonb_agg(public.eum_counsel_json(s) order by s.day, s.start_min) from eum_counsel s
      where s.ban = v_ban and s.student_no is null and public.eum_counsel_ahead(s.day, s.start_min)), '[]'::jsonb),
    'mine', (select public.eum_counsel_json(s) || jsonb_build_object('by_teacher', s.by_teacher) from eum_counsel s
      where s.student_no = v_no and s.ban = v_ban and public.eum_counsel_ahead(s.day, s.start_min)
      order by s.day, s.start_min limit 1));
end $$;

-- 신청 (이미 내가 신청한 예약이 있으면 옮김)
create or replace function public.eum_student_counsel_book(p_no text, p_name text, p_pin text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_no text := trim(coalesce(p_no, '')); v_ban int; s public.eum_counsel%rowtype;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no for share;
  if v_ban is null or v_ban > public.eum_classes() then return jsonb_build_object('ok', false, 'message', '지금은 신청할 수 없어요.'); end if;
  perform public.eum_counsel_lock(v_ban);
  if exists (select 1 from eum_counsel where student_no = v_no and by_teacher and public.eum_counsel_ahead(day, start_min)) then
    return jsonb_build_object('ok', false, 'message', '선생님이 정한 시간이 있어요. 바꾸려면 담임 선생님께 말씀해 주세요.');
  end if;
  select * into s from eum_counsel where id = p_id and ban = v_ban for update;
  if not found or not public.eum_counsel_ahead(s.day, s.start_min) then
    return jsonb_build_object('ok', false, 'message', '신청할 수 없는 시간이에요. 다른 시간을 골라 주세요.');
  end if;
  if s.student_no = v_no then return jsonb_build_object('ok', true); end if;
  if s.student_no is not null then return jsonb_build_object('ok', false, 'message', '방금 다른 친구가 신청했어요. 다른 시간을 골라 주세요.'); end if;
  update eum_counsel set student_no = null, by_teacher = false, updated_by = null, updated_at = now()
   where student_no = v_no and public.eum_counsel_ahead(day, start_min);
  update eum_counsel set student_no = v_no, by_teacher = false, updated_by = null, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.eum_student_counsel_cancel(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_no text := trim(coalesce(p_no, '')); v_ban int;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no;
  if v_ban is null then return jsonb_build_object('ok', true); end if;
  perform public.eum_counsel_lock(v_ban);
  if exists (select 1 from eum_counsel where student_no = v_no and by_teacher and public.eum_counsel_ahead(day, start_min)) then
    return jsonb_build_object('ok', false, 'message', '선생님이 정한 시간은 취소할 수 없어요. 담임 선생님께 말씀해 주세요.');
  end if;
  update eum_counsel set student_no = null, updated_by = null, updated_at = now()
   where student_no = v_no and public.eum_counsel_ahead(day, start_min);
  return jsonb_build_object('ok', true);
end $$;

-- ── 전자칠판 (로그인 없이 부름) ──
-- 그 반의 앞으로 빈 시간만
create or replace function public.eum_board_counsel(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;
  return jsonb_build_object('ok', true, 'slots', coalesce((select jsonb_agg(public.eum_counsel_json(s) order by s.day, s.start_min)
    from eum_counsel s where s.ban = p_ban and s.student_no is null and public.eum_counsel_ahead(s.day, s.start_min)), '[]'::jsonb));
end $$;

-- 학번으로 신청. 신청만 됨. retry = 다른 시간을 고르면 되는 거절
create or replace function public.eum_board_counsel_book(p_ban int, p_no text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_no text := trim(coalesce(p_no, '')); v_ban int; s public.eum_counsel%rowtype;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;
  select ban into v_ban from eum_roster where student_no = v_no for share;
  if v_ban is distinct from p_ban then
    return jsonb_build_object('ok', false, 'message', '우리 반 학번이 아니에요. 학번 5자리를 확인해 주세요.');
  end if;
  perform public.eum_counsel_lock(p_ban);
  select * into s from eum_counsel where id = p_id and ban = p_ban for update;
  if not found or not public.eum_counsel_ahead(s.day, s.start_min) then
    return jsonb_build_object('ok', false, 'retry', true, 'message', '신청할 수 없는 시간이에요. 다른 시간을 골라 주세요.');
  end if;
  if s.student_no is not null then
    return jsonb_build_object('ok', false, 'retry', true, 'message', '방금 다른 친구가 신청했어요. 다른 시간을 골라 주세요.');
  end if;
  if exists (select 1 from eum_counsel where student_no = v_no and public.eum_counsel_ahead(day, start_min)) then
    return jsonb_build_object('ok', false, 'message', '이미 신청한 상담이 있어요. 확인 · 변경은 이음 앱이나 담임 선생님께');
  end if;
  update eum_counsel set student_no = v_no, by_teacher = false, updated_by = '칠판', updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ── 실행 권한 ──
revoke all on function public.eum_counsel_lock(int), public.eum_counsel_now(), public.eum_counsel_ahead(date, int), public.eum_counsel_time(int),
  public.eum_counsel_can(int), public.eum_counsel_json(public.eum_counsel), public.eum_roster_drop_counsel(),
  public.eum_counsel_notice(int, boolean), public.eum_notice_unauto() from public, anon, authenticated;
revoke all on function public.eum_board_counsel(int), public.eum_board_counsel_book(int, text, bigint) from public;
grant execute on function public.eum_board_counsel(int), public.eum_board_counsel_book(int, text, bigint) to anon, authenticated;
revoke all on function public.eum_counsel_list(int), public.eum_counsel_open(int, date, date, int[], text, text, int), public.eum_counsel_assign(bigint, text, boolean),
  public.eum_counsel_release(bigint, text), public.eum_counsel_remove(bigint), public.eum_counsel_clear(int, date, date), public.eum_counsel_today() from public, anon;
grant execute on function public.eum_counsel_list(int), public.eum_counsel_open(int, date, date, int[], text, text, int), public.eum_counsel_assign(bigint, text, boolean),
  public.eum_counsel_release(bigint, text), public.eum_counsel_remove(bigint), public.eum_counsel_clear(int, date, date), public.eum_counsel_today() to authenticated;
revoke all on function public.eum_student_counsel(text, text, text), public.eum_student_counsel_book(text, text, text, bigint),
  public.eum_student_counsel_cancel(text, text, text) from public;
grant execute on function public.eum_student_counsel(text, text, text), public.eum_student_counsel_book(text, text, text, bigint),
  public.eum_student_counsel_cancel(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
