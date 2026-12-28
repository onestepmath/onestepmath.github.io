-- 이음: 학생 처음 가입을 '반 코드'에서 '선생님 승인'으로. 여러 번 실행해도 안전.
-- 순서: 080, 085 다음에 실행. 080 을 다시 돌리면 옛 반 코드 가입 함수가 되살아나므로 이 파일도 다시.
-- 학생은 학년 명단(eum_roster)의 학번 · 이름이 맞아야 신청할 수 있고, 승인 전에는 students 에 아무것도 넣지 않음.
-- eum_codes 표는 남겨 둠(쓰는 함수 없음). eum_code_tries 는 틀린 기록(10분)으로 계속 씀.

-- 승인을 기다리는 가입 신청. 비밀번호 해시가 있어 화면에서 직접 읽고 쓸 수 없음(정책 · 권한 없음)
create table if not exists public.eum_student_signups (
  student_no   text primary key check (student_no ~ '^[0-9]{3,10}$'),
  student_name text not null check (char_length(student_name) between 1 and 30),
  pin_hash     text not null,
  consent_ver  int not null,
  consent_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
alter table public.eum_student_signups enable row level security;
revoke all on public.eum_student_signups from anon, authenticated;

-- ── 남는 신청 정리 ──
-- 명단에서 빼거나, 같은 학번의 이름이 바뀌면 신청을 지움
create or replace function public.eum_roster_drop_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from eum_student_signups where student_no = old.student_no;
  elsif new.student_no <> old.student_no
     or regexp_replace(new.student_name, '\s', '', 'g') <> regexp_replace(old.student_name, '\s', '', 'g') then
    delete from eum_student_signups where student_no in (old.student_no, new.student_no);
  end if;
  return null;
end $$;
revoke all on function public.eum_roster_drop_signup() from public, anon, authenticated;
drop trigger if exists eum_roster_drop_signup on public.eum_roster;
create trigger eum_roster_drop_signup after delete or update of student_no, student_name on public.eum_roster
  for each row execute function public.eum_roster_drop_signup();

-- 수학앱에서 학생을 지우거나 학번을 바꾸거나 비밀번호를 정하면 신청은 필요 없어짐 (수학앱 동작은 그대로)
create or replace function public.eum_students_drop_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from eum_student_signups where student_no = old.student_no;
    return null;
  end if;
  if tg_op = 'UPDATE' and new.student_no <> old.student_no then
    delete from eum_student_signups where student_no in (old.student_no, new.student_no);
  elsif new.pin_hash is not null then
    delete from eum_student_signups where student_no = new.student_no;
  end if;
  return null;
end $$;
revoke all on function public.eum_students_drop_signup() from public, anon, authenticated;
drop trigger if exists eum_students_drop_signup on public.students;
create trigger eum_students_drop_signup after insert or delete or update of student_no, pin_hash on public.students
  for each row execute function public.eum_students_drop_signup();

-- ── 학생 (로그인 없이 부름) ──
drop function if exists public.eum_student_signup(text, text, text, text, int);

-- 080 과 같고, 처음인 학생이 신청 중이며 비밀번호가 신청과 맞으면 {"status":"wait"}
create or replace function public.eum_student_login(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no text := left(trim(coalesce(p_no, '')), 20);
  n    text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  v    jsonb;
  q    public.eum_student_signups%rowtype;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ->> 'status' is distinct from 'new' then return v; end if;
  perform pg_advisory_xact_lock(hashtext('eum_student_signup'));
  select * into q from eum_student_signups
   where student_no = v_no and regexp_replace(student_name, '\s', '', 'g') = n;
  if not found then return v; end if;
  -- 기다리는 동안 비밀번호를 계속 넣어 알아내지 못하게: 10분에 5번
  delete from eum_code_tries where at < now() - interval '10 minutes';
  if (select count(*) from eum_code_tries where student_no = v_no) >= 5 then
    return jsonb_build_object('error', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.');
  end if;
  if q.pin_hash = crypt(p_pin, q.pin_hash) then return jsonb_build_object('status', 'wait'); end if;
  insert into eum_code_tries (student_no) values (v_no);
  return v;
end $$;

create or replace function public.eum_student_signup(p_no text, p_name text, p_pin text, p_consent_ver int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no   text := left(trim(coalesce(p_no, '')), 20);
  v_name text := left(trim(coalesce(p_name, '')), 30);
  n      text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  v_try bigint;
  v_reason text;
  s public.students%rowtype;
  v_exists boolean;
  fail constant text := '신청하지 못했어요. 학번 · 이름을 확인해 주세요.';
begin
  if v_no !~ '^[0-9]{3,10}$' or n = '' then return jsonb_build_object('error', '학번과 이름을 넣어 주세요.'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.'); end if;
  if p_consent_ver is null or p_consent_ver not between 1 and 100 then return jsonb_build_object('error', '동의해야 가입할 수 있어요.'); end if;

  perform pg_advisory_xact_lock(hashtext('eum_student_signup'));
  delete from eum_code_tries where at < now() - interval '10 minutes';
  if (select count(*) from eum_code_tries where student_no = v_no) >= 5
     or (select count(*) from eum_code_tries) >= 200 then
    return jsonb_build_object('error', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.');
  end if;
  -- 먼저 적어 두고, 명단이 맞으면 지움 (실패는 예외가 아니라 반환이라 기록이 남음)
  insert into eum_code_tries (student_no) values (v_no) returning id into v_try;
  if not exists (select 1 from eum_roster r where r.student_no = v_no and regexp_replace(r.student_name, '\s', '', 'g') = n) then
    return jsonb_build_object('error', fail);
  end if;
  delete from eum_code_tries where id = v_try;

  v_reason := public.easy_pin_reason(p_pin, v_no);
  if v_reason is not null then return jsonb_build_object('error', v_reason); end if;

  select * into s from students where student_no = v_no;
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

  -- 이미 신청이 있으면 덮어쓰지 않음 (남이 비밀번호를 바꿔치기하지 못하게)
  insert into eum_student_signups (student_no, student_name, pin_hash, consent_ver)
    values (v_no, v_name, crypt(p_pin, gen_salt('bf', 8)), p_consent_ver)
    on conflict (student_no) do nothing;
  if not found then
    return jsonb_build_object('error', '이미 가입 신청이 있어요. 비밀번호를 잘못 넣었거나 내가 신청한 게 아니면 담임 선생님께 말씀해 주세요.');
  end if;
  return jsonb_build_object('status', 'wait');
end $$;

-- ── 교사: 신청 목록 · 승인 · 거절 (그 반을 고칠 수 있는 이음 교사만) ──
create or replace function public.eum_student_signups_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
        'student_no', r.student_no, 'student_name', r.student_name, 'ban', r.ban) order by r.ban, r.student_no), '[]'::jsonb)
    from eum_student_signups q join eum_roster r on r.student_no = q.student_no
   where public.eum_can_edit(r.ban));
end $$;

create or replace function public.eum_student_approve(p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_no text := trim(coalesce(p_no, ''));
  r public.eum_roster%rowtype;
  q public.eum_student_signups%rowtype;
  s public.students%rowtype;
  v_exists boolean;
  n text;
begin
  perform pg_advisory_xact_lock(hashtext('eum_student_signup'));
  select * into r from eum_roster where student_no = v_no for update;
  if not found or not public.eum_can_edit(r.ban) then raise exception '이 학생의 신청은 승인할 수 없어요.'; end if;
  select * into q from eum_student_signups where student_no = v_no for update;
  if not found then raise exception '이미 처리된 신청이에요. 새로고침해 주세요.'; end if;
  n := regexp_replace(r.student_name, '\s', '', 'g');
  if regexp_replace(q.student_name, '\s', '', 'g') <> n then raise exception '명단의 이름과 달라요. 거절하고 다시 신청을 받아 주세요.'; end if;
  select * into s from students where student_no = v_no for update;
  v_exists := found;
  if v_exists and regexp_replace(s.student_name, '\s', '', 'g') <> n then
    raise exception '수학 한 걸음에 등록된 이름과 달라요. 수학 선생님께 말씀해 주세요.';
  end if;
  if v_exists and s.pin_hash is not null then raise exception '이미 비밀번호가 있는 학생이에요. 거절해 주세요.'; end if;
  if public.eum_has_math_record(v_no) then raise exception '이 학번에는 수학 기록이 있어요. 수학 선생님께 말씀해 주세요.'; end if;

  if v_exists then
    update students set pin_hash = q.pin_hash, failed_count = 0, locked_until = null where student_no = v_no;
  else
    insert into students (student_no, student_name, pin_hash)
      values (v_no, q.student_name, q.pin_hash)
      on conflict (student_no) do nothing;
    if not found then raise exception '새로고침한 뒤 다시 승인해 주세요.'; end if;
  end if;
  update eum_roster set consent_ver = q.consent_ver, consent_at = q.consent_at, joined_at = now() where student_no = v_no;
  delete from eum_student_signups where student_no = v_no;
  delete from eum_code_tries where student_no = v_no;
end $$;

create or replace function public.eum_student_reject(p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_no text := trim(coalesce(p_no, ''));
  r public.eum_roster%rowtype;
begin
  select * into r from eum_roster where student_no = v_no;
  if not found or not public.eum_can_edit(r.ban) then raise exception '이 학생의 신청은 거절할 수 없어요.'; end if;
  delete from eum_student_signups where student_no = v_no;
  delete from eum_code_tries where student_no = v_no;
end $$;

-- ── 실행 권한 ──
revoke all on function
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, int),
  public.eum_student_signups_list(), public.eum_student_approve(text), public.eum_student_reject(text)
  from public, anon, authenticated;
-- authenticated 도: 같은 브라우저에 교사 로그인이 남아 있어도 학생 화면이 동작하게
grant execute on function
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, int)
  to anon, authenticated;
grant execute on function
  public.eum_student_signups_list(), public.eum_student_approve(text), public.eum_student_reject(text)
  to authenticated;

notify pgrst, 'reload schema';
