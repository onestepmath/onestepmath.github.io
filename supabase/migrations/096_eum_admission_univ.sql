-- 이음: 입시 안내에 분류 '대학별'(대학 발표 · 논술 · 면접일) 추가. 095 다음. 여러 번 실행해도 안전.
-- 081~091 을 다시 돌리면 함수와 분류 제한이 옛 모양으로 돌아가므로 096 을 이어서 다시 실행.

alter table public.eum_admissions drop constraint if exists eum_admissions_category_check;
alter table public.eum_admissions add constraint eum_admissions_category_check check (category in ('일정', '대학별', '신청', '설명회', '자료', '기타'));

-- 091 의 것에서 분류에 '대학별'만 더함
create or replace function public.eum_admission_row(p jsonb)
returns public.eum_admissions language plpgsql stable set search_path = public as $$
declare r public.eum_admissions; v_date text; v_end text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '입력 값이 올바르지 않습니다.'; end if;
  r.category := p ->> 'category';
  if r.category is null or r.category not in ('일정', '대학별', '신청', '설명회', '자료', '기타') then raise exception '분류를 다시 선택해 주세요.'; end if;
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

-- 091 의 것에서 입시 부분만: '대학별'은 끝나지 않은 것만, 150건 한도를 따로 둠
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

  -- 진학 항목(신청 · 설명회 · 기타 · 대학별)은 끝나지 않은 것만. 내용 · 링크 · 사진은 있을 때만 넣음
  select coalesce(jsonb_agg(jsonb_build_object('d', to_char(start_date, 'YYYY-MM-DD'),
           'e', coalesce(to_char(end_date, 'YYYY-MM-DD'), ''), 't', title, 'cat', category,
           'q', case when tentative then 1 else 0 end, 'id', id)
           || case when body <> '' then jsonb_build_object('b', body) else '{}'::jsonb end
           || case when link <> '' then jsonb_build_object('l', link) else '{}'::jsonb end
           || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
           order by start_date, created_at, id), '[]')
    into v_adm
    from ((select * from eum_admissions where start_date is not null and category <> '대학별'
             and coalesce(end_date, start_date) >= case when category in ('신청', '설명회', '기타') then v_today else v_today - 400 end
           order by start_date, created_at, id limit 150)
          union all
          -- 대학별은 한도를 따로 (다른 대입 항목을 밀어내지 않게)
          (select * from eum_admissions where category = '대학별' and coalesce(end_date, start_date) >= v_today
           order by start_date, created_at, id limit 150)) a;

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

revoke all on function public.eum_admission_row(jsonb), public.eum_board(int, text) from public, anon, authenticated;
grant execute on function public.eum_board(int, text) to anon, authenticated;
