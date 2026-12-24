-- 이음: 신청 받기(모집) · 설문지 링크. 082 다음. 새 것만 더함, 여러 번 실행해도 안전.
-- 표는 직접 권한 없음(RLS 켜고 정책 없음). 읽기·쓰기는 아래 함수로만.
-- eum_signups(교사 가입 신청)와는 다른 표. 수학앱 표 · 함수는 건드리지 않음.
-- 원본 규칙:
--   만들기: 부장·관리자는 전체(0)와 모든 반, 담임은 자기 반, 교사는 보기만
--   고치기·마감·삭제: 부장·관리자는 모두, 담임은 대상이 자기 반이고 자기가 만든 것만
--   신청자 명단: 부장·관리자는 전부, 담임은 자기 반 학생만, 교사는 못 봄(인원 수만)
--   학생: 전체·자기 반 것만, 자기 신청만. 다른 학생 이름은 보내지 않음

create table if not exists public.eum_recruits (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 60),
  body       text not null default '' check (char_length(body) <= 300),
  options    jsonb not null check (jsonb_typeof(options) = 'array'),   -- [{name, cap}] cap 0 = 정원 없음
  deadline   date,
  ban        int  not null check (ban between 0 and 10),               -- 0 = 전체
  question   text not null default '' check (char_length(question) <= 40),
  closed     boolean not null default false,
  author     text not null default '',
  owner      text not null default '',                                 -- 만든 교사 계정. 밖으로 내보내지 않음
  created_at timestamptz not null default clock_timestamp()
);

-- 학번 · 이름 · 반은 신청할 때의 값. 학년이 바뀌어 같은 학번에 다른 학생이 와도 남의 신청으로 남음(원본과 같음)
create table if not exists public.eum_applies (
  id           bigserial primary key,
  recruit_id   uuid not null references public.eum_recruits (id) on delete cascade,
  student_no   text not null,
  student_name text not null,
  ban          int  not null,
  choice       text not null,
  answer       text not null default '' check (char_length(answer) <= 100),
  applied_at   timestamptz not null default now()
);
create unique index if not exists eum_applies_one
  on public.eum_applies (recruit_id, student_no, (lower(regexp_replace(student_name, '\s', '', 'g'))));

create table if not exists public.eum_forms (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 60),
  link       text not null check (char_length(link) <= 500),
  body       text not null default '' check (char_length(body) <= 300),
  deadline   date,
  ban        int  not null check (ban between 0 and 10),
  author     text not null default '',
  owner      text not null default '',
  created_at timestamptz not null default clock_timestamp()
);

alter table public.eum_recruits enable row level security;
alter table public.eum_applies  enable row level security;
alter table public.eum_forms    enable row level security;
revoke all on public.eum_recruits, public.eum_applies, public.eum_forms from anon, authenticated;
revoke all on sequence public.eum_applies_id_seq from anon, authenticated;

-- ── 안에서만 쓰는 도우미 ──
create or replace function public.eum_clean_block(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '\r\n?', E'\n', 'g'),
                              '[\x01-\x09\x0B-\x1F\x7F\u200B-\u200F\u202A-\u202E]', ' ', 'g'), E' \n');
$$;

-- 고치기 · 마감 · 삭제할 수 있는가
create or replace function public.eum_can_edit_own(p_ban int, p_owner text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.eum_is_staff() and public.eum_can_edit(p_ban)
    and (public.eum_is_head() or (p_owner <> '' and p_owner = public.eum_my_email())), false);
$$;

-- 만들 수 있는 대상 (비면 읽기만)
create or replace function public.eum_targets()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b order by b), '[]') from generate_series(0, 10) b
   where public.eum_is_staff() and public.eum_can_edit(b);
$$;

-- 대상 · 마감일 읽기
create or replace function public.eum_read_ban(p text)
returns int language plpgsql immutable set search_path = public as $$
begin
  if coalesce(p, '') !~ '^([0-9]|10)$' then raise exception '대상을 다시 선택해 주세요.'; end if;
  return p::int;
