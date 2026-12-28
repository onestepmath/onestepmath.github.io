-- 이음: 담임이 '전체' 종례도 올릴 수 있게. 094 다음. 여러 번 실행해도 안전.
-- 규칙: 부장 · 관리자는 모두. 담임은 자기 반 + '전체(0)' 종례(전체 것은 자기가 올린 것만 고치고 지움). 다른 반은 못 함.
--   전체 '공지'와 그 밖 교사 권한은 그대로. 기간(start_date ~ end_date)은 원래 있던 칸이라 칠판 함수는 고치지 않음.
--   기존 줄은 owner 가 비어 있어 전체 것은 부장 · 관리자만 고침. 기존 종례는 저장된 기간(하루) 그대로.
-- 081 ~ 091 을 다시 돌리면 함수가 옛(더 좁은) 권한으로 돌아가므로 이 파일을 이어서 다시 실행.

alter table public.eum_notices add column if not exists owner text not null default '';

-- 올린 계정은 어느 길로 넣든 서버가 적음 (화면이 보낸 값은 쓰지 않음)
create or replace function public.eum_notice_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.owner := coalesce(public.eum_my_email(), '');
  return new;
end;
$$;
drop trigger if exists eum_notice_owner on public.eum_notices;
create trigger eum_notice_owner before insert on public.eum_notices for each row execute function public.eum_notice_owner();

-- 그 대상에 새 줄을 올릴 수 있는가
create or replace function public.eum_can_post_notice(p_ban int, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.eum_can_edit(p_ban), false) or coalesce(p_ban = 0 and p_kind = '종례' and public.eum_role() = '담임'
    and public.eum_my_ban() between 1 and public.eum_classes(), false);
$$;

create or replace function public.eum_sheet_notices(p_ban int, p_kind text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_list jsonb; v_all boolean; v_post boolean; v_me text := public.eum_my_email();
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not (public.eum_is_head() or p_ban = 0 or p_ban = public.eum_my_ban()) then raise exception '이 반의 안내는 볼 수 없어요.'; end if;
  v_all := coalesce(public.eum_can_edit(p_ban), false);
  v_post := public.eum_can_post_notice(p_ban, p_kind);
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ver', updated_at::text, 'text', body, 'author', author, 'image', image, 'keep', keep,
      'canEdit', v_all or (v_post and owner = v_me),
      'start', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'))
      order by start_date desc, pos, created_at, id), '[]')
    into v_list
    from (select * from eum_notices where ban = p_ban and kind = p_kind and end_date >= v_today - 60
          order by start_date desc, pos, created_at, id limit 300) n;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'canEdit', v_post, 'items', v_list);
end;
$$;

