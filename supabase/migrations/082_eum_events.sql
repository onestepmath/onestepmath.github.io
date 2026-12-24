-- 이음: 학교 일정 · 입시 안내. 081 다음. 새 것만 더하고 eum_board 를 고쳐 씀, 여러 번 실행해도 안전.
-- 표는 직접 권한 없음(RLS 켜고 정책 없음). 읽기·쓰기는 아래 함수로만.
-- 수학앱의 events(072) · teachers 표는 건드리지 않음.
-- 고치는 권한은 원본 규칙:
--   일정: 부장·관리자는 전체(0)와 모든 반, 담임은 자기 반 (078 eum_can_edit), 교사는 보기만
--   입시 안내: 부장·관리자는 모두, 담임은 올리기 + 자기가 올린 것만 고치기·지우기, 교사는 보기만

create table if not exists public.eum_events (
  id         uuid primary key default gen_random_uuid(),
  start_date date not null,
  end_date   date not null,
  ban        int  not null check (ban between 0 and 10),          -- 0 = 전체
  category   text not null default '' check (category in ('', '학사', '시험', '행사', '기타')),
  body       text not null check (char_length(body) between 1 and 100),
  author     text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  check (end_date >= start_date and end_date - start_date <= 100)
);
create index if not exists eum_events_end on public.eum_events (end_date);

create table if not exists public.eum_admissions (
  id         uuid primary key default gen_random_uuid(),
  category   text not null check (category in ('일정', '설명회', '자료', '기타')),
  title      text not null check (char_length(title) between 1 and 60),
  body       text not null default '' check (char_length(body) <= 1000),
  start_date date,
  end_date   date,                                                 -- 하루짜리는 비움
  tentative  boolean not null default false,
  link       text not null default '' check (char_length(link) <= 500),
  author     text not null default '',
  owner      text not null default '',                             -- 올린 교사 계정. 밖으로 내보내지 않음
  created_at timestamptz not null default clock_timestamp(),
  check (end_date is null or (start_date is not null and end_date > start_date and end_date - start_date <= 200))
);

alter table public.eum_events     enable row level security;
alter table public.eum_admissions enable row level security;
revoke all on public.eum_events, public.eum_admissions from anon, authenticated;

-- ── 안에서만 쓰는 도우미 ──
create or replace function public.eum_my_email()
returns text language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- 한 줄 글: 조절 문자를 빼고 빈칸을 하나로
create or replace function public.eum_clean_line(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\x01-\x1F\x7F\u200B-\u200F\u202A-\u202E]', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- 일정 한 건 검사 (권한 포함). 틀리면 예외
create or replace function public.eum_check_event(p_date date, p_end date, p_ban int, p_cat text, p_text text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_ban is null or p_ban < 0 or p_ban > 10 then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상의 일정을 넣을 권한이 없습니다.'; end if;
  if p_cat is null or p_cat not in ('', '학사', '시험', '행사', '기타') then raise exception '분류를 다시 선택해 주세요.'; end if;
  if p_date is null or p_end is null or p_date < date '2000-01-01' or p_end > date '2100-12-31' then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
  if p_end < p_date then raise exception '끝나는 날은 시작일보다 빠를 수 없습니다.'; end if;
  if p_end - p_date > 100 then raise exception '기간은 100일 이하로 넣어 주세요.'; end if;
  if char_length(coalesce(p_text, '')) < 1 or char_length(p_text) > 100 then raise exception '내용은 1자 이상 100자 이하로 입력해 주세요.'; end if;
end;
$$;

-- 입시 안내 한 건을 검사해 정리한 값으로. p: {category,title,text,date,end,tentative,link}
create or replace function public.eum_admission_row(p jsonb)
returns public.eum_admissions language plpgsql stable set search_path = public as $$
declare r public.eum_admissions; v_date text; v_end text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  r.category := p ->> 'category';
  if r.category is null or r.category not in ('일정', '설명회', '자료', '기타') then raise exception '분류를 다시 선택해 주세요.'; end if;
  r.title := public.eum_clean_line(p ->> 'title');
  if char_length(r.title) < 1 or char_length(r.title) > 60 then raise exception '제목은 1자 이상 60자 이하로 입력해 주세요.'; end if;
  r.body := btrim(regexp_replace(regexp_replace(coalesce(p ->> 'text', ''), '\r\n?', E'\n', 'g'),
                                 '[\x01-\x09\x0B-\x1F\x7F\u200B-\u200F\u202A-\u202E]', ' ', 'g'), E' \n');
  if char_length(r.body) > 1000 then raise exception '내용은 1000자 이하로 입력해 주세요.'; end if;
  v_date := btrim(coalesce(p ->> 'date', ''));
  v_end := btrim(coalesce(p ->> 'end', ''));
  if v_date <> '' then
    if v_date !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
    r.start_date := v_date::date;   -- 없는 날짜는 여기서 오류
  end if;
  if v_end <> '' then
    if v_end !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or r.start_date is null or v_end::date < r.start_date then
      raise exception '끝나는 날은 날짜와 같거나 뒤여야 합니다.';
    end if;
    if v_end::date - r.start_date > 200 then raise exception '기간은 200일 이하로 넣어 주세요.'; end if;
    if v_end::date > r.start_date then r.end_date := v_end::date; end if;
  end if;
  r.tentative := coalesce(p ->> 'tentative', '') = 'true';
  r.link := btrim(coalesce(p ->> 'link', ''));
  if r.link <> '' and (char_length(r.link) > 500 or r.link !~* '^https?://[^/?#@\s<>"''`\\]+([/?#][^\s<>"''`\\]*)?$') then
    raise exception '링크는 http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다.';
  end if;
  return r;
end;
$$;

-- 올릴 수 있는가: 부장 · 관리자 · 담임
create or replace function public.eum_can_add_admission()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.eum_role() in ('관리자', '부장', '담임'), false);
$$;