end;
$$;
create or replace function public.eum_read_day(p text)
returns date language plpgsql immutable set search_path = public as $$
declare v text := btrim(coalesce(p, ''));
begin
  if v = '' then return null; end if;
  if v !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception '마감일을 올바르게 입력해 주세요.'; end if;
  return v::date;   -- 없는 날짜는 여기서 오류
end;
$$;

-- 선택 항목 [{name, cap}] 검사해 정리
create or replace function public.eum_recruit_options(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare x jsonb; v_name text; v_cap text; v_out jsonb := '[]'; v_seen text[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'array' then raise exception '선택 항목을 넣어 주세요.'; end if;
  if jsonb_array_length(p) > 100 then raise exception '선택 항목은 30개까지입니다.'; end if;
  for x in select value from jsonb_array_elements(p) loop
    v_name := public.eum_clean_line(x ->> 'name');
    v_cap := btrim(coalesce(x ->> 'cap', ''));
    if v_name = '' and v_cap = '' then continue; end if;
    if v_name = '' then raise exception '정원만 적은 줄이 있습니다. 항목 이름을 넣어 주세요.'; end if;
    if char_length(v_name) > 40 then raise exception '항목 이름은 40자 이하로 입력해 주세요.'; end if;
    if v_name = any (v_seen) then raise exception '같은 이름의 항목이 두 번 있습니다.'; end if;
    if v_cap <> '' and v_cap !~ '^[0-9]{1,3}$' then raise exception '정원은 1~999 숫자로 넣거나 비워 주세요.'; end if;
    v_seen := v_seen || v_name;
    v_out := v_out || jsonb_build_object('name', v_name, 'cap', coalesce(nullif(v_cap, '')::int, 0));
  end loop;
  if jsonb_array_length(v_out) = 0 then raise exception '선택 항목을 하나 이상 넣어 주세요.'; end if;
  if jsonb_array_length(v_out) > 30 then raise exception '선택 항목은 30개까지입니다.'; end if;
  return v_out;
end;
$$;

-- ── 교사: 모집 ──
create or replace function public.eum_list_recruits()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_mine int; v_scope int; v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select ban into v_mine from eum_staff
    where active and role = '담임' and email = public.eum_my_email();
  -- 0 = 모든 신청자, 1 이상 = 그 반만, -1 = 명단 없음
  v_scope := case when v_head then 0 when v_mine > 0 then v_mine else -1 end;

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
    where v_scope <= 0 or r.ban in (0, v_scope);

  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'scope', v_scope,
                            'targets', public.eum_targets(), 'items', v_list);
end;
$$;

-- p: {id,title,text,question,date,ban,options}. id 가 비면 새로
create or replace function public.eum_save_recruit(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_ban int; v_title text; v_body text; v_q text; v_date date; v_opts jsonb; v_id uuid;
  old public.eum_recruits%rowtype; o jsonb; v_n int; v_cap int;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  v_ban := public.eum_read_ban(p ->> 'ban');
  if not public.eum_can_edit(v_ban) then raise exception '부장은 모두, 담임은 자기 반만 만들 수 있습니다.'; end if;
  v_title := public.eum_clean_line(p ->> 'title');
  if char_length(v_title) < 1 or char_length(v_title) > 60 then raise exception '제목은 1자 이상 60자 이하로 입력해 주세요.'; end if;
  v_body := public.eum_clean_block(p ->> 'text');
  if char_length(v_body) > 300 then raise exception '설명은 300자 이하로 입력해 주세요.'; end if;
  v_q := public.eum_clean_line(p ->> 'question');
  if char_length(v_q) > 40 then raise exception '질문은 40자 이하로 입력해 주세요.'; end if;
  v_date := public.eum_read_day(p ->> 'date');
  v_opts := public.eum_recruit_options(p -> 'options');

  if coalesce(p ->> 'id', '') = '' then
    insert into eum_recruits (title, body, options, deadline, ban, question, author, owner)
      values (v_title, v_body, v_opts, v_date, v_ban, v_q, coalesce(public.eum_my_name(), ''), public.eum_my_email())
      returning id into v_id;
    return v_id;
  end if;

  v_id := (p ->> 'id')::uuid;
  -- 이 줄을 잠그면 그동안 신청이 기다림
  select * into old from eum_recruits where id = v_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(old.ban, old.owner) then raise exception '내가 만든 우리 반 모집만 고칠 수 있습니다.'; end if;
  if v_ban <> 0 and exists (select 1 from eum_applies where recruit_id = v_id and ban <> v_ban) then
    raise exception '다른 반 학생이 이미 신청해 대상을 바꿀 수 없습니다.';
  end if;
  for o in select value from jsonb_array_elements(old.options) loop
    select count(*) into v_n from eum_applies where recruit_id = v_id and choice = o ->> 'name';
    if v_n = 0 then continue; end if;
    select (x.v ->> 'cap')::int into v_cap from jsonb_array_elements(v_opts) x(v) where x.v ->> 'name' = o ->> 'name';
    if not found then raise exception '신청자가 있는 항목(%)은 지우거나 이름을 바꿀 수 없습니다.', o ->> 'name'; end if;
    if v_cap > 0 and v_cap < v_n then raise exception '%: 이미 %명이 신청해 정원을 그보다 줄일 수 없습니다.', o ->> 'name', v_n; end if;
  end loop;
  update eum_recruits set title = v_title, body = v_body, options = v_opts, deadline = v_date, ban = v_ban, question = v_q
    where id = v_id;
  return v_id;
end;
$$;

create or replace function public.eum_close_recruit(p_id uuid, p_closed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare old public.eum_recruits%rowtype;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select * into old from eum_recruits where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(old.ban, old.owner) then raise exception '내가 만든 우리 반 모집만 마감할 수 있습니다.'; end if;
  update eum_recruits set closed = coalesce(p_closed, false) where id = p_id;
end;
$$;

-- 신청 내역도 함께 지워짐 (on delete cascade)
create or replace function public.eum_delete_recruit(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare old public.eum_recruits%rowtype;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select * into old from eum_recruits where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(old.ban, old.owner) then raise exception '내가 만든 우리 반 모집만 삭제할 수 있습니다.'; end if;
  delete from eum_recruits where id = p_id;
end;
$$;

-- ── 교사: 설문지 ──
create or replace function public.eum_list_forms()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'link', link, 'text', body,
      'date', coalesce(to_char(deadline, 'YYYY-MM-DD'), ''), 'ban', ban, 'author', author,
      'canEdit', public.eum_can_edit_own(ban, owner)) order by created_at desc, id), '[]')
    into v_list from eum_forms;
  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'targets', public.eum_targets(), 'items', v_list);
