-- 108: 이음 '동아리 희망 조사 · 배정' (더보기 > 동아리, 학생 화면 > 신청 · 제출). 106 다음(107 은 수학앱이 씀). 여러 번 실행해도 안전.
-- 표는 직접 접근 없음 → 함수로만. 조사는 한 번에 하나. 상태: open(받는 중) → closed(배정 중) → done(확정, 학생에게 공개).
-- 교사(eum_club_can): 담임 · 부장 · 관리자가 모두 같은 일(조사 · 동아리 · 배정 · 대신 입력, 전체 반). 담임 한 명이 맡기 때문. 역할 '교사'는 모두 거절.
-- 조사 지우기만 만든 사람 · 부장 · 관리자. 여러 명이 고치므로 저장할 때 읽었던 rev 를 보내고, 다르면 거절.
-- 학생: eum_student_verify. 다른 학생 이름 · 인원 수는 주지 않음. 거절 형식은 106 과 같음: 로그인 문제 {"error"}, 조사 문제 {"ok":false,"message"}.
-- 바꾸는 함수는 모두 잠금(advisory lock) 하나로 줄 세우고, 잠금 안에서 조사 상태를 다시 읽음.
-- rev: 조사 · 동아리 · 배정 · 상태 · 마감 뒤 희망이 바뀔 때마다 1씩 올림.
-- 학생이 앱에 가입하지 않았으면: 설문 결과 파일로 채우기(eum_club_import) · 명단 엑셀로 넣기(eum_club_roster_import). 계정(eum_students)은 만들지 않음.
-- 파일은 브라우저에서만 읽고, 검사한 줄만 보냄. 서버가 다시 검증해 하나라도 어긋나면 전체 취소.

create table if not exists public.eum_club_surveys (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 40),
  fields     text[] not null check (cardinality(fields) between 2 and 20),
  picks      int not null check (picks between 1 and 3),
  due        date not null,                 -- 이 날 밤 12시까지 (한국 시각)
  state      text not null default 'open' check (state in ('open', 'closed', 'done')),
  rev        bigint not null default 0,
  created_by text,                          -- 만든 선생님 이메일 (지우기 권한. 화면에는 내보내지 않음)
  updated_by text,
  updated_at timestamptz not null default now()
);
create unique index if not exists eum_club_surveys_one on public.eum_club_surveys ((true));   -- 한 줄만

create table if not exists public.eum_club_picks (
  survey_id  bigint not null references public.eum_club_surveys (id) on delete cascade,
  student_no text not null,
  picks      text[] not null,               -- 순서 = 지망
  wish       text not null default '' check (char_length(wish) <= 100),
  source     text not null default 'app' check (source in ('app', 'teacher', 'form')),   -- 학생 앱 · 대신 입력 · 설문 결과
  updated_at timestamptz not null default now(),
  primary key (survey_id, student_no)
);

create table if not exists public.eum_clubs (
  id        bigint generated always as identity primary key,
  survey_id bigint not null references public.eum_club_surveys (id) on delete cascade,
  name      text not null check (char_length(name) between 1 and 30),
  field     text not null,
  cap       int not null check (cap between 1 and 100),
  teacher   text not null default '' check (char_length(teacher) <= 20),
  place     text not null default '' check (char_length(place) <= 30),
  unique (survey_id, name)
);

create table if not exists public.eum_club_members (
  survey_id  bigint not null references public.eum_club_surveys (id) on delete cascade,
  student_no text not null,
  club_id    bigint not null references public.eum_clubs (id) on delete cascade,
  fixed      boolean not null default false,   -- 손으로 넣은 학생: 자동 배정을 다시 돌려도 그대로
  primary key (survey_id, student_no)
);
create index if not exists eum_club_members_club on public.eum_club_members (club_id);

alter table public.eum_club_surveys enable row level security;
alter table public.eum_club_picks   enable row level security;
alter table public.eum_clubs        enable row level security;
alter table public.eum_club_members enable row level security;
revoke all on public.eum_club_surveys, public.eum_club_picks, public.eum_clubs, public.eum_club_members from public, anon, authenticated;

-- ── 안에서만 쓰는 함수 ──
create or replace function public.eum_club_lock()
returns void language sql security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('eum_club'), 0);
$$;

-- 동아리를 다룰 수 있는 교사
create or replace function public.eum_club_can()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.eum_role() in ('관리자', '부장', '담임'), false);
$$;

