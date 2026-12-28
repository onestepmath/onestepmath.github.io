-- 이음: 공지 · 종례에 사진 1장. 085 다음. 여러 번 실행해도 안전.
-- 주의: 081 · 082 · 085 를 다시 돌리면 함수가 옛 모양으로 돌아가므로 086 을 이어서 다시 실행.
-- 버킷은 공개(주소를 알면 볼 수 있음, 주소는 무작위 uuid). 올리기 · 지우기는 그 반 공지를 쓸 수 있는 이음 교사만(eum_can_edit).

alter table public.eum_notices add column if not exists image text not null default '';
alter table public.eum_notices drop constraint if exists eum_notices_image_check;
alter table public.eum_notices add constraint eum_notices_image_check check (image = ''
  or image ~ '^([0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');

-- ── 사진 저장소 ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eum-notices', 'eum-notices', true, 1048576, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

-- 경로의 첫 칸이 대상 반(0 = 공통)
create or replace function public.eum_can_image(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when p_name ~ '^([0-9]|1[0-9]|20)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    then public.eum_is_staff() and public.eum_can_edit(split_part(p_name, '/', 1)::int) else false end;
$$;

drop policy if exists "eum notice images: staff insert" on storage.objects;
drop policy if exists "eum notice images: staff select" on storage.objects;
drop policy if exists "eum notice images: staff delete" on storage.objects;
create policy "eum notice images: staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'eum-notices' and public.eum_can_image(name));
-- 지우기(storage remove)는 select 권한도 필요. 공개 주소 읽기에는 정책이 필요 없음
create policy "eum notice images: staff select" on storage.objects for select to authenticated
  using (bucket_id = 'eum-notices' and public.eum_can_image(name));
create policy "eum notice images: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'eum-notices' and public.eum_can_image(name));

-- ── 칠판 · 학생 (085 의 eum_board 에 사진 있는 공지만 'img' 를 더함) ──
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
                            order by (ban <> 0), created_at, id) filter (where kind = '공지'), '[]'),
         coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                              || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
                            order by (ban <> 0), created_at, id) filter (where kind = '종례'), '[]')
    into v_notice, v_closing
    from eum_notices
    where ban in (0, p_ban) and v_today between start_date and end_date;

  -- 반 영상이 전체 영상보다 먼저
  select jsonb_build_object('id', video_id, 'title', title, 'mode', mode, 'key', key, 'start', start_sec)
    into v_video
    from eum_videos where day = v_today and ban in (0, p_ban)
    order by ban desc limit 1;

  select coalesce(jsonb_agg(num order by num), '[]'),
         md5(coalesce(string_agg(num || ':' || updated_at::text, ',' order by num), ''))
    into v_nums, v_ttv
    from eum_timetables where ban = p_ban;

  -- 학교 일정: 끝나지 않은 공통 · 우리 반 것
  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', case when end_date > start_date then to_char(end_date, 'YYYY-MM-DD') else '' end,
           't', body, 'cat', category) order by start_date, created_at, id), '[]')
    into v_school
    from (select * from eum_events where ban in (0, p_ban) and end_date >= v_today
          order by start_date, created_at, id limit 150) e;

  -- 대입 일정: 시간표에 필요해 지난 것도 400일 전까지. 내용 · 링크 · 작성자는 보내지 않음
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

-- ── 교사 (085 의 것에 사진 경로를 더함) ──
create or replace function public.eum_list_notices()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_head boolean := public.eum_is_head(); v_mine int := public.eum_my_ban(); v_list jsonb;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'ban', ban, 'kind', kind, 'text', body,
      'start', to_char(start_date, 'YYYY-MM-DD'), 'end', to_char(end_date, 'YYYY-MM-DD'),
      'author', author, 'image', image, 'canDelete', public.eum_can_edit(ban)) order by created_at, id), '[]')
    into v_list
    from eum_notices
    where end_date >= v_today and ban <= public.eum_classes() and (v_head or ban = 0 or ban = v_mine);
  return jsonb_build_object('today', to_char(v_today, 'YYYY-MM-DD'), 'notices', v_list);
end;
$$;

-- 인자가 늘어 옛 함수(5개)는 지움. p_image 는 기본값이 있어 옛 화면의 등록도 그대로 됨
drop function if exists public.eum_add_notice(int, text, text, date, date);
create or replace function public.eum_add_notice(p_ban int, p_kind text, p_text text, p_start date, p_end date, p_image text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_text text := btrim(coalesce(p_text, ''), E' \t\r\n'); v_id uuid; v_image text := coalesce(p_image, '');
begin
  if p_ban is null or p_ban < 0 or p_ban > public.eum_classes() then raise exception '대상 반을 다시 선택해 주세요.'; end if;
  if not public.eum_is_staff() or not public.eum_can_edit(p_ban) then raise exception '이 대상에는 안내를 등록할 권한이 없습니다.'; end if;
  if p_kind is null or p_kind not in ('공지', '종례') then raise exception '구분을 다시 선택해 주세요.'; end if;
  if p_start is null or p_end is null then raise exception '날짜를 올바르게 입력해 주세요.'; end if;
  if p_end < p_start then raise exception '끝나는 날은 시작일보다 빠를 수 없습니다.'; end if;
  if char_length(v_text) < 1 or char_length(v_text) > 500 then raise exception '안내 내용은 1자 이상 500자 이하로 입력해 주세요.'; end if;
  -- 사진 경로는 '대상 반/무작위 uuid.jpg' 만 (다른 주소 · 다른 반 폴더는 거절)
  if v_image <> '' and v_image !~ ('^' || p_ban || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
    raise exception '사진을 다시 골라 주세요.';
  end if;
  if (select count(*) from eum_notices where ban = p_ban and end_date >= public.eum_today()) >= 100 then
    raise exception '이 대상의 안내가 너무 많아요. 지난 것을 지워 주세요.';
  end if;
  insert into eum_notices (ban, kind, body, start_date, end_date, author, image)
    values (p_ban, p_kind, v_text, p_start, p_end, coalesce(public.eum_my_name(), ''), v_image)
    returning id into v_id;
  return v_id;
end;
$$;

-- ── 함수 권한 ──
revoke all on function
  public.eum_can_image(text), public.eum_board(int, text), public.eum_list_notices(), public.eum_add_notice(int, text, text, date, date, text)
  from public, anon, authenticated;
grant execute on function public.eum_board(int, text) to anon, authenticated;
grant execute on function public.eum_can_image(text), public.eum_list_notices(), public.eum_add_notice(int, text, text, date, date, text) to authenticated;
