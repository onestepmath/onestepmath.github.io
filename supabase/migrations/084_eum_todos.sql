-- 이음: 교사 개인 '오늘의 할 일'. 083 다음. 새 것만 더함, 여러 번 실행해도 안전.
-- 표는 직접 권한 없음(RLS 켜고 정책 없음). 읽기·쓰기는 아래 함수로만.
-- 원본 규칙: 본인 것만 (부장·관리자도 남의 것은 못 봄). 100자까지, 남은 것 100개까지.
--   체크하면 끝낸 시각만 남기고 화면에서 사라짐(되돌리기 가능). 순서는 적은 순서.
-- 수학앱 표 · 함수, 앞의 이음 표 · 함수는 건드리지 않음.

create table if not exists public.eum_todos (
  owner      uuid not null references auth.users (id) on delete cascade,   -- 계정
  id         text not null check (id ~ '^[A-Za-z0-9][A-Za-z0-9-]{7,59}$'), -- 화면에서 만듦
  body       text not null check (char_length(body) between 1 and 100),
  seq        bigserial,                                                    -- 적은 순서
  created_at timestamptz not null default clock_timestamp(),
  done_at    timestamptz,
  primary key (owner, id)
);
create index if not exists eum_todos_open on public.eum_todos (owner, seq) where done_at is null;

alter table public.eum_todos enable row level security;
revoke all on public.eum_todos from anon, authenticated;
revoke all on sequence public.eum_todos_seq_seq from anon, authenticated;

-- 끝내지 않은 것만
create or replace function public.eum_list_todos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() or auth.uid() is null then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'text', body) order by seq), '[]')
    into v_list from eum_todos where owner = auth.uid() and done_at is null;
  return v_list;
end;
$$;

-- 같은 id 를 다시 보내면 한 줄만 남음
create or replace function public.eum_add_todo(p_text text, p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_text text; v_id text; v_old text;
begin
  if not public.eum_is_staff() or v_uid is null then raise exception '이음 교사만 할 수 있어요.'; end if;
  v_text := public.eum_clean_line(p_text);
  if v_text = '' then raise exception '할 일을 써 주세요.'; end if;
  if char_length(v_text) > 100 then raise exception '할 일은 100자까지 쓸 수 있습니다.'; end if;
  v_id := case when p_id ~ '^[A-Za-z0-9][A-Za-z0-9-]{7,59}$' then p_id else gen_random_uuid()::text end;
  perform pg_advisory_xact_lock(hashtext('eum_todos:' || v_uid::text));
  select body into v_old from eum_todos where owner = v_uid and id = v_id;
  if found then return jsonb_build_object('id', v_id, 'text', v_old); end if;
  if (select count(*) from eum_todos where owner = v_uid and done_at is null) >= 100 then
    raise exception '남은 할 일은 100개까지입니다. 끝낸 것을 체크해 주세요.';
  end if;
  insert into eum_todos (owner, id, body) values (v_uid, v_id, v_text);
  return jsonb_build_object('id', v_id, 'text', v_text);
end;
$$;

-- p_done 이 false 면 되돌림
create or replace function public.eum_set_todo_done(p_id text, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eum_is_staff() or auth.uid() is null then raise exception '이음 교사만 할 수 있어요.'; end if;
  update eum_todos set done_at = case when p_done is false then null else now() end
    where owner = auth.uid() and id = p_id;
  if not found then raise exception '없어진 할 일입니다.'; end if;
end;
$$;

revoke all on function public.eum_list_todos(), public.eum_add_todo(text, text), public.eum_set_todo_done(text, boolean)
  from public, anon, authenticated;
grant execute on function public.eum_list_todos(), public.eum_add_todo(text, text), public.eum_set_todo_done(text, boolean)
  to authenticated;