end;
$$;

-- p: {id,title,link,text,date,ban}
create or replace function public.eum_save_form(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ban int; v_title text; v_link text; v_body text; v_date date; v_id uuid; old public.eum_forms%rowtype;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  v_ban := public.eum_read_ban(p ->> 'ban');
  if not public.eum_can_edit(v_ban) then raise exception '부장은 모두, 담임은 자기 반만 올릴 수 있습니다.'; end if;
  v_title := public.eum_clean_line(p ->> 'title');
  if char_length(v_title) < 1 or char_length(v_title) > 60 then raise exception '제목은 1자 이상 60자 이하로 입력해 주세요.'; end if;
  v_link := btrim(coalesce(p ->> 'link', ''));
  -- 구글 설문지 https 주소만. 경로에 점 · % 는 받지 않음
  if char_length(v_link) > 500
     or v_link !~* '^https://(docs\.google\.com/forms/|forms\.gle/)[A-Za-z0-9_\-/]+([?#][^\s<>"''`\\\x01-\x1F\x7F-\x9F\u200B-\u200F\u202A-\u202E]*)?$' then
    raise exception '링크는 구글 설문지 주소만 넣을 수 있습니다. (https://docs.google.com/forms/... 또는 https://forms.gle/...)';
  end if;
  if v_link ~* '/edit/?([?#]|$)' then
    raise exception '설문지를 고치는 주소입니다. 설문지의 보내기에서 링크를 복사해 넣어 주세요.';
  end if;
  v_body := public.eum_clean_block(p ->> 'text');
  if char_length(v_body) > 300 then raise exception '설명은 300자 이하로 입력해 주세요.'; end if;
  v_date := public.eum_read_day(p ->> 'date');

  if coalesce(p ->> 'id', '') = '' then
    insert into eum_forms (title, link, body, deadline, ban, author, owner)
      values (v_title, v_link, v_body, v_date, v_ban, coalesce(public.eum_my_name(), ''), public.eum_my_email())
      returning id into v_id;
    return v_id;
  end if;
  v_id := (p ->> 'id')::uuid;
  select * into old from eum_forms where id = v_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(old.ban, old.owner) then raise exception '내가 올린 우리 반 항목만 고칠 수 있습니다.'; end if;
  update eum_forms set title = v_title, link = v_link, body = v_body, deadline = v_date, ban = v_ban where id = v_id;
  return v_id;
end;
$$;

create or replace function public.eum_delete_form(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare old public.eum_forms%rowtype;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  select * into old from eum_forms where id = p_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(old.ban, old.owner) then raise exception '내가 올린 우리 반 항목만 삭제할 수 있습니다.'; end if;
  delete from eum_forms where id = p_id;
end;
$$;

-- ── 학생 (로그인 없이 부름, 080 과 같은 확인) ──
-- {"error":..} = 학생 확인 실패, {"ok":false,"message":..} = 신청할 수 없음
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
    where r.ban in (0, v_ban) and (s.open or m.id is not null);

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', title, 'link', link, 'text', body, 'date', coalesce(to_char(deadline, 'YYYY-MM-DD'), ''), 'ban', ban)
      order by created_at desc, id), '[]')
    into v_forms from eum_forms where ban in (0, v_ban);

  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'recruits', v_rec, 'forms', v_forms);
