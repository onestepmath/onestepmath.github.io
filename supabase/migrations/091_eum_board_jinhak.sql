-- 이음: 칠판 '진학 안내' 칸 + 세부 창. 090 다음. 여러 번 실행해도 안전.
-- 진학 담당(eum_staff.jinhak)만 진학 안내를 올림, 입시 안내에 분류 '신청' 추가, eum_board 가 입시 항목의 id · 내용 · 링크 · 사진을 내보냄 (입시 안내는 원래 모든 학생에게 보이는 글).
-- 081 · 082 · 085 · 086 · 088 · 089 를 다시 돌리면 함수가 옛 모양으로 돌아가므로 091 을 이어서 다시 실행.

alter table public.eum_admissions drop constraint if exists eum_admissions_category_check;
alter table public.eum_admissions add constraint eum_admissions_category_check check (category in ('일정', '신청', '설명회', '자료', '기타'));

-- 082 의 것에서 분류에 '신청'만 더함
create or replace function public.eum_admission_row(p jsonb)
returns public.eum_admissions language plpgsql stable set search_path = public as $$
declare r public.eum_admissions; v_date text; v_end text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  r.category := p ->> 'category';
  if r.category is null or r.category not in ('일정', '신청', '설명회', '자료', '기타') then raise exception '분류를 다시 선택해 주세요.'; end if;
  r.title := public.eum_clean_line(p ->> 'title');
  if char_length(r.title) < 1 or char_length(r.title) > 60 then raise exception '제목은 1자 이상 60자 이하로 입력해 주세요.'; end if;
  r.body := btrim(regexp_replace(regexp_replace(coalesce(p ->> 'text', ''), '\r\n?', E'\n', 'g'),
                                 '[\x01-\x09\x0B-\x1F\x7F\u200B-\u200F\u202A-\u202E]', ' ', 'g'), E' \n');
  if char_length(r.body) > 1000 then raise exception '내용은 1000자 이하로 입력해 주세요.'; end if;
  v_date := btrim(coalesce(p ->> 'date', ''));
  v_end := btrim(coalesce(p ->> 'end', ''));
  if v_date <> '' then
    if v_date !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
    r.start_date := v_date::date;   -- 없는 날짜는 여기서 오류
  end if;
  if v_end <> '' then
    if v_end !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or r.start_date is null or v_end::date < r.start_date then
      raise exception '끝나는 날은 날짜와 같거나 뒤여야 합니다.';
    end if;
    if v_end::date - r.start_date > 200 then raise exception '기간은 200일 이하로 넣어 주세요.'; end if;
    if v_end::date > r.start_date then r.end_date := v_end::date; end if;
  end if;
  r.tentative := coalesce(p ->> 'tentative', '') = 'true';
  r.link := btrim(coalesce(p ->> 'link', ''));
  if r.link <> '' and (char_length(r.link) > 500 or r.link !~* '^https?://[^/?#@\s<>"''`\\]+([/?#][^\s<>"''`\\]*)?$') then
    raise exception '링크는 http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다.';
  end if;
  return r;
end;
$$;

