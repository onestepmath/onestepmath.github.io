-- 이음(학년부 앱) 3단계: 학생 로그인. 여러 번 실행해도 안전, 079 다음.
-- 학생 계정 = 수학앱 students(학번 · 이름 · 4자리 pin_hash). 이음을 쓰려면 eum_roster 에도 있어야 함.
-- 수학앱의 함수 · 표 동작은 바꾸지 않음 (check_student · easy_pin_reason 은 부르기만 함).

-- 동의는 수학앱 students.consent_* 와 따로
alter table public.eum_roster add column if not exists consent_ver int;
alter table public.eum_roster add column if not exists consent_at timestamptz;

-- 새 학년에 같은 학번의 이름이 바뀌면 앞 학생의 가입 · 동의 표시를 지움
create or replace function public.eum_roster_renamed()
returns trigger language plpgsql set search_path = public as $$
begin
  if regexp_replace(new.student_name, '\s', '', 'g') <> regexp_replace(old.student_name, '\s', '', 'g') then
    new.joined_at := null; new.consent_ver := null; new.consent_at := null;
  end if;
  return new;
end $$;
revoke all on function public.eum_roster_renamed() from public, anon, authenticated;
drop trigger if exists eum_roster_renamed on public.eum_roster;
create trigger eum_roster_renamed before update of student_name on public.eum_roster
  for each row execute function public.eum_roster_renamed();

-- 반 코드를 틀린 기록 (10분). 화면에서 직접 읽고 쓸 수 없음
create table if not exists public.eum_code_tries (
  id         bigserial primary key,
  student_no text not null,
  at         timestamptz not null default now()
);
alter table public.eum_code_tries enable row level security;
revoke all on public.eum_code_tries from anon, authenticated;

-- ── 안에서만 쓰는 함수 ──
-- 수학 기록이 있는 학번인가 (있으면 이음에서는 비밀번호를 새로 정하거나 지울 수 없음)
create or replace function public.eum_has_math_record(p_no text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from attempts where student_no = p_no)
      or exists (select 1 from practice_tries where student_no = p_no)
      or exists (select 1 from twin_tries where student_no = p_no)
      or exists (select 1 from task_subs where student_no = p_no)
      or exists (select 1 from feedback where student_no = p_no)
      or exists (select 1 from work where student_no = p_no)
      or exists (select 1 from live_seen where student_no = p_no)
      or exists (select 1 from focus_notes where student_no = p_no)
      or exists (select 1 from teacher_notes where student_no = p_no);  -- 수업반 명단(class_members)은 기록이 아님
$$;

