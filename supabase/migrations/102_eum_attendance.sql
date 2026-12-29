-- 102: 이음 '외부활동 출석부' (담임 > 출석)와 담임 대리 지정. 101 다음. 여러 번 실행해도 안전.
-- 표는 직접 접근 없음 → 함수로만. 학생 · 칠판(anon)은 못 씀.
-- 보고 체크: 관리자 · 부장 = 모든 반, 담임 = 자기 반. 대리 지정받은 담임 = 그 반, 기간 안의 날짜만, 오늘(한국)이 기간 안일 때만.
-- 마감: 날짜 · 반 · 아침/종례마다. 마감한 칸은 못 바꿈. 사유는 하나라도 마감이면 적힌 것은 못 바꾸고, 둘 다 마감이면 모두 잠금.
--   저장 · 마감 함수는 반 · 날짜마다 잠금(advisory lock)을 잡아, 마감과 체크가 겹쳐도 어긋나지 않게.
-- 대리 지정 · 취소: 그 반을 고칠 수 있는 교사(그 반 담임 · 부장 · 관리자). 대리는 다시 맡기지 못함.

create table if not exists public.eum_att (
  day        date not null,
  student_no text not null,
  am         text not null default '' check (am in ('', 'o', 'x')),   -- '' 확인 전 · o 출석 · x 미출석
  pm         text not null default '' check (pm in ('', 'o', 'x')),
  note       text not null default '' check (char_length(note) <= 100),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (day, student_no)
);
alter table public.eum_att enable row level security;
revoke all on public.eum_att from public, anon, authenticated;

create table if not exists public.eum_att_proxy (
  id       bigint generated always as identity primary key,
  ban      int not null check (ban between 1 and 20),
  email    text not null,
  from_day date not null,
  to_day   date not null check (to_day >= from_day),
  by_email text,
  made_at  timestamptz not null default now()
);
alter table public.eum_att_proxy enable row level security;
revoke all on public.eum_att_proxy from public, anon, authenticated;

create table if not exists public.eum_att_close (
  day      date not null,
  ban      int not null check (ban between 1 and 20),
  slot     text not null check (slot in ('am', 'pm')),
  by_email text,
  made_at  timestamptz not null default now(),
  primary key (day, ban, slot)
);
alter table public.eum_att_close enable row level security;
revoke all on public.eum_att_close from public, anon, authenticated;

-- ── 안에서만 쓰는 함수 ──
create or replace function public.eum_att_lock(p_day date, p_ban int)
returns void language sql security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('eum_att'), hashtext(p_day::text || ':' || p_ban::text));
$$;

create or replace function public.eum_att_shut(p_day date, p_ban int, p_slot text)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from eum_att_close where day = p_day and ban = p_ban and slot = p_slot);
$$;
create or replace function public.eum_att_today()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Seoul')::date;
$$;

create or replace function public.eum_att_can(p_ban int, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_ban between 1 and public.eum_classes(), false) and p_day is not null and (
    public.eum_can_edit(p_ban)
    or (public.eum_role() = '담임' and exists (
      select 1 from eum_att_proxy x
      where x.ban = p_ban and x.email = lower(coalesce(auth.jwt() ->> 'email', ''))
        and p_day between x.from_day and x.to_day
        and public.eum_att_today() between x.from_day and x.to_day)));
$$;

-- 그 날짜에 내가 볼 수 있는 반
create or replace function public.eum_att_bans(p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if coalesce(public.eum_role(), '') not in ('관리자', '부장', '담임') then raise exception '담임 · 부장 선생님만 볼 수 있어요.'; end if;
  return jsonb_build_object(
    'bans', coalesce((select jsonb_agg(b order by b) from generate_series(1, public.eum_classes()) b where public.eum_att_can(b, p_day)), '[]'::jsonb),
    'proxies', case when public.eum_role() = '담임' then coalesce((select jsonb_agg(jsonb_build_object(
        'ban', ban, 'from', to_char(from_day, 'YYYY-MM-DD'), 'to', to_char(to_day, 'YYYY-MM-DD')) order by ban, from_day)
      from eum_att_proxy where email = v_email and ban <= public.eum_classes()
        and public.eum_att_today() between from_day and to_day), '[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function public.eum_att_get(p_day date, p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.eum_att_can(p_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 볼 수 없어요.'; end if;
  return jsonb_build_object(
    'closed', jsonb_build_object('am', public.eum_att_shut(p_day, p_ban, 'am'), 'pm', public.eum_att_shut(p_day, p_ban, 'pm')),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('no', r.student_no, 'name', r.student_name, 'am', coalesce(a.am, ''), 'pm', coalesce(a.pm, ''), 'note', coalesce(a.note, '')) order by r.student_no)
    from eum_roster r left join eum_att a on a.student_no = r.student_no and a.day = p_day
    where r.ban = p_ban), '[]'::jsonb));