end;
$$;

-- 신청하기 · 바꾸기. 학번 · 이름 · 반은 명단에서. 모집 줄을 잠가서 동시에 눌러도 정원을 넘지 않음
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
  if not found or r.ban not in (0, s.ban) then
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
  if not found or r.ban not in (0, s.ban) then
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

-- ── 함수 권한 ──
revoke all on function
  public.eum_clean_block(text), public.eum_can_edit_own(int, text), public.eum_targets(), public.eum_read_ban(text),
  public.eum_read_day(text), public.eum_recruit_options(jsonb),
  public.eum_list_recruits(), public.eum_save_recruit(jsonb), public.eum_close_recruit(uuid, boolean), public.eum_delete_recruit(uuid),
  public.eum_list_forms(), public.eum_save_form(jsonb), public.eum_delete_form(uuid),
  public.eum_student_forms(text, text, text), public.eum_student_apply(text, text, text, uuid, text, text),
  public.eum_student_cancel(text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function
  public.eum_student_forms(text, text, text), public.eum_student_apply(text, text, text, uuid, text, text),
  public.eum_student_cancel(text, text, text, uuid)
  to anon, authenticated;
grant execute on function
  public.eum_list_recruits(), public.eum_save_recruit(jsonb), public.eum_close_recruit(uuid, boolean), public.eum_delete_recruit(uuid),
  public.eum_list_forms(), public.eum_save_form(jsonb), public.eum_delete_form(uuid)
  to authenticated;