-- 학생 확인: {"status":"ok"} / {"status":"new"}(비밀번호를 아직 안 정함) / {"error":...}
create or replace function public.eum_student_verify(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no   text := left(trim(coalesce(p_no, '')), 20);
  v_name text := left(trim(coalesce(p_name, '')), 30);
  n      text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  s      public.students%rowtype;
  v      jsonb;
  -- 명단에 있는지 알 수 없게 같은 말로
  fail constant text := '학번 · 이름 · 비밀번호를 확인해 주세요. 여러 번 틀리면 잠깐 잠겨요.';
begin
  if v_no !~ '^[0-9]{3,10}$' or n = '' then return jsonb_build_object('error', '학번과 이름을 넣어 주세요.'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.'); end if;
  if not exists (select 1 from eum_roster r where r.student_no = v_no and regexp_replace(r.student_name, '\s', '', 'g') = n) then
    return jsonb_build_object('error', fail);
  end if;
  select * into s from students where student_no = v_no;
  if not found then return jsonb_build_object('status', 'new'); end if;
  if regexp_replace(s.student_name, '\s', '', 'g') <> n then return jsonb_build_object('error', fail); end if;
  -- 수학 가입 기간과 상관없이
  if s.pin_hash is null then return jsonb_build_object('status', 'new'); end if;
  -- 틀린 횟수 · 잠금은 수학앱과 같은 것을 씀
  v := public.check_student(v_no, v_name, p_pin, false);
  if v ? 'error' then
    if v ->> 'error' like '%잠겼%' then return v; end if;
    return jsonb_build_object('error', fail);
  end if;
  return jsonb_build_object('status', v ->> 'status');
end $$;
revoke all on function public.eum_has_math_record(text), public.eum_student_verify(text, text, text) from public, anon, authenticated;

-- ── 학생 (로그인 없이 부름) ──
create or replace function public.eum_student_login(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.eum_student_verify(p_no, p_name, p_pin);
end $$;

create or replace function public.eum_student_signup(p_no text, p_name text, p_code text, p_pin text, p_consent_ver int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no   text := left(trim(coalesce(p_no, '')), 20);
  v_name text := left(trim(coalesce(p_name, '')), 30);
  n      text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  v_code text := upper(regexp_replace(left(coalesce(p_code, ''), 30), '\s', '', 'g'));
  v_try bigint;
  v_ban int;
  v_reason text;
  s public.students%rowtype;
  v_exists boolean;
  fail constant text := '가입하지 못했어요. 학번 · 이름 · 반 코드를 확인해 주세요.';
begin
  if v_no !~ '^[0-9]{3,10}$' or n = '' or v_code = '' then return jsonb_build_object('error', '학번 · 이름 · 반 코드를 넣어 주세요.'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.'); end if;
  if p_consent_ver is null or p_consent_ver not between 1 and 100 then return jsonb_build_object('error', '동의해야 가입할 수 있어요.'); end if;

  perform pg_advisory_xact_lock(hashtext('eum_student_signup'));
  delete from eum_code_tries where at < now() - interval '10 minutes';
  if (select count(*) from eum_code_tries where student_no = v_no) >= 5
     or (select count(*) from eum_code_tries) >= 200 then
    return jsonb_build_object('error', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.');
  end if;
  -- 먼저 적어 두고, 명단 · 코드가 맞으면 지움 (실패는 예외가 아니라 반환이라 기록이 남음)
  insert into eum_code_tries (student_no) values (v_no) returning id into v_try;

  select r.ban into v_ban from eum_roster r
   where r.student_no = v_no and regexp_replace(r.student_name, '\s', '', 'g') = n;
  if v_ban is null or not exists (select 1 from eum_codes c where c.ban = v_ban and upper(c.code) = v_code) then
    return jsonb_build_object('error', fail);
  end if;
  delete from eum_code_tries where id = v_try;

  v_reason := public.easy_pin_reason(p_pin, v_no);
  if v_reason is not null then return jsonb_build_object('error', v_reason); end if;

  select * into s from students where student_no = v_no for update;
  v_exists := found;
  if v_exists and regexp_replace(s.student_name, '\s', '', 'g') <> n then
    return jsonb_build_object('error', '수학 한 걸음에 등록된 이름과 달라요. 수학 선생님께 말씀해 주세요.');
  end if;
  if v_exists and s.pin_hash is not null then
    return jsonb_build_object('error', '이미 비밀번호가 있어요. 처음 화면에서 그 비밀번호로 로그인해 주세요.');
  end if;
  if public.eum_has_math_record(v_no) then
    return jsonb_build_object('error', '이 학번에는 수학 기록이 있어요. 수학 선생님께 말씀해 주세요.');
  end if;

  if v_exists then
    update students set pin_hash = crypt(p_pin, gen_salt('bf', 8)), failed_count = 0, locked_until = null where student_no = v_no;
  else
    insert into students (student_no, student_name, pin_hash)
      values (v_no, v_name, crypt(p_pin, gen_salt('bf', 8)))
      on conflict (student_no) do nothing;
    if not found then return jsonb_build_object('error', '다시 로그인해 주세요.'); end if;
  end if;
  update eum_roster set consent_ver = p_consent_ver, consent_at = now(), joined_at = now() where student_no = v_no;
  return jsonb_build_object('status', 'ok');
end $$;

-- 내 화면: 이름 · 반 (+ 이음 동의 판)
create or replace function public.eum_student_home(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; r public.eum_roster%rowtype;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select * into r from eum_roster where student_no = trim(p_no);
  return jsonb_build_object('name', r.student_name, 'ban', r.ban, 'consent_ver', coalesce(r.consent_ver, 0));
end $$;

-- 수학앱에서 이미 가입한 학생이 이음에 처음 들어올 때의 동의
create or replace function public.eum_student_consent(p_no text, p_name text, p_pin text, p_ver int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  if p_ver is null or p_ver not between 1 and 100 then return jsonb_build_object('error', '동의해야 쓸 수 있어요.'); end if;
  update eum_roster set consent_ver = greatest(coalesce(consent_ver, 0), p_ver), consent_at = now(),
         joined_at = coalesce(joined_at, now())
   where student_no = trim(p_no);
  return jsonb_build_object('ok', true);
end $$;

-- ── 교사: 학생 암호 초기화 (그 반을 고칠 수 있는 이음 교사만) ──
create or replace function public.eum_student_reset_pin(p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_no text := trim(coalesce(p_no, ''));
  r public.eum_roster%rowtype;
  s public.students%rowtype;
begin
  select * into r from eum_roster where student_no = v_no;
  if not found or not public.eum_can_edit(r.ban) then raise exception '이 학생의 암호를 초기화할 수 없어요.'; end if;
  select * into s from students where student_no = v_no for update;
  if not found then raise exception '아직 비밀번호를 만들지 않은 학생이에요.'; end if;
  if public.eum_has_math_record(v_no) then
    raise exception '수학 기록이 있는 학생이라 여기서 초기화할 수 없어요. 수학 선생님께 말씀해 주세요.';
  end if;
  if regexp_replace(s.student_name, '\s', '', 'g') <> regexp_replace(r.student_name, '\s', '', 'g') then
    raise exception '수학 한 걸음에 등록된 이름과 달라요. 수학 선생님께 말씀해 주세요.';
  end if;
  update students set pin_hash = null, failed_count = 0, locked_until = null where student_no = v_no;
  update eum_roster set joined_at = null where student_no = v_no;
  delete from eum_code_tries where student_no = v_no;
end $$;

-- ── 실행 권한 ──
revoke all on function
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, text, int),
  public.eum_student_home(text, text, text), public.eum_student_consent(text, text, text, int),
  public.eum_student_reset_pin(text)
  from public, anon, authenticated;
-- authenticated 도: 같은 브라우저에 교사 로그인이 남아 있어도 학생 화면이 동작하게
grant execute on function
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, text, int),
  public.eum_student_home(text, text, text), public.eum_student_consent(text, text, text, int)
  to anon, authenticated;
grant execute on function public.eum_student_reset_pin(text) to authenticated;
