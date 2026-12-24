-- 이음(학년부 앱) 1단계: 로그인용 표와 권한. 여러 번 실행해도 안전.
-- 이음 교사는 수학앱 teachers 표에 넣지 않는다 (넣으면 학생 풀이 · 성적이 보임).
-- 표를 고치는 함수(가입 · 승인 · 학생 로그인)는 다음 단계에서 만든다.

create table if not exists public.eum_staff (
  email    text primary key check (email = lower(email)),
  name     text not null check (char_length(name) between 1 and 20),
  role     text not null default '교사' check (role in ('관리자', '부장', '담임', '교사')),
  ban      int check (ban between 1 and 20),
  active   boolean not null default true,
  added_at timestamptz not null default now(),
  check (role <> '담임' or ban is not null)
);

-- 학년 명단 (학번 · 이름 · 반만. 성적 · 연락처는 넣지 않음)
create table if not exists public.eum_roster (
  student_no   text primary key check (student_no ~ '^[0-9]{3,10}$'),
  student_name text not null check (char_length(student_name) between 1 and 30),
  ban          int not null check (ban between 1 and 20),
  joined_at    timestamptz
);

-- 반마다 처음 가입 코드
create table if not exists public.eum_codes (
  ban  int primary key check (ban between 1 and 20),
  code text not null check (char_length(code) between 4 and 12)
);

-- 승인을 기다리는 교사 가입 신청. 암호 해시가 있어 화면에서 직접 읽을 수 없음(정책 없음).
create table if not exists public.eum_signups (
  email      text primary key check (email = lower(email)),
  name       text not null check (char_length(name) between 1 and 20),
  ban        int check (ban between 1 and 20),
  pw_hash    text not null,
  created_at timestamptz not null default now()
);

-- ── 권한 확인 함수 ──
create or replace function public.eum_role()
returns text language sql stable security definer set search_path = public as $$
  select role from eum_staff
  where active and email = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.eum_is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.eum_role() is not null;
$$;

create or replace function public.eum_is_head()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.eum_role() in ('관리자', '부장'), false);
$$;

-- 그 반 자료를 고칠 수 있는가: 부장 · 관리자는 모두, 담임은 자기 반
create or replace function public.eum_can_edit(p_ban int)
returns boolean language sql stable security definer set search_path = public as $$
  select public.eum_is_head() or exists (
    select 1 from eum_staff
    where active and role = '담임' and ban = p_ban
      and email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

revoke all on function public.eum_role(), public.eum_is_staff(), public.eum_is_head(), public.eum_can_edit(int) from public, anon;
grant execute on function public.eum_role(), public.eum_is_staff(), public.eum_is_head(), public.eum_can_edit(int) to authenticated;

-- ── 표 권한 ──
alter table public.eum_staff   enable row level security;
alter table public.eum_roster  enable row level security;
alter table public.eum_codes   enable row level security;
alter table public.eum_signups enable row level security;

revoke all on public.eum_staff, public.eum_roster, public.eum_codes, public.eum_signups from anon, authenticated;
grant select on public.eum_staff to authenticated;
grant select, insert, update, delete on public.eum_roster, public.eum_codes to authenticated;

drop policy if exists eum_staff_read on public.eum_staff;
create policy eum_staff_read on public.eum_staff for select to authenticated
  using (public.eum_is_staff());

drop policy if exists eum_roster_edit on public.eum_roster;
create policy eum_roster_edit on public.eum_roster for all to authenticated
  using (public.eum_can_edit(ban)) with check (public.eum_can_edit(ban));

drop policy if exists eum_codes_edit on public.eum_codes;
create policy eum_codes_edit on public.eum_codes for all to authenticated
  using (public.eum_can_edit(ban)) with check (public.eum_can_edit(ban));

-- 첫 관리자 = 수학앱 담당 교사
insert into public.eum_staff (email, name, role)
select lower(email), left(coalesce(nullif(trim(name), ''), '관리자'), 20), '관리자'
from public.teachers where role = 'owner'
on conflict (email) do nothing;
