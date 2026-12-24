-- 이음(학년부 앱) 2단계: 교사 가입 신청 · 승인 · 관리. 여러 번 실행해도 안전.
-- 이음 교사는 수학앱 teachers 표에 넣지 않는다. (예외: create_colleague 에서 담당 교사가 암호를 알고 동료로 더할 때만)

-- 신청할 때 이미 로그인 계정이 있어 암호를 확인했으면 그 계정 id (없던 이름이면 null)
alter table public.eum_signups add column if not exists uid uuid;

-- 가입 시도 횟수 (10분당 60회). 화면에서 직접 읽고 쓸 수 없음
create table if not exists public.eum_signup_tries (
  at timestamptz not null default now()
);
alter table public.eum_signup_tries add column if not exists email text;
alter table public.eum_signup_tries enable row level security;
revoke all on public.eum_signup_tries from anon, authenticated;

-- ── 가입 신청 ──
-- 실패는 {"error": ...} 로 돌려줌 (예외를 던지면 시도 횟수 기록까지 취소됨)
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
  if p_ban is not null and (p_ban < 1 or p_ban > 10) then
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

-- ── 승인 (부장 · 관리자) ──
create or replace function public.eum_list_signups()
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', s.email, 'name', s.name, 'ban', s.ban,
      'created_at', s.created_at, 'had_account', s.uid is not null) order by s.created_at)
    from public.eum_signups s), '[]'::jsonb);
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
  if p_ban is not null and (p_ban < 1 or p_ban > 10) then raise exception '담당 반을 다시 골라 주세요.'; end if;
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

create or replace function public.eum_reject(p_email text)
 returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  delete from public.eum_signups where email = lower(trim(coalesce(p_email, '')));
  if not found then raise exception '이미 처리된 신청이에요. 새로고침해 주세요.'; end if;
end $$;

-- ── 교사 관리 (부장 · 관리자. 관리자 계정은 관리자만) ──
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
  if p_ban is not null and (p_ban < 1 or p_ban > 10) then raise exception '담당 반을 다시 골라 주세요.'; end if;
  if p_role = '담임' and p_ban is null then raise exception '담임은 담당 반을 골라 주세요.'; end if;
  update public.eum_staff set role = p_role, ban = case when p_role in ('담임', '관리자') then p_ban end where email = e;
end $$;

create or replace function public.eum_set_active(p_email text, p_on boolean)
 returns void language plpgsql security definer set search_path to 'public' as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  old text;
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  if p_on is null then raise exception '입력 값이 올바르지 않아요.'; end if;
  select role into old from public.eum_staff where email = e;
  if not found then raise exception '교사를 찾지 못했어요. 새로고침해 주세요.'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception '본인 계정은 중지할 수 없어요.'; end if;
  if old = '관리자' and public.eum_role() <> '관리자' then raise exception '관리자 계정은 관리자만 바꿀 수 있어요.'; end if;
  update public.eum_staff set active = p_on where email = e;
end $$;

create or replace function public.eum_reset_pw(p_email text, p_pw text)
 returns void language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  old text;
  uid uuid;
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  select role into old from public.eum_staff where email = e;
  if not found then raise exception '교사를 찾지 못했어요. 새로고침해 주세요.'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception '본인 암호는 ''암호 바꾸기''에서 바꿔 주세요.'; end if;
  if old = '관리자' and public.eum_role() <> '관리자' then raise exception '관리자 계정은 관리자만 바꿀 수 있어요.'; end if;
  -- 수학앱 교사(학생 풀이가 보이는 계정)의 암호는 여기서 절대 바꾸지 않음
  if exists (select 1 from public.teachers t where lower(t.email) = e) or e not like '%@t.mathquiz.app' then
    raise exception '수학 한 걸음 교사 계정의 암호는 여기서 바꿀 수 없어요.';
  end if;
  if char_length(coalesce(p_pw, '')) < 8 or char_length(p_pw) > 100 then raise exception '암호는 8자 이상 100자 이하로 정해 주세요.'; end if;
  update auth.users set encrypted_password = crypt(p_pw, gen_salt('bf')), updated_at = now()
    where lower(email) = e returning id into uid;
  if uid is null then raise exception '로그인 계정이 없어요.'; end if;
  delete from auth.sessions where user_id = uid;   -- 로그인해 둔 기기는 다시 로그인