-- 바뀔 때마다: rev + 1, 마지막으로 고친 선생님 · 시각
create or replace function public.eum_club_touch(p_id bigint)
returns void language sql security definer set search_path = public as $$
  update eum_club_surveys set rev = rev + 1, updated_by = lower(coalesce(auth.jwt() ->> 'email', '')), updated_at = now() where id = p_id;
$$;

-- 명단에 있고 지금 쓰는 반인 학생
create or replace function public.eum_club_students()
returns table (student_no text, student_name text, ban int)
language sql stable security definer set search_path = public as $$
  select student_no, student_name, ban from eum_roster where ban <= public.eum_classes();
$$;

-- 지망 · 하고 싶은 활동 검사. 문제가 있으면 안내 문구, 없으면 null
create or replace function public.eum_club_pick_problem(s public.eum_club_surveys, p_picks text[], p_wish text)
returns text language plpgsql immutable set search_path = public as $$
begin
  if coalesce(cardinality(p_picks), 0) <> s.picks or array_ndims(p_picks) <> 1 then return s.picks || '지망까지 모두 골라 주세요.'; end if;
  if exists (select 1 from unnest(p_picks) f where f is null or not (f = any (s.fields))) then return '분야를 다시 골라 주세요. 새로고침해 주세요.'; end if;
  if (select count(distinct f) from unnest(p_picks) f) <> cardinality(p_picks) then return '같은 분야는 한 번만 골라 주세요.'; end if;
  if char_length(trim(coalesce(p_wish, ''))) > 100 then return '하고 싶은 활동은 100자까지예요.'; end if;
  return null;
end $$;

create or replace function public.eum_club_put_pick(p_survey bigint, p_no text, p_picks text[], p_wish text, p_source text)
returns void language sql security definer set search_path = public as $$
  insert into eum_club_picks (survey_id, student_no, picks, wish, source, updated_at)
    values (p_survey, p_no, p_picks, trim(coalesce(p_wish, '')), p_source, now())
  on conflict (survey_id, student_no) do update set picks = excluded.picks, wish = excluded.wish, source = excluded.source, updated_at = now();
$$;

-- 명단에서 빠지거나 학번 · 이름이 바뀌면(새 학년) 희망 · 배정을 지움. 반만 바뀌면 그대로
create or replace function public.eum_roster_drop_club()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from eum_club_picks where student_no = old.student_no;
    delete from eum_club_members where student_no = old.student_no;
  elsif new.student_no <> old.student_no
     or regexp_replace(new.student_name, '\s', '', 'g') <> regexp_replace(old.student_name, '\s', '', 'g') then
    delete from eum_club_picks where student_no in (old.student_no, new.student_no);
    delete from eum_club_members where student_no in (old.student_no, new.student_no);
  end if;
  return null;
end $$;
drop trigger if exists eum_roster_drop_club on public.eum_roster;
create trigger eum_roster_drop_club after delete or update of student_no, student_name on public.eum_roster
  for each row execute function public.eum_roster_drop_club();

-- ── 교사 ──
-- 조사 + 전체 학생(희망 · 배정) + 동아리(배정 인원 수)
create or replace function public.eum_club_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 볼 수 있어요.'; end if;
  select * into s from eum_club_surveys limit 1;
  return jsonb_build_object(
    'today', to_char(public.eum_today(), 'YYYY-MM-DD'),
    'classes', public.eum_classes(),
    'joined', (select count(*) from eum_roster where ban <= public.eum_classes() and joined_at is not null),   -- 0 이면 학생 앱을 안 쓰는 것
    'survey', case when s.id is null then null else jsonb_build_object('id', s.id, 'title', s.title, 'fields', to_jsonb(s.fields), 'picks', s.picks,
      'due', to_char(s.due, 'YYYY-MM-DD'), 'state', s.state, 'rev', s.rev,
      'can_delete', public.eum_is_head() or coalesce(s.created_by = v_email, false),
      'updated_name', coalesce((select name from eum_staff where email = s.updated_by), ''),
      'updated_at', s.updated_at) end,
    'students', coalesce((select jsonb_agg(jsonb_build_object('no', r.student_no, 'name', r.student_name, 'ban', r.ban,
        'picks', coalesce(to_jsonb(p.picks), '[]'::jsonb), 'wish', coalesce(p.wish, ''), 'source', p.source,
        'club', m.club_id, 'fixed', coalesce(m.fixed, false)) order by r.student_no)
      from public.eum_club_students() r
      left join eum_club_picks p on p.survey_id = s.id and p.student_no = r.student_no
      left join eum_club_members m on m.survey_id = s.id and m.student_no = r.student_no), '[]'::jsonb),
    'clubs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'field', c.field, 'cap', c.cap, 'teacher', c.teacher, 'place', c.place,
        'count', (select count(*) from eum_club_members m join public.eum_club_students() r on r.student_no = m.student_no where m.club_id = c.id)) order by c.name)
      from eum_clubs c where c.survey_id = s.id), '[]'::jsonb));