-- 089 와 같고, 권한만 위 규칙으로. 남의 전체 줄은 고치거나 지우려 하면 전체가 거절됨
create or replace function public.eum_save_notices(p_ban int, p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_notices%rowtype; v_text text; v_start date; v_end date; v_keep text; v_image text;
  v_conf jsonb := '[]'; v_drop text[] := '{}'; v_saved int := 0; v_new int := 0; v_pos int;
  v_name text := coalesce(public.eum_my_name(), ''); v_me text := public.eum_my_email(); v_all boolean;
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if p_kind is null or p_kind not in ('공지', '종례') then raise exception '구분을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_post_notice(p_ban, p_kind) then raise exception '이 대상에는 안내를 등록할 권한이 없습니다.'; end if;
  v_all := coalesce(public.eum_can_edit(p_ban), false);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_notices'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_notices where id = (x ->> 'id')::uuid and ban = p_ban and kind = p_kind for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
      if not v_all and old.owner is distinct from v_me then raise exception '다른 선생님이 올린 전체 종례는 고칠 수 없어요.'; end if;
      if old.updated_at::text is distinct from x ->> 'ver' then
        v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', false);
        continue;
      end if;
      if coalesce(x ->> 'del', '') = 'true' then
        delete from eum_notices where id = old.id;
        if old.image <> '' then v_drop := v_drop || old.image; end if;
        v_saved := v_saved + 1;
        continue;
      end if;
    end if;
    v_text := btrim(coalesce(x ->> 'text', ''), E' \t\r\n');
    if coalesce(x ->> 'start', '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or coalesce(x ->> 'end', '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
      raise exception '날짜를 올바르게 입력해 주세요.';
    end if;
    v_start := (x ->> 'start')::date; v_end := (x ->> 'end')::date; v_keep := coalesce(x ->> 'keep', '1w');
    if v_end < v_start then raise exception '끝나는 날은 시작일보다 빠를 수 없습니다.'; end if;
    if char_length(v_text) < 1 or char_length(v_text) > 500 then raise exception '안내 내용은 1자 이상 500자 이하로 입력해 주세요.'; end if;
    v_image := x ->> 'image';
    if coalesce(v_image, '') <> '' and v_image !~ ('^' || p_ban || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
      raise exception '사진을 다시 골라 주세요.';
    end if;
    -- 남의 글에 달린 사진을 내 줄에 가져다 쓰지 못함
    if not v_all and coalesce(v_image, '') <> '' and exists (select 1 from eum_notices where image = v_image and owner is distinct from v_me) then
      raise exception '사진을 다시 골라 주세요.';
    end if;
    if coalesce(x ->> 'id', '') = '' then
      select coalesce(max(pos), 0) + 1 into v_pos from eum_notices where ban = p_ban and kind = p_kind and start_date = v_start;
      insert into eum_notices (ban, kind, body, start_date, end_date, author, image, pos, keep)
        values (p_ban, p_kind, v_text, v_start, v_end, v_name, coalesce(v_image, ''), v_pos, v_keep);
      v_new := v_new + 1;
    else
      update eum_notices set body = v_text, start_date = v_start, end_date = v_end, keep = v_keep,
        image = coalesce(v_image, image) where id = old.id;
      if v_image is not null and old.image <> '' and old.image <> v_image then v_drop := v_drop || old.image; end if;
    end if;
    v_saved := v_saved + 1;
  end loop;
  if v_new > 0 and (select count(*) from eum_notices where ban = p_ban and end_date >= public.eum_today()) > 100 then
    raise exception '이 대상의 안내가 너무 많아요. 지난 것을 지워 주세요.';
  end if;
  return jsonb_build_object('saved', v_saved, 'conflicts', v_conf,
    'drop', (select coalesce(jsonb_agg(p), '[]') from unnest(v_drop) p where not public.eum_image_used(p)));
end;
$$;

-- 사진 올리기 · 지우기 (091 과 같고, 담임의 '전체(0)' 폴더만 더함: 남의 글에 달린 파일은 못 건드림)
create or replace function public.eum_can_image(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p_name, '/', 1); v_me text := public.eum_my_email();
begin
  if p_name is null or p_name !~ '^(a|[0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then return false; end if;
  if not public.eum_is_staff() then return false; end if;
  if v_folder = 'a' then
    return public.eum_can_add_admission();
  end if;
  if v_folder = '0' and not coalesce(public.eum_can_edit(0), false) then
    return public.eum_can_post_notice(0, '종례')
      and not exists (select 1 from eum_notices where image = p_name and (owner is distinct from v_me or kind <> '종례'))
      and not exists (select 1 from eum_recruits where image = p_name)
      and not exists (select 1 from eum_forms where image = p_name);
  end if;
  return public.eum_can_edit(v_folder::int)
    and (public.eum_is_head() or (not exists (select 1 from eum_recruits where image = p_name and owner <> v_me)
                                  and not exists (select 1 from eum_forms where image = p_name and owner <> v_me)));
end;
$$;

revoke all on function public.eum_notice_owner() from public, anon, authenticated;
revoke all on function public.eum_can_post_notice(int, text), public.eum_sheet_notices(int, text),
  public.eum_save_notices(int, text, jsonb), public.eum_can_image(text) from public, anon, authenticated;
grant execute on function public.eum_sheet_notices(int, text), public.eum_save_notices(int, text, jsonb),
  public.eum_can_image(text) to authenticated;
