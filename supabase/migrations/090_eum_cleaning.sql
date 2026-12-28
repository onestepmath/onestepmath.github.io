-- 이음: 칠판 '청소 구역'. 반마다 '구역 | 담당' 목록 하나(날짜 · 사진 없음, 바꿀 때까지 유지). 089 다음. 여러 번 실행해도 안전.
-- 권한은 지금과 같음: 부장 · 관리자 전체 / 담임 자기 반 / 교사 보기만. 표 직접 접근 없음, 함수로만. 칠판(anon)은 읽기 함수만.
-- 칠판에 누구나 보이므로 담당에는 이름 대신 번호를 적음(화면에서 안내).

create table if not exists public.eum_cleaning (
  id uuid primary key default gen_random_uuid(),
  ban int not null check (ban between 1 and 20),
  pos int not null default 0,
  area text not null check (char_length(area) between 1 and 30),
  duty text not null default '' check (char_length(duty) <= 60),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists eum_cleaning_ban on public.eum_cleaning (ban, pos);
alter table public.eum_cleaning enable row level security;
revoke all on table public.eum_cleaning from public, anon, authenticated;

-- 고친 시각(겹쳐 고침 확인). eum_touch 는 089 의 것
drop trigger if exists eum_touch on public.eum_cleaning;
create trigger eum_touch before update on public.eum_cleaning for each row execute function public.eum_touch();

-- ── 칠판 읽기 (로그인 없음) ──
create or replace function public.eum_board_cleaning(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('area', area, 'who', duty) order by pos, created_at, id), '[]')
    into v_list from eum_cleaning where ban = p_ban;
  return jsonb_build_object('ok', true, 'rows', v_list);
end;
$$;

-- ── 교사 표: 보기 ──
create or replace function public.eum_sheet_cleaning(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'ver', updated_at::text, 'area', area, 'who', duty) order by pos, created_at, id), '[]')
    into v_list from eum_cleaning where ban = p_ban;
  return jsonb_build_object('canEdit', public.eum_can_edit(p_ban), 'items', v_list);
end;
$$;

-- ── 교사 표: 저장 ── p_rows: [{key,id,ver,del,area,who}]
create or replace function public.eum_save_cleaning(p_ban int, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_cleaning%rowtype; v_area text; v_who text;
  v_conf jsonb := '[]'; v_saved int := 0; v_new int := 0;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_can_edit(p_ban) then raise exception '이 반의 청소 구역을 고칠 권한이 없습니다.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_cleaning'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_cleaning where id = (x ->> 'id')::uuid and ban = p_ban for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
      if old.updated_at::text is distinct from x ->> 'ver' then
        v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', false);
        continue;
      end if;
      if coalesce(x ->> 'del', '') = 'true' then
        delete from eum_cleaning where id = old.id;
        v_saved := v_saved + 1;
        continue;
      end if;
    end if;
    v_area := public.eum_clean_line(x ->> 'area'); v_who := public.eum_clean_line(x ->> 'who');
    if char_length(v_area) < 1 or char_length(v_area) > 30 then raise exception '구역은 1~30자로 적어 주세요.'; end if;
    if char_length(v_who) > 60 then raise exception '담당은 60자까지예요.'; end if;
    if coalesce(x ->> 'id', '') = '' then
      insert into eum_cleaning (ban, pos, area, duty)
        values (p_ban, (select coalesce(max(pos), 0) + 1 from eum_cleaning where ban = p_ban), v_area, v_who);
      v_new := v_new + 1;
    else
      update eum_cleaning set area = v_area, duty = v_who where id = old.id;
    end if;
    v_saved := v_saved + 1;
  end loop;
  if v_new > 0 and (select count(*) from eum_cleaning where ban = p_ban) > 30 then
    raise exception '청소 구역은 한 반에 30줄까지예요.';
  end if;
  return jsonb_build_object('saved', v_saved, 'conflicts', v_conf, 'drop', '[]'::jsonb);
end;
$$;

revoke all on function public.eum_board_cleaning(int), public.eum_sheet_cleaning(int), public.eum_save_cleaning(int, jsonb)
  from public, anon, authenticated;
grant execute on function public.eum_board_cleaning(int) to anon, authenticated;
grant execute on function public.eum_sheet_cleaning(int), public.eum_save_cleaning(int, jsonb) to authenticated;
