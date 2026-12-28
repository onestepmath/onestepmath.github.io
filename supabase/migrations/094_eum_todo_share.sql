-- 이음: '할 일'에 마감일 · 받는 사람 · 완료 확인. 084 다음(093 뒤에 실행). 여러 번 실행해도 안전.
-- 084 의 표에 칸만 더하고 함수는 새 이름으로 만듦: 084 를 다시 돌려도 아래 것은 그대로.
--   (옛 함수는 '내가 올린 것 · 내 체크'만 다루므로 옛 화면이 남아 있어도 깨지지 않음)
-- 규칙: 받는 사람 '나'(본인만) · '학년부'(관리자 · 부장 · 담임) · '전체'(이음 교사 모두). 받는 사람이 아니면 못 봄.
--   누구나 올릴 수 있고, 체크는 각자 따로. 완료 현황은 '완료 확인'을 켠 것을 올린 사람만. 지우기도 올린 사람만.
--   올린 사람의 체크 = eum_todos.done_at, 받은 사람의 체크 = eum_todo_checks.
-- 표는 직접 권한 없음(RLS 켜고 정책 없음). 읽기·쓰기는 아래 함수로만.

alter table public.eum_todos add column if not exists due date;                            -- 옛 것은 날짜 없음
alter table public.eum_todos add column if not exists audience text not null default '나'; -- 옛 것은 '나'
alter table public.eum_todos add column if not exists track boolean not null default false;
alter table public.eum_todos drop constraint if exists eum_todos_audience_check;
alter table public.eum_todos add constraint eum_todos_audience_check check (audience in ('나', '학년부', '전체'));
-- seq 를 화면과 주고받는 번호로 씀
create unique index if not exists eum_todos_seq_key on public.eum_todos (seq);
create index if not exists eum_todos_shared on public.eum_todos (due) where audience <> '나';