end $$;

-- 칸 하나만 저장 (다른 칸은 그대로)
create or replace function public.eum_att_mark(p_day date, p_no text, p_slot text, p_val text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int; v_val text := coalesce(p_val, ''); v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select ban into v_ban from eum_roster where student_no = p_no;
  if not coalesce(public.eum_att_can(v_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 체크할 수 없어요.'; end if;
  if p_slot is null or p_slot not in ('am', 'pm') or v_val not in ('', 'o', 'x') then raise exception '다시 눌러 주세요.'; end if;
  perform public.eum_att_lock(p_day, v_ban);
  if public.eum_att_shut(p_day, v_ban, p_slot) then raise exception '마감된 칸이에요. [마감 풀기] 뒤에 바꿀 수 있어요.'; end if;
  insert into eum_att (day, student_no, am, pm, updated_by)
    values (p_day, p_no, case when p_slot = 'am' then v_val else '' end, case when p_slot = 'pm' then v_val else '' end, v_email)
  on conflict (day, student_no) do update set
    am = case when p_slot = 'am' then v_val else eum_att.am end,
    pm = case when p_slot = 'pm' then v_val else eum_att.pm end,
    updated_by = v_email, updated_at = now();
end $$;

-- 비고(사유)만 저장
create or replace function public.eum_att_note(p_day date, p_no text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int; v_old text; v_am boolean; v_pm boolean; v_note text := public.eum_clean_line(coalesce(p_note, '')); v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select ban into v_ban from eum_roster where student_no = p_no;
  if not coalesce(public.eum_att_can(v_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 체크할 수 없어요.'; end if;
  if char_length(v_note) > 100 then raise exception '사유는 100자까지 적을 수 있어요.'; end if;
  perform public.eum_att_lock(p_day, v_ban);
  select note into v_old from eum_att where day = p_day and student_no = p_no;
  v_old := coalesce(v_old, '');
  v_am := public.eum_att_shut(p_day, v_ban, 'am'); v_pm := public.eum_att_shut(p_day, v_ban, 'pm');
  if v_note <> v_old and ((v_am and v_pm) or ((v_am or v_pm) and v_old <> '')) then raise exception '마감돼서 적힌 사유는 바꿀 수 없어요.'; end if;
  insert into eum_att (day, student_no, note, updated_by) values (p_day, p_no, v_note, v_email)
  on conflict (day, student_no) do update set note = v_note, updated_by = v_email, updated_at = now();
end $$;

-- 남은 빈칸을 한 번에 미출석으로. 바꾸는 순간 아직 빈칸인 칸만 (다른 선생님이 방금 체크한 칸은 그대로). 바꾼 수를 돌려줌
create or replace function public.eum_att_fill(p_day date, p_ban int, p_slot text)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int; v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not coalesce(public.eum_att_can(p_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 체크할 수 없어요.'; end if;
  if p_slot is null or p_slot not in ('am', 'pm') then raise exception '다시 눌러 주세요.'; end if;
  perform public.eum_att_lock(p_day, p_ban);
  if public.eum_att_shut(p_day, p_ban, p_slot) then raise exception '마감된 칸이에요. [마감 풀기] 뒤에 바꿀 수 있어요.'; end if;
  insert into eum_att (day, student_no, am, pm, updated_by)
    select p_day, student_no, case when p_slot = 'am' then 'x' else '' end, case when p_slot = 'pm' then 'x' else '' end, v_email
    from eum_roster where ban = p_ban
  on conflict (day, student_no) do update set
    am = case when p_slot = 'am' then 'x' else eum_att.am end,
    pm = case when p_slot = 'pm' then 'x' else eum_att.pm end,
    updated_by = v_email, updated_at = now()
    where (p_slot = 'am' and eum_att.am = '') or (p_slot = 'pm' and eum_att.pm = '');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 마감: 그 칸의 빈칸이 하나도 없을 때만
create or replace function public.eum_att_close(p_day date, p_ban int, p_slot text)
returns void language plpgsql security definer set search_path = public as $$
declare v_left int; v_all int;
begin
  if not coalesce(public.eum_att_can(p_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 마감할 수 없어요.'; end if;
  if p_slot is null or p_slot not in ('am', 'pm') then raise exception '다시 눌러 주세요.'; end if;
  perform public.eum_att_lock(p_day, p_ban);
  select count(*), count(*) filter (where coalesce(case when p_slot = 'am' then a.am else a.pm end, '') = '') into v_all, v_left
    from eum_roster r left join eum_att a on a.student_no = r.student_no and a.day = p_day where r.ban = p_ban;
  if v_all = 0 then raise exception '명단이 없어요.'; end if;
  if v_left > 0 then raise exception '남은 %명을 먼저 확인해 주세요', v_left; end if;
  insert into eum_att_close (day, ban, slot, by_email) values (p_day, p_ban, p_slot, lower(auth.jwt() ->> 'email'))
    on conflict do nothing;
end $$;

create or replace function public.eum_att_reopen(p_day date, p_ban int, p_slot text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.eum_att_can(p_ban, p_day), false) then raise exception '이 반의 그 날짜 출석은 바꿀 수 없어요.'; end if;
  perform public.eum_att_lock(p_day, p_ban);
  delete from eum_att_close where day = p_day and ban = p_ban and slot = p_slot;
end $$;

-- 반별 현황 (부장 · 관리자)
create or replace function public.eum_att_summary(p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.eum_is_head(), false) then raise exception '부장 선생님만 볼 수 있어요.'; end if;
  return jsonb_build_object(
    'closed', coalesce((select jsonb_agg(jsonb_build_object('ban', ban, 'slot', slot) order by ban, slot) from eum_att_close where day = p_day), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('ban', r.ban, 'no', r.student_no, 'am', coalesce(a.am, ''), 'pm', coalesce(a.pm, ''), 'note', coalesce(a.note, '')) order by r.ban, r.student_no)
    from eum_roster r left join eum_att a on a.student_no = r.student_no and a.day = p_day
    where r.ban <= public.eum_classes()), '[]'::jsonb));
end $$;

-- ── 담임 대리 지정 ──
create or replace function public.eum_att_proxy_list(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(p_ban between 1 and public.eum_classes() and public.eum_can_edit(p_ban), false) then raise exception '이 반의 대리를 정할 수 없어요.'; end if;
  return jsonb_build_object(
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'name', name, 'ban', ban) order by ban, name)
      from eum_staff where active and role = '담임' and ban <= public.eum_classes() and ban <> p_ban), '[]'::jsonb),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', s.name, 'from', to_char(x.from_day, 'YYYY-MM-DD'), 'to', to_char(x.to_day, 'YYYY-MM-DD')) order by x.from_day, s.name)
      from eum_att_proxy x join eum_staff s on s.email = x.email
      where x.ban = p_ban and x.to_day >= public.eum_att_today()), '[]'::jsonb));
end $$;

create or replace function public.eum_att_proxy_add(p_ban int, p_email text, p_from date, p_to date)
returns void language plpgsql security definer set search_path = public as $$
declare v_to text := lower(coalesce(p_email, ''));
begin
  if not coalesce(p_ban between 1 and public.eum_classes() and public.eum_can_edit(p_ban), false) then raise exception '이 반의 대리를 정할 수 없어요.'; end if;
  if not exists (select 1 from eum_staff where email = v_to and active and role = '담임' and ban <> p_ban) then raise exception '다른 반 담임 선생님을 골라 주세요.'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception '시작일과 끝나는 날을 확인해 주세요.'; end if;
  if p_to < public.eum_att_today() then raise exception '끝나는 날이 이미 지났어요.'; end if;
  if p_to - p_from > 60 then raise exception '한 번에 61일까지 맡길 수 있어요.'; end if;
  delete from eum_att_proxy where ban = p_ban and email = v_to and from_day = p_from and to_day = p_to;   -- 같은 지정 두 번 방지
  insert into eum_att_proxy (ban, email, from_day, to_day, by_email)
    values (p_ban, v_to, p_from, p_to, lower(auth.jwt() ->> 'email'));
end $$;

create or replace function public.eum_att_proxy_remove(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  select ban into v_ban from eum_att_proxy where id = p_id;
  if not coalesce(public.eum_can_edit(v_ban) and v_ban is not null, false) then raise exception '이 대리 지정은 취소할 수 없어요.'; end if;
  delete from eum_att_proxy where id = p_id;
end $$;

revoke all on function public.eum_att_lock(date, int), public.eum_att_shut(date, int, text), public.eum_att_today(), public.eum_att_can(int, date) from public, anon, authenticated;
revoke all on function public.eum_att_close(date, int, text), public.eum_att_reopen(date, int, text), public.eum_att_fill(date, int, text), public.eum_att_bans(date), public.eum_att_get(date, int), public.eum_att_mark(date, text, text, text),
  public.eum_att_note(date, text, text), public.eum_att_summary(date), public.eum_att_proxy_list(int),
  public.eum_att_proxy_add(int, text, date, date), public.eum_att_proxy_remove(bigint) from public, anon;
grant execute on function public.eum_att_close(date, int, text), public.eum_att_reopen(date, int, text), public.eum_att_fill(date, int, text), public.eum_att_bans(date), public.eum_att_get(date, int), public.eum_att_mark(date, text, text, text),
  public.eum_att_note(date, text, text), public.eum_att_summary(date), public.eum_att_proxy_list(int),
  public.eum_att_proxy_add(int, text, date, date), public.eum_att_proxy_remove(bigint) to authenticated;