-- 089 의 것에서 입시 부분만 바뀜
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

  -- 진학 항목(신청 · 설명회 · 기타)은 끝나지 않은 것만. 내용 · 링크 · 사진은 있을 때만 넣음
  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''), 't', title, 'cat', category,
           'q', case when tentative then 1 else 0 end, 'id', id)
           || case when body <> '' then jsonb_build_object('b', body) else '{}'::jsonb end
           || case when link <> '' then jsonb_build_object('l', link) else '{}'::jsonb end
           || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
           order by start_date, created_at, id), '[]')
    into v_adm
    from (select * from eum_admissions where start_date is not null
            and coalesce(end_date, start_date) >= case when category in ('신청', '설명회', '기타') then v_today else v_today - 400 end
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


-- ── 진학 담당 ── 진학 안내(입시 안내)를 쓰고 고치는 사람 = 관리자 · 부장 · 진학 담당. 담임 · 일반 교사는 보기만.
alter table public.eum_staff add column if not exists jinhak boolean not null default false;

create or replace function public.eum_can_add_admission()
returns boolean language sql stable security definer set search_path = public as $$
  select public.eum_is_head() or exists (
    select 1 from eum_staff
    where active and jinhak and email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- 담당 지정: 관리자 · 부장 (관리자 계정은 관리자만)
create or replace function public.eum_set_jinhak(p_email text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  if not public.eum_is_head() then raise exception '부장만 할 수 있어요.'; end if;
  select role into v_role from eum_staff where email = lower(p_email) for update;
  if not found then raise exception '교사를 찾지 못했어요. 새로고침해 주세요.'; end if;
  if v_role = '관리자' and public.eum_role() <> '관리자' then raise exception '관리자 계정은 관리자만 바꿀 수 있어요.'; end if;
  update eum_staff set jinhak = coalesce(p_on, false) where email = lower(p_email);
end;
$$;

-- 아래 일곱 개는 082 · 089 의 것에서 '담임 · 자기 글' 조건만 '진학 담당'으로 바꿈
create or replace function public.eum_save_admission(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.eum_admissions; v_id uuid;
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  r := public.eum_admission_row(p);
  if coalesce(p ->> 'id', '') = '' then
    insert into eum_admissions (category, title, body, start_date, end_date, tentative, link, author, owner)
      values (r.category, r.title, r.body, r.start_date, r.end_date, r.tentative, r.link,
              coalesce(public.eum_my_name(), ''), public.eum_my_email())
      returning id into v_id;
    return v_id;
  end if;
  v_id := (p ->> 'id')::uuid;
  perform 1 from eum_admissions where id = v_id for update;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
  update eum_admissions set category = r.category, title = r.title, body = r.body, start_date = r.start_date,
    end_date = r.end_date, tentative = r.tentative, link = r.link where id = v_id;
  return v_id;
end;
$$;

create or replace function public.eum_delete_admission(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  delete from eum_admissions where id = p_id;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.'; end if;
end;
$$;

create or replace function public.eum_add_admissions(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; r public.eum_admissions; v_added int := 0; v_skipped int := 0;
  v_name text := coalesce(public.eum_my_name(), ''); v_me text := public.eum_my_email();
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception '넣을 일정이 없습니다.'; end if;
  if jsonb_array_length(p_items) > 300 then raise exception '한 번에 300줄까지 넣을 수 있습니다. 파일을 나눠 주세요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_admissions'));
  for x in select value from jsonb_array_elements(p_items) loop
    r := public.eum_admission_row(x);
    if r.start_date is null then raise exception '시작일 칸이 비어 있습니다.'; end if;
    if exists (select 1 from eum_admissions a where regexp_replace(a.title, '\s', '', 'g') = regexp_replace(r.title, '\s', '', 'g')
               and a.start_date = r.start_date) then
      v_skipped := v_skipped + 1;
    else
      insert into eum_admissions (category, title, body, start_date, end_date, tentative, link, author, owner)
        values (r.category, r.title, r.body, r.start_date, r.end_date, r.tentative, r.link, v_name, v_me);
      v_added := v_added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

create or replace function public.eum_list_admissions()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_head boolean := public.eum_is_head(); v_add boolean := public.eum_can_add_admission();
  v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ver', updated_at::text, 'category', category, 'title', title, 'text', body,
      'date', coalesce(to_char(start_date, 'YYYY-MM-DD'), ''), 'end', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''),
      'tentative', tentative, 'link', link, 'author', author, 'image', image, 'keep', keep,
      'canEdit', v_add) order by created_at desc, id), '[]')
    into v_list from eum_admissions;
  return jsonb_build_object('today', to_char(public.eum_today(), 'YYYY-MM-DD'), 'canAdd', v_add, 'canDefaults', v_head, 'items', v_list);
end;
$$;

create or replace function public.eum_save_admissions(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; old public.eum_admissions%rowtype; r public.eum_admissions; v_image text; v_keep text;
  v_conf jsonb := '[]'; v_drop text[] := '{}'; v_saved int := 0;
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then raise exception '한 번에 100줄까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_admissions'));
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'id', '') <> '' then
      select * into old from eum_admissions where id = (x ->> 'id')::uuid for update;
      if not found then
        if coalesce(x ->> 'del', '') <> 'true' then v_conf := v_conf || jsonb_build_object('key', x ->> 'key', 'gone', true); end if;
        continue;
      end if;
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
    where image <> '' and v_add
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

create or replace function public.eum_can_image(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p_name, '/', 1); v_me text := public.eum_my_email();
begin
  if p_name is null or p_name !~ '^(a|[0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then return false; end if;
  if not public.eum_is_staff() then return false; end if;
  if v_folder = 'a' then
    return public.eum_can_add_admission();
  end if;
  return public.eum_can_edit(v_folder::int)
    and (public.eum_is_head() or (not exists (select 1 from eum_recruits where image = p_name and owner <> v_me)
                                  and not exists (select 1 from eum_forms where image = p_name and owner <> v_me)));
end;
$$;

-- ── 함수 권한 ──
revoke all on function public.eum_admission_row(jsonb), public.eum_board(int, text), public.eum_can_add_admission(), public.eum_set_jinhak(text, boolean),
  public.eum_save_admission(jsonb), public.eum_delete_admission(uuid), public.eum_add_admissions(jsonb), public.eum_list_admissions(),
  public.eum_save_admissions(jsonb), public.eum_expire_images(), public.eum_can_image(text) from public, anon, authenticated;
grant execute on function public.eum_board(int, text) to anon, authenticated;
grant execute on function public.eum_set_jinhak(text, boolean), public.eum_save_admission(jsonb), public.eum_delete_admission(uuid),
  public.eum_add_admissions(jsonb), public.eum_list_admissions(), public.eum_save_admissions(jsonb), public.eum_expire_images(),
  public.eum_can_image(text) to authenticated;