-- ── 교사: 일정 ──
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
    into v_list from eum_events where end_date >= v_from;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_list);
end;
$$;

-- p_id 가 비면 새로, 있으면 고침 (고칠 때는 원래 대상의 권한도 있어야 함)
create or replace function public.eum_save_event(p_id uuid, p_date date, p_end date, p_ban int, p_cat text, p_text text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_text text := public.eum_clean_line(p_text); v_end date := coalesce(p_end, p_date); v_old int; v_id uuid;
begin
  perform public.eum_check_event(p_date, v_end, p_ban, p_cat, v_text);
  if p_id is null then
    insert into eum_events (start_date, end_date, ban, category, body, author)
      values (p_date, v_end, p_ban, p_cat, v_text, coalesce(public.eum_my_name(), ''))
      returning id into v_id;
    return v_id;
  end if;
  select ban into v_old from eum_events where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit(v_old) then raise exception '이 일정을 고칠 권한이 없습니다.'; end if;
  update eum_events set start_date = p_date, end_date = v_end, ban = p_ban, category = p_cat, body = v_text where id = p_id;
  return p_id;
end;
$$;

create or replace function public.eum_delete_event(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select ban into v_ban from eum_events where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit(v_ban) then raise exception '이 일정을 삭제할 권한이 없습니다.'; end if;
  delete from eum_events where id = p_id;
end;
$$;

-- 여러 줄 붙여넣기. p_items: [{date,end,ban,category,text}] (화면이 줄을 읽어 보냄, 여기서 다시 검사)
-- 하나라도 틀리면 아무것도 저장하지 않음. 날짜 · 대상 · 내용이 같은 것은 건너뜀.
create or replace function public.eum_add_events(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; v_date date; v_end date; v_ban int; v_cat text; v_text text; v_added int := 0; v_skipped int := 0;
  v_name text := coalesce(public.eum_my_name(), '');
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception '일정을 한 줄에 하나씩 적어 주세요.'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception '한 번에 100줄까지 넣을 수 있습니다. 나눠서 넣어 주세요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_events'));
  for x in select value from jsonb_array_elements(p_items) loop
    if coalesce(x ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(x ->> 'end', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(x ->> 'ban', '') !~ '^[0-9]{1,2}$' then
      raise exception '입력 값이 올바르지 않습니다.';
    end if;
    v_date := (x ->> 'date')::date; v_end := (x ->> 'end')::date; v_ban := (x ->> 'ban')::int;
    v_cat := coalesce(x ->> 'category', ''); v_text := public.eum_clean_line(x ->> 'text');
    perform public.eum_check_event(v_date, v_end, v_ban, v_cat, v_text);
    if exists (select 1 from eum_events where start_date = v_date and end_date = v_end and ban = v_ban and body = v_text) then
      v_skipped := v_skipped + 1;
    else
      insert into eum_events (start_date, end_date, ban, category, body, author) values (v_date, v_end, v_ban, v_cat, v_text, v_name);
      v_added := v_added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- ── 교사: 입시 안내 ──
create or replace function public.eum_list_admissions()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_add boolean := public.eum_can_add_admission();
  v_me text := public.eum_my_email(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link, 'author', author,
      'canEdit', v_head or (v_add and owner = v_me)) order by created_at desc, id), '[]')
    into v_list from eum_admissions;
  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'canAdd', v_add, 'canDefaults', v_head, 'items', v_list);
