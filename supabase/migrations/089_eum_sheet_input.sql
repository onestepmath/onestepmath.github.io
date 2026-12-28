-- 이음: 교사 '표 입력'(종례 · 공지 · 일정 · 입시 안내) + 사진 넣기 · 보관 기간. 088 다음. 여러 번 실행해도 안전.
-- 081 · 082 · 083 · 085 · 086 · 087 · 088 을 다시 돌리면 함수가 옛 모양으로 돌아가므로 089 를 이어서 다시 실행.
-- 권한은 지금과 같음: 부장 · 관리자 전체 / 담임 자기 반(입시는 자기가 올린 것) / 교사 보기만. 표 직접 접근 없음, 함수로만.

-- ── 칸 더하기 ── pos: 표의 줄 순서, updated_at: 겹쳐 고침 확인, keep: 사진 보관 기간(공지는 안 씀: 끝나면 바로)
alter table public.eum_notices    add column if not exists pos int not null default 0;
alter table public.eum_notices    add column if not exists updated_at timestamptz not null default clock_timestamp();
alter table public.eum_notices    add column if not exists keep text not null default '1w';
alter table public.eum_events     add column if not exists updated_at timestamptz not null default clock_timestamp();
alter table public.eum_admissions add column if not exists updated_at timestamptz not null default clock_timestamp();
alter table public.eum_admissions add column if not exists image text not null default '';
alter table public.eum_admissions add column if not exists keep text not null default '1w';
alter table public.eum_recruits   add column if not exists image text not null default '';
alter table public.eum_recruits   add column if not exists keep text not null default '1w';
alter table public.eum_forms      add column if not exists image text not null default '';
alter table public.eum_forms      add column if not exists keep text not null default '1w';

