-- 099: 지원 대학 알림에 반을 더함. 098 다음. 여러 번 실행해도 안전. 097 을 다시 돌리면 099 도 다시.
-- 2026-12-29 사용자: 담임에게 '우리 반 지원 대학 발표일'을 알리려면 반이 필요함.
-- 저장하는 것은 반 · 대학 · 전형뿐 (학번 · 이름 · 학과 · 인원 수 · 성적은 칸 자체가 없음).
-- 보기: 관리자 · 부장 · 진학 담당은 모든 반, 그 밖의 교사는 자기 반만 (반이 없으면 안 보임).
-- ban 0 = 반 없이 올린 옛 자료

alter table public.eum_app_univs add column if not exists ban smallint not null default 0 check (ban between 0 and 20);
alter table public.eum_app_univs drop constraint if exists eum_app_univs_pkey;
alter table public.eum_app_univs add constraint eum_app_univs_pkey primary key (grade, ban, univ, track);

create or replace function public.eum_apply_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_grade int := public.eum_grade(); v_all boolean := public.eum_can_add_admission(); v_ban int; v_list jsonb; v_at text;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select ban into v_ban from eum_staff where active and email = lower(coalesce(auth.jwt() ->> 'email', ''));
  select coalesce(jsonb_agg(jsonb_build_object('ban', ban, 'univ', univ, 'track', track) order by univ, track, ban), '[]'),
         to_char(max(created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD')
    into v_list, v_at
    from eum_app_univs where grade = v_grade and (v_all or ban = v_ban);
  return jsonb_build_object('grade', v_grade, 'canManage', v_all, 'at', v_at, 'items', v_list);
end;
$$;

-- p_rows: [{ban, univ, track}] 세 가지만 읽음. 통째로 바꿈(한 줄이라도 틀리면 아무것도 안 바뀜)
create or replace function public.eum_apply_save(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; v_grade int := public.eum_grade(); v_max int := public.eum_classes(); v_univ text; v_ban int; v_saved int;
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception '저장할 줄이 없습니다.'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception '한 번에 5000건까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_app_univs'));
  delete from eum_app_univs where true;   -- 지난 학년 것도 남기지 않음
  for x in select value from jsonb_array_elements(p_rows) loop
    if coalesce(x ->> 'ban', '') !~ '^[0-9]{1,2}$' then raise exception '반이 없는 줄이 있어요. 화면을 새로고침한 뒤 다시 올려 주세요.'; end if;
    v_ban := (x ->> 'ban')::int;
    if v_ban < 1 or v_ban > v_max then raise exception '%반은 없는 반이에요. 설정의 반 수를 확인해 주세요.', v_ban; end if;
    v_univ := coalesce(public.eum_clean_line(x ->> 'univ'), '');
    if v_univ = '' then raise exception '대학 이름이 빈 줄이 있어요.'; end if;
    insert into eum_app_univs (grade, ban, univ, track)
      values (v_grade, v_ban, v_univ, coalesce(public.eum_clean_line(x ->> 'track'), ''))
      on conflict do nothing;
  end loop;
  select count(*)::int into v_saved from eum_app_univs;
  return jsonb_build_object('saved', v_saved);
end;
$$;

revoke all on function public.eum_apply_list(), public.eum_apply_save(jsonb) from public, anon, authenticated;
grant execute on function public.eum_apply_list(), public.eum_apply_save(jsonb) to authenticated;