end;
$$;

-- p.id 가 비면 새로, 있으면 고침
create or replace function public.eum_save_admission(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.eum_admissions; v_id uuid; v_owner text;
begin
  if not public.eum_can_add_admission() then raise exception '부장과 담임만 할 수 있습니다.'; end if;
  r := public.eum_admission_row(p);
  if coalesce(p ->> 'id', '') = '' then
    insert into eum_admissions (category, title, body, start_date, end_date, tentative, link, author, owner)
      values (r.category, r.title, r.body, r.start_date, r.end_date, r.tentative, r.link,
              coalesce(public.eum_my_name(), ''), public.eum_my_email())
      returning id into v_id;
    return v_id;
  end if;
  v_id := (p ->> 'id')::uuid;
  select owner into v_owner from eum_admissions where id = v_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_is_head() and v_owner <> public.eum_my_email() then raise exception '내가 올린 안내만 고칠 수 있습니다.'; end if;
  update eum_admissions set category = r.category, title = r.title, body = r.body, start_date = r.start_date,
    end_date = r.end_date, tentative = r.tentative, link = r.link where id = v_id;
  return v_id;
end;
$$;

create or replace function public.eum_delete_admission(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner text;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select owner into v_owner from eum_admissions where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not (public.eum_is_head() or (public.eum_can_add_admission() and v_owner = public.eum_my_email())) then
    raise exception '내가 올린 안내만 삭제할 수 있습니다.';
  end if;
  delete from eum_admissions where id = p_id;
end;
$$;

-- 엑셀 올리기. 하나라도 틀리면 아무것도 저장하지 않음. 제목(빈칸 무시)과 날짜가 같은 것은 건너뜀.
create or replace function public.eum_add_admissions(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; r public.eum_admissions; v_added int := 0; v_skipped int := 0;
  v_name text := coalesce(public.eum_my_name(), ''); v_me text := public.eum_my_email();
begin
  if not public.eum_can_add_admission() then raise exception '부장과 담임만 할 수 있습니다.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception '넣을 일정이 없습니다.'; end if;
  if jsonb_array_length(p_items) > 300 then raise exception '한 번에 300줄까지 넣을 수 있습니다. 파일을 나눠 주세요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_admissions'));
  for x in select value from jsonb_array_elements(p_items) loop
    r := public.eum_admission_row(x);
    if r.start_date is null then raise exception '시작일 칸이 비어 있습니다.'; end if;
    if exists (select 1 from eum_admissions a where regexp_replace(a.title, '\s', '', 'g') = regexp_replace(r.title, '\s', '', 'g')
               and a.start_date = r.start_date) then
      v_skipped := v_skipped + 1;
    else
      insert into eum_admissions (category, title, body, start_date, end_date, tentative, link, author, owner)
        values (r.category, r.title, r.body, r.start_date, r.end_date, r.tentative, r.link, v_name, v_me);
      v_added := v_added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- 2028 대입 기본 일정 (부장·관리자). 같은 제목이 두 달 안의 날짜로 있으면 건너뜀. 확인 못 한 날짜는 예정.
create or replace function public.eum_add_admission_defaults()
returns jsonb language plpgsql security definer set search_path = public as $$
declare d record; v_added int := 0; v_skipped int := 0;
  v_name text := coalesce(public.eum_my_name(), ''); v_me text := public.eum_my_email();
begin
  if not public.eum_is_head() then raise exception '부장이나 관리자만 할 수 있습니다.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_admissions'));
  for d in select * from (values
    ('2027-03-24', '', '3월 학력평가', '고3 첫 전국연합학력평가', true),
    ('2027-05-11', '', '5월 학력평가', '전국연합학력평가', true),
    ('2027-05-31', '', '수시 모집요강 발표', E'대학별 누리집에서 확인\n전형 · 최저 기준 · 제출 서류 살펴보기', true),
    ('2027-06-03', '', '6월 모의평가', '평가원 시행', true),
    ('2027-07-08', '', '7월 학력평가', '전국연합학력평가', true),
    ('2027-08-25', '', '9월 모의평가', '평가원 시행 · 올해는 8월 예정', true),
    ('2027-08-31', '', '학생부 작성 기준일', '수시에 반영되는 학생부 마감', true),
    ('2027-09-20', '2027-09-23', '수시 원서접수', E'대학마다 이 가운데 3일 이상\n대학별 마감 시각 꼭 확인', false),
    ('2027-09-24', '2027-12-20', '수시 전형 기간', E'면접 · 논술 · 실기\n대학별 날짜가 겹치는지 확인', false),
    ('2027-10-19', '', '10월 학력평가', '전국연합학력평가', true),
    ('2027-11-18', '', '수능', E'08:10까지 입실\n통합사회 · 통합과학 모두 응시', false),
    ('2027-12-10', '', '수능 성적 통지', '수시 최저 기준 충족 확인', false),
    ('2027-12-21', '', '수시 합격자 발표', '대학별 발표일이 다름', false),
    ('2027-12-22', '2027-12-24', '수시 합격자 등록', '등록 기간 3일', false),
    ('2027-12-26', '2027-12-30', '수시 충원 발표', E'마지막 날 18시까지\n등록 12월 31일까지', false),
    ('2028-01-03', '2028-01-06', '정시 원서접수', '대학마다 이 가운데 3일 이상', false),
    ('2028-02-10', '', '정시 합격자 발표', '등록 2월 11일 ~ 14일', false)
  ) as t(d1, d2, title, body, tent) loop
    if exists (select 1 from eum_admissions a where regexp_replace(a.title, '\s', '', 'g') = regexp_replace(d.title, '\s', '', 'g')
               and a.start_date is not null and abs(a.start_date - d.d1::date) <= 60) then
      v_skipped := v_skipped + 1;
    else
      insert into eum_admissions (category, title, body, start_date, end_date, tentative, author, owner)
        values ('일정', d.title, d.body, d.d1::date, nullif(d.d2, '')::date, d.tent, v_name, v_me);
      v_added := v_added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- ── 학생 (로그인 없이 부름, 080 과 같은 확인) ── 공통 + 자기 반 일정, 입시 안내 전부. 작성자는 보내지 않음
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
    where ban in (0, v_ban) and end_date >= make_date((extract(year from v_today - interval '2 months'))::int, 3, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link) order by created_at desc, id), '[]')
    into v_adm from eum_admissions;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_events, 'admissions', v_adm);
