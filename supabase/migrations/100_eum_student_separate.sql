-- 이음: 학생 계정을 수학 한 걸음과 분리. 여러 번 실행해도 안전.
-- 순서: 078 · 080 · 085(반 수) · 092 다음. 080 이나 092 를 다시 돌리면 옛 함수 · 트리거가 되살아나므로 이 파일도 다시.
-- 이음 학생 비밀번호는 eum_students 에만. 수학앱 students 는 읽지도 바꾸지도 않음(수학앱 동작은 그대로).
-- 수학 비밀번호를 옮기지 않음: 이음을 쓰던 학생은 '가입 받기'를 연 동안 다시 가입.
-- 가입은 수학앱과 같은 방식: 교사가 '가입 받기'를 연 24시간 동안 학번 · 이름 · 4자리 → 바로 사용.
-- 비밀번호를 초기화한 학생은 가입 기간이 아니어도 새로 정할 수 있음(수학앱과 같음).
-- 078~099 의 학생 함수들이 eum_student_verify(학번, 이름, 비밀번호)를 그대로 부름.

-- ── 092 (선생님 승인) 걷어내기 ──
drop trigger if exists eum_students_drop_signup on public.students;
drop trigger if exists eum_roster_drop_signup on public.eum_roster;
drop function if exists public.eum_students_drop_signup();
drop function if exists public.eum_roster_drop_signup();
drop function if exists public.eum_student_signups_list();
drop function if exists public.eum_student_approve(text);
drop function if exists public.eum_student_reject(text);
drop table if exists public.eum_student_signups;
drop function if exists public.eum_student_signup(text, text, text, text, int);  -- 080 의 반 코드 가입

-- ── 표 (화면에서 직접 읽고 쓸 수 없음) ──
create table if not exists public.eum_students (
  student_no   text primary key check (student_no ~ '^[0-9]{3,10}$'),
  pin_hash     text,                  -- null = 선생님이 초기화함
  failed_count int not null default 0,
  locked_until timestamptz,
  created_at   timestamptz not null default now()
);
alter table public.eum_students enable row level security;
revoke all on public.eum_students from public, anon, authenticated;

-- 이음만의 가입 받기 기간 (수학앱 app_settings 와 따로)
create table if not exists public.eum_signup_window (
  id         int primary key default 1 check (id = 1),
  open_until timestamptz
);
insert into public.eum_signup_window (id) values (1) on conflict (id) do nothing;
alter table public.eum_signup_window enable row level security;
revoke all on public.eum_signup_window from public, anon, authenticated;

-- 명단에서 빠지거나 같은 학번의 이름이 바뀌면(새 학년) 이음 비밀번호를 지움
create or replace function public.eum_roster_drop_student()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from eum_students where student_no = old.student_no;
  elsif new.student_no <> old.student_no
     or regexp_replace(new.student_name, '\s', '', 'g') <> regexp_replace(old.student_name, '\s', '', 'g') then
    delete from eum_students where student_no in (old.student_no, new.student_no);
  end if;
  return null;
end $$;
revoke all on function public.eum_roster_drop_student() from public, anon, authenticated;
drop trigger if exists eum_roster_drop_student on public.eum_roster;
create trigger eum_roster_drop_student after delete or update of student_no, student_name on public.eum_roster
  for each row execute function public.eum_roster_drop_student();

-- 전에 수학 비밀번호로 가입했던 표시를 지움 (이음에 다시 가입해야 '가입')
update public.eum_roster r set joined_at = null
 where r.joined_at is not null
   and not exists (select 1 from public.eum_students s where s.student_no = r.student_no and s.pin_hash is not null);

-- ── 안에서만 쓰는 함수 ──
create or replace function public.eum_student_signup_open()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select open_until > now() from eum_signup_window where id = 1), false);
$$;