do $$
declare t text;
begin
  foreach t in array array['eum_notices', 'eum_admissions', 'eum_recruits', 'eum_forms'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_keep_check');
    execute format('alter table public.%I add constraint %I check (keep in (''1w'', ''1m'', ''3m'', ''year''))', t, t || '_keep_check');
  end loop;
  foreach t in array array['eum_recruits', 'eum_forms'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_image_check');
    execute format('alter table public.%I add constraint %I check (image = '''' or image ~ %L)', t, t || '_image_check',
      '^([0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
  end loop;
end $$;
alter table public.eum_admissions drop constraint if exists eum_admissions_image_check;
alter table public.eum_admissions add constraint eum_admissions_image_check check (image = ''
  or image ~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');

-- 고친 시각. 사진만 지운 것(기간 지난 정리)은 시각을 바꾸지 않음 → 열어 둔 표가 겹침으로 오해하지 않게
create or replace function public.eum_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  if (to_jsonb(new) - 'image' - 'updated_at') is distinct from (to_jsonb(old) - 'image' - 'updated_at')
     or coalesce(to_jsonb(new) ->> 'image', '') not in ('', coalesce(to_jsonb(old) ->> 'image', '')) then
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;
drop trigger if exists eum_touch on public.eum_notices;
create trigger eum_touch before update on public.eum_notices for each row execute function public.eum_touch();
drop trigger if exists eum_touch on public.eum_events;
create trigger eum_touch before update on public.eum_events for each row execute function public.eum_touch();
drop trigger if exists eum_touch on public.eum_admissions;
create trigger eum_touch before update on public.eum_admissions for each row execute function public.eum_touch();

-- ── 사진 권한 ── 폴더: 반 번호(0 = 공통) 또는 'a'(입시 안내). 남의 글에 달린 사진은 부장만 지움
create or replace function public.eum_can_image(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p_name, '/', 1); v_me text := public.eum_my_email();
begin
  if p_name is null or p_name !~ '^(a|[0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then return false; end if;
  if not public.eum_is_staff() then return false; end if;
  if v_folder = 'a' then
    return public.eum_can_add_admission()
      and (public.eum_is_head() or not exists (select 1 from eum_admissions where image = p_name and owner <> v_me));
  end if;
  return public.eum_can_edit(v_folder::int)
    and (public.eum_is_head() or (not exists (select 1 from eum_recruits where image = p_name and owner <> v_me)
                                  and not exists (select 1 from eum_forms where image = p_name and owner <> v_me)));
end;
$$;

create or replace function public.eum_image_used(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from eum_notices where image = p_name) or exists (select 1 from eum_admissions where image = p_name)
      or exists (select 1 from eum_recruits where image = p_name) or exists (select 1 from eum_forms where image = p_name);
$$;

-- 사진을 남겨 두는 마지막 날. '0' = 끝나는 날까지(공지)
create or replace function public.eum_photo_until(p_end date, p_keep text)
returns date language sql immutable set search_path = public as $$
  select case p_keep
    when '0' then p_end
    when '1m' then (p_end + interval '1 month')::date
    when '3m' then (p_end + interval '3 months')::date
    when 'year' then make_date(extract(year from p_end)::int + case when extract(month from p_end) > 2 then 1 else 0 end, 3, 1) - 1
    else p_end + 7 end;
$$;

-- 기간이 지난 사진: 글에서 먼저 떼고, 지울 파일 경로를 돌려줌(화면이 Storage 에서 지움). 자기가 지울 수 있는 것만.
-- 끝나는 날이 없는 글은 건드리지 않음.
create or replace function public.eum_expire_images()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_head boolean := public.eum_is_head(); v_add boolean := public.eum_can_add_admission();
  v_me text := public.eum_my_email(); v_all text[] := '{}'; v_part text[];
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;

  with x as (select id, image from eum_notices
    where image <> '' and public.eum_can_edit(ban)
      and v_today > public.eum_photo_until(end_date, case when kind = '공지' then '0' else keep end) for update),
  u as (update eum_notices t set image = '' from x where t.id = x.id returning x.image)
  select coalesce(array_agg(image), '{}') into v_part from u;
  v_all := v_all || v_part;

  with x as (select id, image from eum_admissions
    where image <> '' and (v_head or (v_add and owner = v_me))
      and start_date is not null and v_today > public.eum_photo_until(coalesce(end_date, start_date), keep) for update),
  u as (update eum_admissions t set image = '' from x where t.id = x.id returning x.image)
  select coalesce(array_agg(image), '{}') into v_part from u;
  v_all := v_all || v_part;

  with x as (select id, image from eum_recruits
    where image <> '' and public.eum_can_edit_own(ban, owner)
      and deadline is not null and v_today > public.eum_photo_until(deadline, keep) for update),
  u as (update eum_recruits t set image = '' from x where t.id = x.id returning x.image)
  select coalesce(array_agg(image), '{}') into v_part from u;
  v_all := v_all || v_part;

  with x as (select id, image from eum_forms
    where image <> '' and public.eum_can_edit_own(ban, owner)
      and deadline is not null and v_today > public.eum_photo_until(deadline, keep) for update),
  u as (update eum_forms t set image = '' from x where t.id = x.id returning x.image)
  select coalesce(array_agg(image), '{}') into v_part from u;
  v_all := v_all || v_part;

  return (select coalesce(jsonb_agg(distinct p), '[]') from unnest(v_all) p where not public.eum_image_used(p));
end;
$$;

-- ── 종례 · 공지 표 ──
create or replace function public.eum_sheet_notices(p_ban int, p_kind text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not (public.eum_is_head() or p_ban = 0 or p_ban = public.eum_my_ban()) then raise exception '이 반의 안내는 볼 수 없어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ver', updated_at::text, 'text', body, 'author', author, 'image', image, 'keep', keep,
      'start', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'))
      order by start_date desc, pos, created_at, id), '[]')
    into v_list
    from (select * from eum_notices where ban = p_ban and kind = p_kind and end_date >= v_today - 60
          order by start_date desc, pos, created_at, id limit 300) n;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'canEdit', public.eum_can_edit(p_ban), 'items', v_list);
end;
$$;

-- 바뀐 줄만 한 번에. p_rows: [{key,id,ver,del,text,start,end,keep,image?}]  image 는 사진을 바꾼 줄에만 넣음('' = 빼기)
-- 다른 선생님이 먼저 고친 줄은 저장하지 않고 conflicts 로 알림. drop = 이제 안 쓰는 사진 파일
create or replace function public.eum_save_notices(p_ban int, p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_notices%rowtype; v_text text; v_start date; v_end date; v_keep text; v_image text;
  v_conf jsonb := '[]'; v_drop text[] := '{}'; v_saved int := 0; v_new int := 0; v_pos int;
  v_name text := coalesce(public.eum_my_name(), '');
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상에는 안내를 등록할 권한이 없습니다.'; end if;
  if p_kind is null or p_kind not in ('공지', '종례') then raise exception '구분을 다시 선택해 주세요.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_notices'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_notices where id = (x ->> 'id')::uuid and ban = p_ban and kind = p_kind for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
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

-- ── 일정 표 ── p_rows: [{key,id,ver,del,date,end,ban,category,text}]
create or replace function public.eum_save_events(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_events%rowtype; v_date date; v_end date; v_ban int; v_cat text; v_text text;
  v_conf jsonb := '[]'; v_saved int := 0; v_name text := coalesce(public.eum_my_name(), '');
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_events'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_events where id = (x ->> 'id')::uuid for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
      if not public.eum_can_edit(old.ban) then raise exception '이 일정을 고칠 권한이 없습니다.'; end if;
      if old.updated_at::text is distinct from x ->> 'ver' then
        v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', false);
        continue;
      end if;
      if coalesce(x ->> 'del', '') = 'true' then
        delete from eum_events where id = old.id;
        v_saved := v_saved + 1;
        continue;
      end if;
    end if;
    if coalesce(x ->> 'date', '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or coalesce(x ->> 'end', '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
       or coalesce(x ->> 'ban', '') !~ '^[0-9]{1,2}$' then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
    v_date := (x ->> 'date')::date; v_end := (x ->> 'end')::date; v_ban := (x ->> 'ban')::int;
    v_cat := coalesce(x ->> 'category', ''); v_text := public.eum_clean_line(x ->> 'text');
    perform public.eum_check_event(v_date, v_end, v_ban, v_cat, v_text);
    if coalesce(x ->> 'id', '') = '' then
      insert into eum_events (start_date, end_date, ban, category, body, author) values (v_date, v_end, v_ban, v_cat, v_text, v_name);
    else
      update eum_events set start_date = v_date, end_date = v_end, ban = v_ban, category = v_cat, body = v_text where id = old.id;
    end if;
    v_saved := v_saved + 1;
  end loop;
  return jsonb_build_object('saved', v_saved, 'conflicts', v_conf, 'drop', '[]'::jsonb);
end;
$$;

-- ── 입시 안내 표 ── p_rows: [{key,id,ver,del,category,title,text,date,end,tentative,link,keep,image?}]
create or replace function public.eum_save_admissions(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_admissions%rowtype; r public.eum_admissions; v_image text; v_keep text;
  v_conf jsonb := '[]'; v_drop text[] := '{}'; v_saved int := 0;
begin
  if not public.eum_can_add_admission() then raise exception '부장과 담임만 할 수 있습니다.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_admissions'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_admissions where id = (x ->> 'id')::uuid for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
      if not public.eum_is_head() and old.owner <> public.eum_my_email() then raise exception '내가 올린 안내만 고칠 수 있습니다.'; end if;
      if old.updated_at::text is distinct from x ->> 'ver' then
        v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', false);
        continue;
      end if;
      if coalesce(x ->> 'del', '') = 'true' then
        delete from eum_admissions where id = old.id;
        if old.image <> '' then v_drop := v_drop || old.image; end if;
        v_saved := v_saved + 1;
        continue;
      end if;
    end if;
    r := public.eum_admission_row(x);
    v_image := x ->> 'image'; v_keep := coalesce(x ->> 'keep', '1w');
    if coalesce(v_image, '') <> '' and v_image !~ '^a/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
      raise exception '사진을 다시 골라 주세요.';
    end if;
    if coalesce(x ->> 'id', '') = '' then
      insert into eum_admissions (category, title, body, start_date, end_date, tentative, link, author, owner, image, keep)
        values (r.category, r.title, r.body, r.start_date, r.end_date, r.tentative, r.link,
                coalesce(public.eum_my_name(), ''), public.eum_my_email(), coalesce(v_image, ''), v_keep);
    else
      update eum_admissions set category = r.category, title = r.title, body = r.body, start_date = r.start_date,
        end_date = r.end_date, tentative = r.tentative, link = r.link, keep = v_keep, image = coalesce(v_image, image) where id = old.id;
      if v_image is not null and old.image <> '' and old.image <> v_image then v_drop := v_drop || old.image; end if;
    end if;
    v_saved := v_saved + 1;
  end loop;
  return jsonb_build_object('saved', v_saved, 'conflicts', v_conf,
    'drop', (select coalesce(jsonb_agg(p), '[]') from unnest(v_drop) p where not public.eum_image_used(p)));
end;
$$;

-- ── 신청 모집 · 설문지 사진 (글 저장은 지금 함수 그대로, 사진만 따로) ──
create or replace function public.eum_item_images()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  return jsonb_build_object(
    'recruits', (select coalesce(jsonb_object_agg(id, jsonb_build_object('image', image, 'keep', keep)), '{}') from eum_recruits where image <> ''),
    'forms', (select coalesce(jsonb_object_agg(id, jsonb_build_object('image', image, 'keep', keep)), '{}') from eum_forms where image <> ''));
end;
$$;

-- p_image: null = 사진 그대로(기간만), '' = 빼기. 돌려주는 값 = 이제 안 쓰는 파일
create or replace function public.eum_set_item_image(p_type text, p_id uuid, p_image text, p_keep text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ban int; v_owner text; v_old text;
begin
  if p_type = 'recruit' then select ban, owner, image into v_ban, v_owner, v_old from eum_recruits where id = p_id for update;
  elsif p_type = 'form' then select ban, owner, image into v_ban, v_owner, v_old from eum_forms where id = p_id for update;
  else raise exception '입력 값이 올바르지 않습니다.'; end if;
  if v_ban is null then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  if not public.eum_can_edit_own(v_ban, v_owner) then raise exception '내가 만든 우리 반 항목만 고칠 수 있습니다.'; end if;
  if coalesce(p_image, '') <> '' and p_image !~ ('^' || v_ban || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
    raise exception '사진을 다시 골라 주세요.';
  end if;
  if p_type = 'recruit' then update eum_recruits set image = coalesce(p_image, image), keep = coalesce(p_keep, keep) where id = p_id;
  else update eum_forms set image = coalesce(p_image, image), keep = coalesce(p_keep, keep) where id = p_id; end if;
  if p_image is not null and v_old <> '' and v_old <> p_image and not public.eum_image_used(v_old) then return jsonb_build_array(v_old); end if;
  return '[]';
end;
$$;

-- ── 목록: 일정(ver) · 입시(ver, 사진) ──
create or replace function public.eum_list_events()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_from date; v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  v_from := make_date((extract(year from v_today - interval '2 months'))::int - 1, 3, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ver', updated_at::text, 'date', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'ban', ban, 'category', category, 'text', body, 'author', author,
      'canEdit', public.eum_can_edit(ban)) order by start_date, created_at, id), '[]')
    into v_list from eum_events where end_date >= v_from and ban <= public.eum_classes();
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_list);
end;
$$;

create or replace function public.eum_list_admissions()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_add boolean := public.eum_can_add_admission();
  v_me text := public.eum_my_email(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ver', updated_at::text, 'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link, 'author', author, 'image', image, 'keep', keep,
      'canEdit', v_head or (v_add and owner = v_me)) order by created_at desc, id), '[]')
    into v_list from eum_admissions;
  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'canAdd', v_add, 'canDefaults', v_head, 'items', v_list);
end;
$$;

-- ── 학생 화면: 085 의 것에 사진('image')만 더함 ──
create or replace function public.eum_student_schedule(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_ban int; v_today date := public.eum_today(); v_events jsonb; v_adm jsonb;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = trim(p_no);
  select coalesce(jsonb_agg(jsonb_build_object(
      'date', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'ban', ban, 'category', category, 'text', body) order by start_date, created_at, id), '[]')
    into v_events from eum_events
    where ban in (0, v_ban) and ban <= public.eum_classes() and end_date >= make_date((extract(year from v_today - interval '2 months'))::int, 3, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link, 'image', image) order by created_at desc, id), '[]')
    into v_adm from eum_admissions;
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'events', v_events, 'admissions', v_adm);
end;
$$;

create or replace function public.eum_student_forms(p_no text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb; v_ban int; v_today date := public.eum_today(); v_no text := trim(coalesce(p_no, ''));
  v_key text := lower(regexp_replace(coalesce(p_name, ''), '\s', '', 'g'));
  v_rec jsonb; v_forms jsonb;
begin
  v := public.eum_student_verify(p_no, p_name, p_pin);
  if v ? 'error' then return v; end if;
  if v ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정해 주세요.'); end if;
  select ban into v_ban from eum_roster where student_no = v_no;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'text', r.body, 'date', coalesce(to_char(r.deadline, 'YYYY-MM-DD'), ''),
      'ban', r.ban, 'question', r.question, 'open', s.open, 'image', r.image,
      'mine', case when m.id is null then null else jsonb_build_object('choice', m.choice, 'answer', m.answer) end,
      'options', (select jsonb_agg(jsonb_build_object(
          'name', o.v ->> 'name', 'cap', (o.v ->> 'cap')::int,
          'left', case when (o.v ->> 'cap')::int = 0 then null else greatest(0, (o.v ->> 'cap')::int -
                    (select count(*) from eum_applies a where a.recruit_id = r.id and a.choice = o.v ->> 'name')::int) end) order by o.i)
        from jsonb_array_elements(r.options) with ordinality o(v, i))
    ) order by r.created_at desc, r.id), '[]')
    into v_rec
    from eum_recruits r
    cross join lateral (select not r.closed and (r.deadline is null or r.deadline >= v_today) as open) s
    left join eum_applies m on m.recruit_id = r.id and m.student_no = v_no
      and lower(regexp_replace(m.student_name, '\s', '', 'g')) = v_key
    where r.ban in (0, v_ban) and r.ban <= public.eum_classes() and (s.open or m.id is not null);

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', title, 'link', link, 'text', body, 'date', coalesce(to_char(deadline, 'YYYY-MM-DD'), ''), 'ban', ban, 'image', image)
      order by created_at desc, id), '[]')
    into v_forms from eum_forms where ban in (0, v_ban) and ban <= public.eum_classes();

  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'recruits', v_rec, 'forms', v_forms);
end;
$$;

-- ── 칠판: 088 · 087 의 것에서 순서만 (전체 먼저 → 날짜 → 표의 줄 순서) ──
create or replace function public.eum_board(p_ban int, p_ver text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.eum_today();
  v_notice jsonb; v_closing jsonb; v_video jsonb; v_nums jsonb; v_ttv text; v_out jsonb; v_ver text;
  v_school jsonb; v_adm jsonb;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                              || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
                              || jsonb_build_object('s', to_char(start_date, 'YYYY-MM-DD'), 'e', to_char(end_date, 'YYYY-MM-DD'))
                            order by (ban <> 0), start_date, pos, created_at, id) filter (where kind = '공지'), '[]'),
         coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                              || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
                            order by (ban <> 0), start_date, pos, created_at, id) filter (where kind = '종례'), '[]')
    into v_notice, v_closing
    from eum_notices
    where ban in (0, p_ban) and v_today between start_date and end_date;

  select jsonb_build_object('id', video_id, 'title', title, 'mode', mode, 'key', key, 'start', start_sec)
    into v_video
    from eum_videos where day = v_today and ban in (0, p_ban)
    order by ban desc limit 1;

  select coalesce(jsonb_agg(num order by num), '[]'),
         md5(coalesce(string_agg(num || ':' || updated_at::text, ',' order by num), ''))
    into v_nums, v_ttv
    from eum_timetables where ban = p_ban;

  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', case when end_date > start_date then to_char(end_date, 'YYYY-MM-DD') else '' end,
           't', body, 'cat', category) order by start_date, created_at, id), '[]')
    into v_school
    from (select * from eum_events where ban in (0, p_ban) and end_date >= v_today
          order by start_date, created_at, id limit 150) e;

  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''), 't', title, 'cat', category,
           'q', case when tentative then 1 else 0 end) order by start_date, created_at, id), '[]')
    into v_adm
    from (select * from eum_admissions where start_date is not null and coalesce(end_date, start_date) >= v_today - 400
          order by start_date, created_at, id limit 150) a;

  v_out := jsonb_build_object(
    'ok', true, 'today', to_char(v_today, 'YYYY-MM-DD'),
    'notice', v_notice, 'closing', v_closing, 'school', v_school, 'adm', v_adm,
    'video', v_video, 'theme', public.eum_theme_of(p_ban), 'grade', public.eum_grade(),
    'nums', v_nums, 'ttv', v_ttv, 'neis', (select value from eum_settings where key = 'neis'));
  v_ver := md5(v_out::text);
  if p_ver = v_ver then
    return jsonb_build_object('same', true);
  end if;
  return v_out || jsonb_build_object('ver', v_ver);
end;
$$;

create or replace function public.eum_board_closing(p_ban int, p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_list jsonb;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                              || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
                            order by (ban <> 0), start_date, pos, created_at, id), '[]')
    into v_list
    from eum_notices
    where kind = '종례' and ban in (0, p_ban) and p_date between start_date and end_date
      and p_date between v_today - 365 and v_today;
  return jsonb_build_object('ok', true, 'date', to_char(p_date, 'YYYY-MM-DD'), 'closing', v_list);
end;
$$;

-- ── 함수 권한 ──
revoke all on function
  public.eum_touch(), public.eum_can_image(text), public.eum_image_used(text), public.eum_photo_until(date, text), public.eum_expire_images(),
  public.eum_sheet_notices(int, text), public.eum_save_notices(int, text, jsonb), public.eum_save_events(jsonb), public.eum_save_admissions(jsonb),
  public.eum_item_images(), public.eum_set_item_image(text, uuid, text, text),
  public.eum_list_events(), public.eum_list_admissions(),
  public.eum_student_schedule(text, text, text), public.eum_student_forms(text, text, text),
  public.eum_board(int, text), public.eum_board_closing(int, date)
  from public, anon, authenticated;
grant execute on function
  public.eum_board(int, text), public.eum_board_closing(int, date),
  public.eum_student_schedule(text, text, text), public.eum_student_forms(text, text, text)
  to anon, authenticated;
grant execute on function
  public.eum_can_image(text), public.eum_expire_images(),
  public.eum_sheet_notices(int, text), public.eum_save_notices(int, text, jsonb), public.eum_save_events(jsonb), public.eum_save_admissions(jsonb),
  public.eum_item_images(), public.eum_set_item_image(text, uuid, text, text),
  public.eum_list_events(), public.eum_list_admissions()
  to authenticated;
