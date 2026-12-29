-- 097: 지원 대학 알림. 096 다음. 여러 번 실행해도 안전.
-- 2026-12-29 사용자: 학생 정보 없이. 저장하는 것은 '우리 학년에서 누군가 지원한' 대학 · 전형 목록뿐
-- (학번 · 이름 · 학과 · 인원 수 · 성적은 칸 자체가 없음). 대학별 일정과 맞춰 발표일에 알림.
-- 올리기 · 지우기: 관리자 · 부장 · 진학 담당. 보기: 이음 교사. 학생 · 칠판은 못 봄. 표는 직접 권한 없음.

create table if not exists public.eum_app_univs (
  grade      smallint not null check (grade in (1, 2, 3)),
  univ       text not null check (char_length(univ) between 1 and 40),
  track      text not null default '' check (char_length(track) <= 60),
  created_at timestamptz not null default now(),
  primary key (grade, univ, track)
);
alter table public.eum_app_univs enable row level security;
revoke all on public.eum_app_univs from anon, authenticated;

create or replace function public.eum_apply_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_grade int := public.eum_grade(); v_list jsonb; v_at text;
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('univ', univ, 'track', track) order by univ, track), '[]'),
         to_char(max(created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD')
    into v_list, v_at
    from eum_app_univs where grade = v_grade;
  return jsonb_build_object('grade', v_grade, 'canManage', public.eum_can_add_admission(), 'at', v_at, 'items', v_list);
end;
$$;

-- p_rows: [{univ, track}] 두 가지만 읽음. 통째로 바꿈(한 줄이라도 틀리면 아무것도 안 바뀜)
create or replace function public.eum_apply_save(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x jsonb; v_grade int := public.eum_grade(); v_univ text; v_saved int;
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception '저장할 줄이 없습니다.'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception '한 번에 2000건까지 저장할 수 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('eum_app_univs'));
  delete from eum_app_univs where true;   -- 지난 학년 것도 남기지 않음
  for x in select value from jsonb_array_elements(p_rows) loop
    v_univ := coalesce(public.eum_clean_line(x ->> 'univ'), '');
    if v_univ = '' then raise exception '대학 이름이 빈 줄이 있어요.'; end if;
    insert into eum_app_univs (grade, univ, track)
      values (v_grade, v_univ, coalesce(public.eum_clean_line(x ->> 'track'), ''))
      on conflict do nothing;
  end loop;
  select count(*)::int into v_saved from eum_app_univs;
  return jsonb_build_object('saved', v_saved);
end;
$$;

create or replace function public.eum_apply_clear()
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not public.eum_can_add_admission() then raise exception '진학 담당 · 부장 선생님만 할 수 있습니다.'; end if;
  delete from eum_app_univs where true;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.eum_apply_list(), public.eum_apply_save(jsonb), public.eum_apply_clear() from public, anon, authenticated;
grant execute on function public.eum_apply_list(), public.eum_apply_save(jsonb), public.eum_apply_clear() to authenticated;