end $$;

-- 대신 입력. 받는 중 · 배정 중에만. p_from · p_from_wish = 창을 열 때 본 희망: 그 사이 학생이 냈거나 다른 선생님이 고쳤으면 거절
create or replace function public.eum_club_pick_for(p_survey bigint, p_no text, p_from text[], p_from_wish text, p_picks text[], p_wish text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int; s public.eum_club_surveys%rowtype; v_why text;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  select ban into v_ban from eum_roster where student_no = p_no for share;
  if v_ban is null or v_ban > public.eum_classes() then raise exception '명단에 없는 학생이에요. 새로고침해 주세요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys limit 1;
  if s.id is null then raise exception '조사가 없어요. 새로고침해 주세요.'; end if;
  if s.id is distinct from p_survey
     or coalesce((select p.picks from eum_club_picks p where p.survey_id = s.id and p.student_no = p_no), '{}') is distinct from coalesce(p_from, '{}')
     or coalesce((select p.wish from eum_club_picks p where p.survey_id = s.id and p.student_no = p_no), '') is distinct from coalesce(p_from_wish, '') then
    raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.';
  end if;
  if s.state = 'done' then raise exception '이미 확정한 조사예요. 새로고침해 주세요.'; end if;
  v_why := public.eum_club_pick_problem(s, p_picks, p_wish);
  if v_why is not null then raise exception '%', v_why; end if;
  perform public.eum_club_put_pick(s.id, p_no, p_picks, p_wish, 'teacher');
  if s.state = 'closed' then update eum_club_surveys set rev = rev + 1 where id = s.id; end if;
end $$;

-- 조사 만들기(p_id null) · 고치기
create or replace function public.eum_club_survey_save(p_id bigint, p_base bigint, p_title text, p_fields text[], p_picks int, p_due date)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_title text := trim(coalesce(p_title, '')); v_fields text[]; v_bad text;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  select coalesce(array_agg(trim(f) order by i), '{}') into v_fields from unnest(p_fields) with ordinality as t(f, i) where trim(coalesce(f, '')) <> '';
  if char_length(v_title) not between 1 and 40 then raise exception '제목을 40자 안으로 넣어 주세요.'; end if;
  if cardinality(v_fields) not between 2 and 20 then raise exception '분야는 2~20개로 넣어 주세요.'; end if;
  if exists (select 1 from unnest(v_fields) f where char_length(f) > 20) then raise exception '분야 이름은 20자까지예요.'; end if;
  if (select count(distinct f) from unnest(v_fields) f) <> cardinality(v_fields) then raise exception '같은 분야가 두 번 있어요.'; end if;
  if p_picks is null or p_picks not between 1 and 3 then raise exception '지망 수는 1~3이에요.'; end if;
  if p_picks > cardinality(v_fields) then raise exception '분야가 지망 수보다 적어요.'; end if;
  if p_due is null then raise exception '마감일을 골라 주세요.'; end if;
  perform public.eum_club_lock();
  if p_id is null then
    if exists (select 1 from eum_club_surveys) then raise exception '지금 조사를 지운 뒤에 새로 시작할 수 있어요.'; end if;
    if p_due < public.eum_today() then raise exception '마감일은 오늘부터 고를 수 있어요.'; end if;
    insert into eum_club_surveys (title, fields, picks, due, created_by, updated_by) values (v_title, v_fields, p_picks, p_due, v_email, v_email);
    return;
  end if;
  select * into s from eum_club_surveys where id = p_id;
  if not found then raise exception '없어진 조사예요. 새로고침해 주세요.'; end if;
  if s.rev is distinct from p_base then raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.'; end if;
  if s.state = 'done' then raise exception '확정을 취소한 뒤에 고칠 수 있어요.'; end if;
  if p_due <> s.due and p_due < public.eum_today() then raise exception '마감일은 오늘부터 고를 수 있어요.'; end if;
  select string_agg(distinct f, ', ') into v_bad from eum_club_picks p, unnest(p.picks) f where p.survey_id = p_id and not (f = any (v_fields));
  if v_bad is not null then raise exception '학생이 이미 고른 분야는 뺄 수 없어요: %', v_bad; end if;
  select string_agg(distinct field, ', ') into v_bad from eum_clubs where survey_id = p_id and not (field = any (v_fields));
  if v_bad is not null then raise exception '동아리가 쓰는 분야는 뺄 수 없어요: %', v_bad; end if;
  if exists (select 1 from eum_club_picks where survey_id = p_id and cardinality(picks) > p_picks) then
    raise exception '이미 낸 학생이 있어 지망 수를 줄일 수 없어요.';
  end if;
  update eum_club_surveys set title = v_title, fields = v_fields, picks = p_picks, due = p_due where id = p_id;
  perform public.eum_club_touch(p_id);
end $$;

-- open ↔ closed ↔ done. 다시 받기(closed → open)는 마감일이 오늘 이후여야 함
create or replace function public.eum_club_state(p_id bigint, p_base bigint, p_state text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys where id = p_id;
  if not found or s.rev is distinct from p_base or not coalesce((s.state, p_state) in (('open', 'closed'), ('closed', 'open'), ('closed', 'done'), ('done', 'closed')), false) then
    raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.';
  end if;
  if p_state = 'open' and s.due < public.eum_today() then raise exception '마감일을 오늘 이후로 고친 뒤에 다시 받을 수 있어요.'; end if;
  if p_state = 'done' and exists (select 1 from eum_clubs c where c.survey_id = p_id
      and c.cap < (select count(*) from eum_club_members m join public.eum_club_students() r on r.student_no = m.student_no where m.club_id = c.id)) then
    raise exception '정원을 넘은 동아리가 있어요. 정원을 늘리거나 학생을 옮겨 주세요.';
  end if;
  update eum_club_surveys set state = p_state where id = p_id;
  perform public.eum_club_touch(p_id);
end $$;

create or replace function public.eum_club_survey_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  perform public.eum_club_lock();
  if not public.eum_is_head() and exists (select 1 from eum_club_surveys where id = p_id
      and created_by is distinct from lower(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception '조사를 만든 선생님과 부장 선생님만 지울 수 있어요.';
  end if;
  delete from eum_club_surveys where id = p_id;
  if not found then raise exception '없어진 조사예요. 새로고침해 주세요.'; end if;
end $$;

-- 동아리 만들기(p_id null) · 고치기. 배정 중에만
create or replace function public.eum_club_save(p_survey bigint, p_base bigint, p_id bigint, p_name text, p_field text, p_cap int, p_teacher text, p_place text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_name text := trim(coalesce(p_name, '')); v_teacher text := trim(coalesce(p_teacher, ''));
  v_place text := trim(coalesce(p_place, '')); v_n int;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys where id = p_survey;
  if not found or s.state <> 'closed' then raise exception '동아리는 마감한 뒤(확정 전)에 고칠 수 있어요. 새로고침해 주세요.'; end if;
  if s.rev is distinct from p_base then raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.'; end if;
  if char_length(v_name) not between 1 and 30 then raise exception '동아리 이름을 30자 안으로 넣어 주세요.'; end if;
  if not coalesce(p_field = any (s.fields), false) then raise exception '분야를 골라 주세요.'; end if;
  if p_cap is null or p_cap not between 1 and 100 then raise exception '정원은 1~100명이에요.'; end if;
  if char_length(v_teacher) > 20 then raise exception '담당 선생님은 20자까지예요.'; end if;
  if char_length(v_place) > 30 then raise exception '장소는 30자까지예요.'; end if;
  if exists (select 1 from eum_clubs where survey_id = p_survey and name = v_name and id is distinct from p_id) then raise exception '같은 이름의 동아리가 있어요.'; end if;
  if p_id is null then
    if (select count(*) from eum_clubs where survey_id = p_survey) >= 100 then raise exception '동아리는 100개까지 만들 수 있어요.'; end if;
    insert into eum_clubs (survey_id, name, field, cap, teacher, place) values (p_survey, v_name, p_field, p_cap, v_teacher, v_place);
  else
    select count(*) into v_n from eum_club_members m join public.eum_club_students() r on r.student_no = m.student_no where m.club_id = p_id;
    if p_cap < v_n then raise exception '이미 배정된 학생이 %명이에요. 정원을 그보다 작게 할 수 없어요.', v_n; end if;
    update eum_clubs set name = v_name, field = p_field, cap = p_cap, teacher = v_teacher, place = v_place where id = p_id and survey_id = p_survey;
    if not found then raise exception '없어진 동아리예요. 새로고침해 주세요.'; end if;
  end if;
  perform public.eum_club_touch(p_survey);
end $$;

create or replace function public.eum_club_remove(p_id bigint, p_base bigint)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys limit 1;
  if s.state is distinct from 'closed' then raise exception '동아리는 마감한 뒤(확정 전)에 지울 수 있어요. 새로고침해 주세요.'; end if;
  if s.rev is distinct from p_base then raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.'; end if;
  delete from eum_clubs where id = p_id and survey_id = s.id;
  if not found then raise exception '없어진 동아리예요. 새로고침해 주세요.'; end if;
  perform public.eum_club_touch(s.id);
end $$;

-- 자동 배정 결과 한꺼번에 저장. p_base = 읽었을 때의 rev, p_members = [{"no":"10101","club":3}, …] (손으로 넣은 학생도 그대로 포함)
create or replace function public.eum_club_assign_save(p_survey bigint, p_base bigint, p_members jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_nos text[]; v_clubs bigint[];
  v_stale constant text := '그 사이에 바뀌었어요. 새로고침해 주세요.';
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  if p_members is null or jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) > 2000 then raise exception '배정 결과를 읽지 못했어요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys where id = p_survey;
  if not found or s.state <> 'closed' or s.rev is distinct from p_base then raise exception '%', v_stale; end if;
  select coalesce(array_agg(e ->> 'no' order by i), '{}'), coalesce(array_agg((e ->> 'club')::bigint order by i), '{}')
    into v_nos, v_clubs from jsonb_array_elements(p_members) with ordinality as t(e, i);
  if (select count(distinct n) from unnest(v_nos) n) <> cardinality(v_nos) then raise exception '한 학생이 두 번 들어 있어요.'; end if;
  if exists (select 1 from unnest(v_nos) n where not exists (select 1 from public.eum_club_students() r where r.student_no = n)) then raise exception '%', v_stale; end if;
  if exists (select 1 from unnest(v_clubs) c where not exists (select 1 from eum_clubs k where k.id = c and k.survey_id = p_survey)) then raise exception '%', v_stale; end if;
  if exists (select 1 from eum_clubs k where k.survey_id = p_survey and (select count(*) from unnest(v_clubs) c where c = k.id) > k.cap) then
    raise exception '정원을 넘는 동아리가 있어요. 새로고침해 주세요.';
  end if;
  if exists (select 1 from eum_club_members m join public.eum_club_students() r on r.student_no = m.student_no
      where m.survey_id = p_survey and m.fixed
        and not exists (select 1 from unnest(v_nos, v_clubs) as t(n, c) where t.n = m.student_no and t.c = m.club_id)) then
    raise exception '%', v_stale;
  end if;
  delete from eum_club_members m where m.survey_id = p_survey
    and not (m.fixed and exists (select 1 from public.eum_club_students() r where r.student_no = m.student_no));
  insert into eum_club_members (survey_id, student_no, club_id)
    select p_survey, t.n, t.c from unnest(v_nos, v_clubs) as t(n, c)
    on conflict (survey_id, student_no) do nothing;
  perform public.eum_club_touch(p_survey);
end $$;

-- 한 학생을 손으로 옮기기(p_club) · 빼기(null). p_from = 화면에서 본 지금 동아리(미배정 null)
create or replace function public.eum_club_move(p_no text, p_club bigint, p_from bigint)
returns void language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_cap int; v_n int;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys limit 1;
  if s.state is distinct from 'closed' then raise exception '배정은 마감한 뒤(확정 전)에 고칠 수 있어요. 새로고침해 주세요.'; end if;
  if not exists (select 1 from public.eum_club_students() r where r.student_no = p_no) then raise exception '명단에 없는 학생이에요. 새로고침해 주세요.'; end if;
  if (select club_id from eum_club_members where survey_id = s.id and student_no = p_no) is distinct from p_from then
    raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.';
  end if;
  if p_club is null then
    delete from eum_club_members where survey_id = s.id and student_no = p_no;
  else
    select cap into v_cap from eum_clubs where id = p_club and survey_id = s.id;
    if not found then raise exception '없어진 동아리예요. 새로고침해 주세요.'; end if;
    select count(*) into v_n from eum_club_members m join public.eum_club_students() r on r.student_no = m.student_no
      where m.club_id = p_club and m.student_no <> p_no;
    if v_n >= v_cap then raise exception '정원이 찼어요. 정원을 먼저 늘려 주세요.'; end if;
    insert into eum_club_members (survey_id, student_no, club_id, fixed) values (s.id, p_no, p_club, true)
      on conflict (survey_id, student_no) do update set club_id = excluded.club_id, fixed = true;
  end if;
  perform public.eum_club_touch(s.id);
end $$;

-- 설문 결과 올리기. p_survey null = 조사를 새로 만들어 바로 '배정 중'(p_title, p_fields, p_picks), 있으면 p_base = 읽었을 때의 rev
-- p_rows = [{"no":"10101","name":"홍길동","picks":["공학"],"wish":"","from":[],"from_wish":""}, …]. from · from_wish = 미리보기 때 본 희망(바꾸기일 때 저장된 값과 다르면 전체 거절). 지망은 1개 이상 · 지망 수 이하면 됨(빈 칸은 앞으로 당김)
-- p_replace = 이미 희망이 있는 학생도 바꿈(아니면 건너뜀), p_add = 명단에 없는 학번은 명단에 더함(있는 이름은 바꾸지 않음)
create or replace function public.eum_club_import(p_survey bigint, p_base bigint, p_title text, p_fields text[], p_picks int, p_rows jsonb, p_replace boolean, p_add boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.eum_club_surveys%rowtype; v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_title text := trim(coalesce(p_title, '')); v_fields text[]; e jsonb; v_no text; v_name text; v_old text; v_ban int; v_picks text[]; v_wish text;
  v_seen text[] := '{}'; v_from text[]; v_now text[]; v_now_wish text; v_added int := 0; v_replaced int := 0; v_skipped int := 0; v_joined int := 0;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception '한 번에 1~1000줄까지 넣을 수 있어요.';
  end if;
  perform public.eum_club_lock();
  if p_survey is null then
    if exists (select 1 from eum_club_surveys) then raise exception '그 사이에 조사가 생겼어요. 새로고침해 주세요.'; end if;
    select coalesce(array_agg(trim(f) order by i), '{}') into v_fields from unnest(p_fields) with ordinality as t(f, i) where trim(coalesce(f, '')) <> '';
    if char_length(v_title) not between 1 and 40 then raise exception '제목을 40자 안으로 넣어 주세요.'; end if;
    if cardinality(v_fields) not between 2 and 20 then raise exception '분야는 2~20개로 넣어 주세요.'; end if;
    if exists (select 1 from unnest(v_fields) f where char_length(f) > 20) then raise exception '분야 이름은 20자까지예요.'; end if;
    if (select count(distinct f) from unnest(v_fields) f) <> cardinality(v_fields) then raise exception '같은 분야가 두 번 있어요.'; end if;
    if p_picks is null or p_picks not between 1 and 3 or p_picks > cardinality(v_fields) then raise exception '지망 수는 1~3이에요.'; end if;
    insert into eum_club_surveys (title, fields, picks, due, state, created_by, updated_by)
      values (v_title, v_fields, p_picks, public.eum_today(), 'closed', v_email, v_email) returning * into s;
  else
    select * into s from eum_club_surveys where id = p_survey;
    if not found or s.rev is distinct from p_base then raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.'; end if;
    if s.state = 'done' then raise exception '확정을 취소한 뒤에 올릴 수 있어요.'; end if;
  end if;
  for e in select value from jsonb_array_elements(p_rows) loop
    v_no := coalesce(e ->> 'no', '');
    v_name := trim(coalesce(e ->> 'name', ''));
    if v_no !~ '^[0-9]{5}$' then raise exception '학번 모양이 아니에요: %', left(v_no, 20); end if;
    if v_no = any (v_seen) then raise exception '같은 학번이 두 번 있어요: %', v_no; end if;
    v_seen := v_seen || v_no;
    select student_name, ban into v_old, v_ban from eum_roster where student_no = v_no for share;
    if found then
      if regexp_replace(v_old, '\s', '', 'g') <> regexp_replace(v_name, '\s', '', 'g') then raise exception '명단의 이름과 달라요: %', v_no; end if;
      if v_ban > public.eum_classes() then raise exception '쓰지 않는 반이에요: %', v_no; end if;
    else
      if not coalesce(p_add, false) then raise exception '명단에 없어요: %', v_no; end if;
      v_ban := substr(v_no, 2, 2)::int;
      if v_ban not between 1 and public.eum_classes() then raise exception '쓰지 않는 반이에요: %', v_no; end if;
      if char_length(v_name) not between 1 and 20 then raise exception '이름은 1~20자예요: %', v_no; end if;
      insert into eum_roster (student_no, student_name, ban) values (v_no, v_name, v_ban);
      v_joined := v_joined + 1;
    end if;
    if jsonb_typeof(e -> 'picks') is distinct from 'array' then raise exception '지망이 비었어요: %', v_no; end if;
    select coalesce(array_agg(trim(f) order by i), '{}') into v_picks
      from jsonb_array_elements_text(e -> 'picks') with ordinality as t(f, i) where trim(coalesce(f, '')) <> '';
    if cardinality(v_picks) not between 1 and s.picks or (select count(distinct f) from unnest(v_picks) f) <> cardinality(v_picks) then
      raise exception '지망이 비었거나 겹쳐요: %', v_no;
    end if;
    if exists (select 1 from unnest(v_picks) f where not (f = any (s.fields))) then raise exception '조사에 없는 분야가 있어요: %', v_no; end if;
    v_wish := trim(coalesce(e ->> 'wish', ''));
    if char_length(v_wish) > 100 then raise exception '하고 싶은 활동은 100자까지예요: %', v_no; end if;
    select picks, wish into v_now, v_now_wish from eum_club_picks where survey_id = s.id and student_no = v_no;
    if found and not coalesce(p_replace, false) then v_skipped := v_skipped + 1; continue; end if;
    -- 받는 중에는 학생이 내도 rev 가 안 오르므로, 바꾸기는 미리보기 때 본 값과 같을 때만
    if coalesce(p_replace, false) then
      select coalesce(array_agg(f order by i), '{}') into v_from
        from jsonb_array_elements_text(case when jsonb_typeof(e -> 'from') = 'array' then e -> 'from' else '[]'::jsonb end) with ordinality as t(f, i);
      if coalesce(v_now, '{}') is distinct from v_from or coalesce(v_now_wish, '') is distinct from coalesce(e ->> 'from_wish', '') then
        raise exception '그 사이에 바뀌었어요. 새로고침해 주세요.';
      end if;
    end if;
    if v_now is not null then v_replaced := v_replaced + 1; else v_added := v_added + 1; end if;
    perform public.eum_club_put_pick(s.id, v_no, v_picks, v_wish, 'form');
  end loop;
  perform public.eum_club_touch(s.id);
  return jsonb_build_object('added', v_added, 'replaced', v_replaced, 'skipped', v_skipped, 'roster_added', v_joined);
end $$;

-- 명단 엑셀로 넣기. p_rows = [{"no","name"}]. 권한은 명단과 같음(담임 = 자기 반, 부장 · 관리자 = 모든 반). 새 학번만 더하고 고치거나 지우지 않음
create or replace function public.eum_club_roster_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e jsonb; v_no text; v_name text; v_ban int; v_old text; v_old_ban int; v_added int := 0; v_same int := 0; v_differ jsonb := '[]'::jsonb;
begin
  if not public.eum_club_can() then raise exception '담임 · 부장 선생님만 할 수 있어요.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception '한 번에 1~1000줄까지 넣을 수 있어요.';
  end if;
  perform public.eum_club_lock();
  for e in select value from jsonb_array_elements(p_rows) loop
    v_no := coalesce(e ->> 'no', '');
    v_name := trim(coalesce(e ->> 'name', ''));
    if v_no !~ '^[0-9]{5}$' then raise exception '학번 모양이 아니에요: %', left(v_no, 20); end if;
    if char_length(v_name) not between 1 and 20 then raise exception '이름은 1~20자예요: %', v_no; end if;
    v_ban := substr(v_no, 2, 2)::int;
    if v_ban not between 1 and public.eum_classes() then raise exception '쓰지 않는 반이에요: %', v_no; end if;
    if not coalesce(public.eum_can_edit(v_ban), false) then raise exception '담당 반 학생만 넣을 수 있어요: %', v_no; end if;
    select student_name, ban into v_old, v_old_ban from eum_roster where student_no = v_no;
    if not found then
      insert into eum_roster (student_no, student_name, ban) values (v_no, v_name, v_ban);
      v_added := v_added + 1;
    elsif regexp_replace(v_old, '\s', '', 'g') = regexp_replace(v_name, '\s', '', 'g') then
      v_same := v_same + 1;
    else
      v_differ := v_differ || jsonb_build_object('no', v_no, 'name', v_name, 'old', case when public.eum_can_edit(v_old_ban) then v_old else '' end);
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'same', v_same, 'differ', v_differ);
end $$;

-- ── 학생 (로그인 없이 부름) ──
-- {"survey": null | {id,title,due,state,open, (open 일 때) fields,picks}, "mine": {picks,wish} | null, "club": {name,field,teacher,place} | null}
create or replace function public.eum_student_club(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_no text := trim(coalesce(p_no, '')); s public.eum_club_surveys%rowtype; v_open boolean;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select * into s from eum_club_surveys limit 1;
  if s.id is null or not exists (select 1 from public.eum_club_students() r where r.student_no = v_no) then
    return jsonb_build_object('survey', null, 'mine', null, 'club', null);
  end if;
  v_open := s.state = 'open' and public.eum_today() <= s.due;
  return jsonb_build_object(
    'survey', jsonb_build_object('id', s.id, 'title', s.title, 'due', to_char(s.due, 'YYYY-MM-DD'), 'state', s.state, 'open', v_open)
      || case when v_open then jsonb_build_object('fields', to_jsonb(s.fields), 'picks', s.picks) else '{}'::jsonb end,
    'mine', (select jsonb_build_object('picks', to_jsonb(p.picks), 'wish', p.wish) from eum_club_picks p where p.survey_id = s.id and p.student_no = v_no),
    'club', case when s.state = 'done' then (select jsonb_build_object('name', c.name, 'field', c.field, 'teacher', c.teacher, 'place', c.place)
      from eum_club_members m join eum_clubs c on c.id = m.club_id where m.survey_id = s.id and m.student_no = v_no) end);
end $$;

create or replace function public.eum_student_club_pick(p_no text, p_name text, p_pin text, p_survey bigint, p_picks text[], p_wish text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_no text := trim(coalesce(p_no, '')); v_ban int; s public.eum_club_surveys%rowtype; v_why text;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no for share;
  if v_ban is null or v_ban > public.eum_classes() then return jsonb_build_object('ok', false, 'message', '지금은 낼 수 없어요.'); end if;
  perform public.eum_club_lock();
  select * into s from eum_club_surveys where id = p_survey;
  if not found or s.state <> 'open' or public.eum_today() > s.due then return jsonb_build_object('ok', false, 'message', '지금은 받지 않아요. 새로고침해 주세요.'); end if;
  v_why := public.eum_club_pick_problem(s, p_picks, p_wish);
  if v_why is not null then return jsonb_build_object('ok', false, 'message', v_why); end if;
  perform public.eum_club_put_pick(s.id, v_no, p_picks, p_wish, 'app');
  return jsonb_build_object('ok', true);
end $$;

-- ── 실행 권한 ──
revoke all on function public.eum_club_lock(), public.eum_club_can(), public.eum_club_touch(bigint), public.eum_club_students(), public.eum_club_pick_problem(public.eum_club_surveys, text[], text),
  public.eum_club_put_pick(bigint, text, text[], text, text), public.eum_roster_drop_club() from public, anon, authenticated;
revoke all on function public.eum_club_get(), public.eum_club_pick_for(bigint, text, text[], text, text[], text), public.eum_club_survey_save(bigint, bigint, text, text[], int, date),
  public.eum_club_state(bigint, bigint, text), public.eum_club_survey_delete(bigint), public.eum_club_save(bigint, bigint, bigint, text, text, int, text, text),
  public.eum_club_remove(bigint, bigint), public.eum_club_assign_save(bigint, bigint, jsonb), public.eum_club_move(text, bigint, bigint),
  public.eum_club_import(bigint, bigint, text, text[], int, jsonb, boolean, boolean), public.eum_club_roster_import(jsonb) from public, anon;
grant execute on function public.eum_club_get(), public.eum_club_pick_for(bigint, text, text[], text, text[], text), public.eum_club_survey_save(bigint, bigint, text, text[], int, date),
  public.eum_club_state(bigint, bigint, text), public.eum_club_survey_delete(bigint), public.eum_club_save(bigint, bigint, bigint, text, text, int, text, text),
  public.eum_club_remove(bigint, bigint), public.eum_club_assign_save(bigint, bigint, jsonb), public.eum_club_move(text, bigint, bigint),
  public.eum_club_import(bigint, bigint, text, text[], int, jsonb, boolean, boolean), public.eum_club_roster_import(jsonb) to authenticated;
revoke all on function public.eum_student_club(text, text, text), public.eum_student_club_pick(text, text, text, bigint, text[], text) from public;
grant execute on function public.eum_student_club(text, text, text), public.eum_student_club_pick(text, text, text, bigint, text[], text) to anon, authenticated;

notify pgrst, 'reload schema';