-- 학생 확인: {"status":"ok"} / {"status":"new"}(지금 비밀번호를 정할 수 있음) / {"error":...}
create or replace function public.eum_student_verify(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no    text := left(trim(coalesce(p_no, '')), 20);
  n       text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  s       public.eum_students%rowtype;
  v_has   boolean;
  v_name  text;
  v_match boolean;
  v_fail  int;
  fail   constant text := '학번 · 이름 · 비밀번호를 확인해 주세요. 여러 번 틀리면 잠깐 잠겨요.';
  closed constant text := '지금은 새로 가입할 수 없어요. 처음이면 담임 선생님께 말씀해 주세요. (학번을 잘못 넣지 않았는지도 확인해 주세요)';
begin
  if v_no !~ '^[0-9]{3,10}$' or n = '' then return jsonb_build_object('error', '학번과 이름을 넣어 주세요.'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.'); end if;

  select * into s from eum_students where student_no = v_no for update;
  v_has := found;
  select student_name into v_name from eum_roster where student_no = v_no;
  v_match := v_name is not null and regexp_replace(v_name, '\s', '', 'g') = n;

  if not v_has then
    if not public.eum_student_signup_open() then return jsonb_build_object('error', closed); end if;
    if v_name is not null and not v_match then return jsonb_build_object('error', fail); end if;
    return jsonb_build_object('status', 'new');
  end if;
  -- 이름은 비밀번호보다 먼저 확인하고, 틀린 횟수에는 넣지 않음 (수학앱과 같음)
  if not v_match then return jsonb_build_object('error', fail); end if;
  if s.pin_hash is null then return jsonb_build_object('status', 'new'); end if;

  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('error', '비밀번호를 여러 번 틀려서 잠겼어요. '
      || ceil(extract(epoch from s.locked_until - now()) / 60)::int || '분 뒤에 다시 하거나 담임 선생님께 초기화를 부탁해 주세요.');
  end if;
  if s.pin_hash = crypt(p_pin, s.pin_hash) then
    update eum_students set failed_count = 0, locked_until = null where student_no = v_no;
    return jsonb_build_object('status', 'ok');
  end if;
  -- 틀린 횟수는 맞힐 때까지 누적: 5번째 10분, 10·15·…번째 1시간 (수학앱과 같음)
  v_fail := s.failed_count + 1;
  update eum_students
     set failed_count = v_fail,
         locked_until = case when v_fail % 5 = 0
                             then now() + case when v_fail >= 10 then interval '1 hour' else interval '10 minutes' end
                        end
   where student_no = v_no;
  if v_fail % 5 = 0 then
    return jsonb_build_object('error', '비밀번호를 ' || v_fail || '번 틀려서 '
      || case when v_fail >= 10 then '1시간' else '10분' end || ' 동안 잠겼어요. 잊었으면 담임 선생님께 초기화를 부탁해 주세요.');
  end if;
  return jsonb_build_object('error', fail);
end $$;

-- ── 학생 (로그인 없이 부름) ──
create or replace function public.eum_student_login(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.eum_student_verify(p_no, p_name, p_pin);
end $$;

-- 실패는 예외가 아니라 {"error"} 로 돌려줌 (틀린 기록이 남게)
create or replace function public.eum_student_signup(p_no text, p_name text, p_pin text, p_consent_ver int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no     text := left(trim(coalesce(p_no, '')), 20);
  v_name   text := left(trim(coalesce(p_name, '')), 30);
  n        text := regexp_replace(left(trim(coalesce(p_name, '')), 30), '\s', '', 'g');
  s        public.eum_students%rowtype;
  v_reset  boolean;
  r        public.eum_roster%rowtype;
  v_listed boolean;
  v_ban    int;
  v_reason text;
begin
  if v_no !~ '^[0-9]{3,10}$' or n = '' then return jsonb_build_object('error', '학번과 이름을 넣어 주세요.'); end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then return jsonb_build_object('error', '비밀번호는 숫자 4자리예요.'); end if;
  if p_consent_ver is null or p_consent_ver not between 1 and 100 then return jsonb_build_object('error', '동의해야 가입할 수 있어요.'); end if;

  perform pg_advisory_xact_lock(hashtext('eum_student_signup'));
  -- 틀린 신청만 셈: 학번마다 10분에 5번, 모두 200번
  delete from eum_code_tries where at < now() - interval '10 minutes';
  if (select count(*) from eum_code_tries where student_no = v_no) >= 5
     or (select count(*) from eum_code_tries) >= 200 then
    return jsonb_build_object('error', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.');
  end if;

  select * into s from eum_students where student_no = v_no for update;
  v_reset := found;
  if v_reset and s.pin_hash is not null then
    insert into eum_code_tries (student_no) values (v_no);
    return jsonb_build_object('error', '이미 가입한 학번이에요. 로그인해 주세요. 내가 가입한 게 아니면 담임 선생님께 말씀해 주세요.');
  end if;
  if not v_reset and not public.eum_student_signup_open() then
    return jsonb_build_object('error', '지금은 새로 가입할 수 없어요. 처음이면 담임 선생님께 말씀해 주세요.');
  end if;

  select * into r from eum_roster where student_no = v_no for update;
  v_listed := found;
  if (v_listed and regexp_replace(r.student_name, '\s', '', 'g') <> n) or (v_reset and not v_listed) then
    insert into eum_code_tries (student_no) values (v_no);
    return jsonb_build_object('error', '명단의 이름과 달라요. 학번 · 이름을 확인하고, 맞으면 담임 선생님께 말씀해 주세요.');
  end if;

  v_reason := public.easy_pin_reason(p_pin, v_no);
  if v_reason is not null then return jsonb_build_object('error', v_reason); end if;

  if not v_listed then
    -- 학번 5자리: 학년 1 · 반 2 · 번호 2
    if v_no ~ '^[0-9]{5}$' then v_ban := substr(v_no, 2, 2)::int; end if;
    if v_ban is null or v_ban < 1 or v_ban > public.eum_classes() then
      insert into eum_code_tries (student_no) values (v_no);
      return jsonb_build_object('error', '학번을 확인해 주세요. (5자리, 예: 30101)');
    end if;
    -- 아무 학번이나 계속 만드는 것을 막음
    if (select count(*) from eum_roster where ban = v_ban) >= 60 then
      return jsonb_build_object('error', '이 반 명단이 가득 찼어요. 담임 선생님께 말씀해 주세요.');
    end if;
    insert into eum_roster (student_no, student_name, ban) values (v_no, v_name, v_ban);
  end if;

  -- 이미 있는 비밀번호는 덮어쓰지 않음
  insert into eum_students as e (student_no, pin_hash)
    values (v_no, crypt(p_pin, gen_salt('bf', 8)))
    on conflict (student_no) do update
      set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null
      where e.pin_hash is null;
  update eum_roster set consent_ver = p_consent_ver, consent_at = now(), joined_at = now() where student_no = v_no;
  delete from eum_code_tries where student_no = v_no;
  return jsonb_build_object('status', 'ok');
end $$;

-- ── 교사: 가입 받기 (이음 관리자 · 부장 · 담임) ──
create or replace function public.eum_student_signup_window()
returns timestamptz language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.eum_role(), '') not in ('관리자', '부장', '담임') then
    raise exception '부장 · 담임 선생님만 볼 수 있어요.';
  end if;
  return (select open_until from eum_signup_window where id = 1 and open_until > now());
end $$;

-- 열기(24시간) / 닫기. 닫히는 시각을 돌려줌 (닫으면 null)
create or replace function public.eum_set_student_signup(p_open boolean)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v timestamptz;
begin
  if coalesce(public.eum_role(), '') not in ('관리자', '부장', '담임') then
    raise exception '부장 · 담임 선생님만 바꿀 수 있어요.';
  end if;
  insert into eum_signup_window (id) values (1) on conflict (id) do nothing;
  update eum_signup_window set open_until = case when p_open then now() + interval '1 day' end where id = 1
  returning open_until into v;
  return v;
end $$;

-- ── 교사: 비밀번호 초기화 (그 반을 고칠 수 있는 이음 교사만) ──
create or replace function public.eum_student_reset_pin(p_no text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_no text := trim(coalesce(p_no, ''));
  r public.eum_roster%rowtype;
begin
  select * into r from eum_roster where student_no = v_no;
  if not found or not public.eum_can_edit(r.ban) then raise exception '이 학생의 비밀번호를 초기화할 수 없어요.'; end if;
  update eum_students set pin_hash = null, failed_count = 0, locked_until = null
   where student_no = v_no and pin_hash is not null;
  if not found then raise exception '아직 비밀번호를 만들지 않은 학생이에요.'; end if;
  update eum_roster set joined_at = null where student_no = v_no;
  delete from eum_code_tries where student_no = v_no;
end $$;

drop function if exists public.eum_has_math_record(text);

-- ── 실행 권한 ──
revoke all on function
  public.eum_student_signup_open(), public.eum_student_verify(text, text, text),
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, int),
  public.eum_student_signup_window(), public.eum_set_student_signup(boolean), public.eum_student_reset_pin(text)
  from public, anon, authenticated;
-- authenticated 도: 같은 브라우저에 교사 로그인이 남아 있어도 학생 화면이 동작하게
grant execute on function
  public.eum_student_login(text, text, text), public.eum_student_signup(text, text, text, int)
  to anon, authenticated;
grant execute on function
  public.eum_student_signup_window(), public.eum_set_student_signup(boolean), public.eum_student_reset_pin(text)
  to authenticated;

notify pgrst, 'reload schema';