create table if not exists public.eum_todo_checks (
  no      bigint not null references public.eum_todos (seq) on delete cascade,
  uid     uuid not null references auth.users (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (no, uid)
);

alter table public.eum_todos enable row level security;
alter table public.eum_todo_checks enable row level security;
revoke all on public.eum_todos, public.eum_todo_checks from anon, authenticated;

-- 그 역할이 받는 사람인가 (안에서만 씀)
create or replace function public.eum_todo_to(p_audience text, p_role text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_audience = '전체' and p_role is not null
    or p_audience = '학년부' and p_role in ('관리자', '부장', '담임'), false);
$$;

-- 내 목록: 내가 올린 것(안 끝낸 것 + 함께 보는 것은 마감 60일 뒤까지) + 받은 것 중 안 끝낸 것.
-- 내가 들어오기 전에 마감이 지난 것, 올린 사람이 이음 교사가 아니게 된 것은 안 보임.
create or replace function public.eum_todo_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.eum_role();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_joined date;
  v_list jsonb;
begin
  if v_role is null or v_uid is null then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select (added_at at time zone 'Asia/Seoul')::date into v_joined from eum_staff
    where email = lower(coalesce(auth.jwt() ->> 'email', ''));

  select coalesce(jsonb_agg(x.item order by x.due nulls last, x.seq), '[]') into v_list from (
    select t.seq, t.due, jsonb_build_object(
        'no', t.seq, 'id', t.id, 'text', t.body, 'due', t.due, 'to', t.audience, 'track', t.track,
        'mine', t.owner = v_uid, 'by', s.name,
        'done', t.owner = v_uid and t.done_at is not null,
        'n', c.n, 'm', c.m) as item
    from eum_todos t
    join auth.users u on u.id = t.owner
    join eum_staff s on s.email = lower(u.email) and s.active
    left join lateral (
      select count(k.uid)::int as n, count(*)::int as m
      from eum_staff p
      join auth.users pu on lower(pu.email) = p.email
      left join eum_todo_checks k on k.no = t.seq and k.uid = pu.id
      where t.track and t.owner = v_uid and p.active and pu.id <> t.owner and public.eum_todo_to(t.audience, p.role)
    ) c on t.track and t.owner = v_uid
    where (t.owner = v_uid
            and (t.done_at is null or (t.audience <> '나' and (t.due is null or t.due >= v_today - 60))))
       or (t.owner <> v_uid and public.eum_todo_to(t.audience, v_role)
            and (t.due is null or t.due >= v_joined)
            and not exists (select 1 from eum_todo_checks k where k.no = t.seq and k.uid = v_uid))
  ) x;
  return v_list;
end;
$$;

-- 같은 id 를 다시 보내면 한 줄만 남음
create or replace function public.eum_todo_add(p_text text, p_id text, p_due date, p_to text, p_track boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_text text; v_id text; v_no bigint;
begin
  if not public.eum_is_staff() or v_uid is null then raise exception '이음 교사만 할 수 있어요.'; end if;
  v_text := public.eum_clean_line(p_text);
  if v_text = '' then raise exception '할 일을 써 주세요.'; end if;
  if char_length(v_text) > 100 then raise exception '할 일은 100자까지 쓸 수 있습니다.'; end if;
  if p_due is null then raise exception '날짜를 골라 주세요.'; end if;
  if p_due < date '2020-01-01' or p_due > date '2100-12-31' then raise exception '날짜를 다시 확인해 주세요.'; end if;
  if p_to is null or p_to not in ('나', '학년부', '전체') then raise exception '받는 사람을 다시 골라 주세요.'; end if;
  v_id := case when p_id ~ '^[A-Za-z0-9][A-Za-z0-9-]{7,59}$' then p_id else gen_random_uuid()::text end;
  perform pg_advisory_xact_lock(hashtext('eum_todos:' || v_uid::text));
  select seq into v_no from eum_todos where owner = v_uid and id = v_id;
  if found then return jsonb_build_object('no', v_no, 'id', v_id); end if;
  if (select count(*) from eum_todos where owner = v_uid and done_at is null) >= 100 then
    raise exception '남은 할 일은 100개까지입니다. 끝낸 것을 체크해 주세요.';
  end if;
  insert into eum_todos (owner, id, body, due, audience, track)
    values (v_uid, v_id, v_text, p_due, p_to, p_to <> '나' and coalesce(p_track, false))
    returning seq into v_no;
  return jsonb_build_object('no', v_no, 'id', v_id);
end;
$$;

-- p_done 이 false 면 되돌림. 내 체크만 바뀜
create or replace function public.eum_todo_check(p_no bigint, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_role text := public.eum_role(); t eum_todos;
begin
  if v_role is null or v_uid is null then raise exception '이음 교사만 할 수 있어요.'; end if;
  select * into t from eum_todos where seq = p_no;
  if not found or (t.owner <> v_uid and not public.eum_todo_to(t.audience, v_role)) then
    raise exception '없어진 할 일입니다.';
  end if;
  if t.owner = v_uid then
    update eum_todos set done_at = case when p_done is false then null else now() end where seq = p_no;
  elsif p_done is false then
    delete from eum_todo_checks where no = p_no and uid = v_uid;
  else
    insert into eum_todo_checks (no, uid) values (p_no, v_uid) on conflict do nothing;
  end if;
end;
$$;

-- 올린 사람만. 모두에게서 사라짐 (체크 기록도)
create or replace function public.eum_todo_delete(p_no bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eum_is_staff() or auth.uid() is null then raise exception '이음 교사만 할 수 있어요.'; end if;
  delete from eum_todos where seq = p_no and owner = auth.uid();
  if not found then raise exception '올린 사람만 지울 수 있어요. 새로고침해 주세요.'; end if;
end;
$$;

-- 누가 했고 안 했는지: 올린 사람 + '완료 확인'을 켠 것만
create or replace function public.eum_todo_status(p_no bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); t eum_todos; v_list jsonb;
begin
  if not public.eum_is_staff() or v_uid is null then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select * into t from eum_todos where seq = p_no and owner = v_uid and track;
  if not found then raise exception '완료 확인을 볼 수 없는 할 일입니다.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'done', k.uid is not null) order by p.name), '[]')
    into v_list
  from eum_staff p
  join auth.users u on lower(u.email) = p.email
  left join eum_todo_checks k on k.no = t.seq and k.uid = u.id
  where p.active and u.id <> t.owner and public.eum_todo_to(t.audience, p.role);
  return v_list;
end;
$$;

revoke all on function public.eum_todo_to(text, text) from public, anon, authenticated;
revoke all on function public.eum_todo_list(), public.eum_todo_add(text, text, date, text, boolean),
  public.eum_todo_check(bigint, boolean), public.eum_todo_delete(bigint), public.eum_todo_status(bigint)
  from public, anon, authenticated;
grant execute on function public.eum_todo_list(), public.eum_todo_add(text, text, date, text, boolean),
  public.eum_todo_check(bigint, boolean), public.eum_todo_delete(bigint), public.eum_todo_status(bigint)
  to authenticated;