end;
$$;

-- ── 칠판 (081 의 eum_board 에 school · adm 만 채움. 나머지 값 · {"same":true} 는 그대로) ──
create or replace function public.eum_board(p_ban int, p_ver text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.eum_today();
  v_notice jsonb; v_closing jsonb; v_video jsonb; v_nums jsonb; v_ttv text; v_out jsonb; v_ver text;
  v_school jsonb; v_adm jsonb;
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

-- ── 함수 권한 ──
revoke all on function
  public.eum_my_email(), public.eum_clean_line(text), public.eum_check_event(date, date, int, text, text),
  public.eum_admission_row(jsonb), public.eum_can_add_admission(),
  public.eum_list_events(), public.eum_save_event(uuid, date, date, int, text, text), public.eum_delete_event(uuid),
  public.eum_add_events(jsonb),
  public.eum_list_admissions(), public.eum_save_admission(jsonb), public.eum_delete_admission(uuid),
  public.eum_add_admissions(jsonb), public.eum_add_admission_defaults(),
  public.eum_student_schedule(text, text, text), public.eum_board(int, text)
  from public, anon, authenticated;
grant execute on function public.eum_board(int, text), public.eum_student_schedule(text, text, text) to anon, authenticated;
grant execute on function
  public.eum_list_events(), public.eum_save_event(uuid, date, date, int, text, text), public.eum_delete_event(uuid),
  public.eum_add_events(jsonb),
  public.eum_list_admissions(), public.eum_save_admission(jsonb), public.eum_delete_admission(uuid),
  public.eum_add_admissions(jsonb), public.eum_add_admission_defaults()
  to authenticated;