end $$;

create or replace function public.eum_remove(p_email text)
 returns void language plpgsql security definer set search_path to 'public' as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  old text;
begin
  perform pg_advisory_xact_lock(hashtext('eum_staff'));
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  select role into old from public.eum_staff where email = e;
  if not found then raise exception '교사를 찾지 못했어요. 새로고침해 주세요.'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception '본인 계정은 삭제할 수 없어요.'; end if;
  if old = '관리자' and public.eum_role() <> '관리자' then raise exception '관리자 계정은 관리자만 바꿀 수 있어요.'; end if;
  delete from public.eum_staff where email = e;
  delete from public.eum_signups where email = e;
  -- 로그인 계정은 이름 계정이고 수학앱 교사가 아닐 때만 지움
  if e like '%@t.mathquiz.app' and not exists (select 1 from public.teachers t where lower(t.email) = e) then
    delete from auth.users u where lower(u.email) = e;
  end if;
end $$;

-- ── 수학앱 동료 교사 함수 (070) 고침: 계정을 이음과 같이 씀 ──
create or replace function public.create_colleague(p_name text, p_pw text)
 returns text language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  n text := regexp_replace(coalesce(p_name, ''), '\s', '', 'g');
  e text;
  h text;
  uid uuid := gen_random_uuid();
begin
  if not public.is_owner() then raise exception '보기 권한 계정은 바꿀 수 없어요.'; end if;
  if char_length(n) < 1 or char_length(n) > 10 then raise exception '이름은 1~10글자로 넣어 주세요.'; end if;
  if n ~ '@' then raise exception '이름에는 @를 넣을 수 없어요.'; end if;
  if char_length(coalesce(p_pw, '')) < 6 then raise exception '비밀번호는 6글자 이상으로 정해 주세요.'; end if;
  e := public.colleague_email(n);
  if not exists (select 1 from public.teachers t where lower(t.email) = e)
     and exists (select 1 from public.eum_staff s where s.email = e) then
    select u.encrypted_password into h from auth.users u where lower(u.email) = e limit 1;
    if found then
      -- 이음에서 이미 만든 계정: 그 암호를 알 때만 보기 권한을 더함 (암호는 그대로)
      if h is distinct from crypt(p_pw, h) then
        raise exception '이음에서 쓰는 이름이에요. 그 선생님이 이음에서 쓰는 비밀번호를 넣거나, 이름을 다르게 넣어 주세요.';
      end if;
      insert into public.teachers (email, role, name) values (e, 'viewer', n);
      return e;
    end if;
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = e) or exists (select 1 from public.teachers t where lower(t.email) = e) then
    raise exception '같은 이름의 동료가 이미 있어요. ''%2''처럼 다르게 넣어 주세요.', n;
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e, crypt(p_pw, gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', n), now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  insert into public.teachers (email, role, name) values (e, 'viewer', n);
  return e;
end $$;

-- 빼기: 이름으로 만든 계정은 로그인 계정까지 지움 (이음에서 쓰는 계정 · 이메일로 만든 예전 계정은 그대로 둠)
create or replace function public.remove_colleague(p_email text)
 returns void language plpgsql security definer set search_path to 'public' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_owner() then raise exception '보기 권한 계정은 바꿀 수 없어요.'; end if;
  delete from public.teachers t where lower(t.email) = e and t.role = 'viewer';
  if found and e like '%@t.mathquiz.app' and not exists (select 1 from public.eum_staff s where s.email = e) then
    delete from auth.users u where lower(u.email) = e;
  end if;
end $$;

-- ── 실행 권한 ──
revoke all on function
  public.eum_signup(text, int, text), public.eum_list_signups(), public.eum_approve(text, text, int), public.eum_reject(text),
  public.eum_set_role(text, text, int), public.eum_set_active(text, boolean), public.eum_reset_pw(text, text), public.eum_remove(text),
  public.create_colleague(text, text), public.remove_colleague(text)
  from public, anon;
grant execute on function public.eum_signup(text, int, text) to anon, authenticated;
grant execute on function
  public.eum_list_signups(), public.eum_approve(text, text, int), public.eum_reject(text),
  public.eum_set_role(text, text, int), public.eum_set_active(text, boolean), public.eum_reset_pw(text, text), public.eum_remove(text),
  public.create_colleague(text, text), public.remove_colleague(text)
  to authenticated;
