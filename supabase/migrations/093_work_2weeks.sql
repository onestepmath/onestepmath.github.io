-- 펜 풀이 2주 보관 (2026-12 사용자, 여러 번 실행해도 안전)
-- 쓴 지 14일이 지난 문제 풀이 그림(work.data)만 비움. 줄은 남겨 둠: 수업 중 5초 안에 맞힌 답의 판정(035 fast_ok)이 '풀이가 있었나'를 보기 때문.
-- 남기는 것(오답노트): 학생 · 문제마다 틀린 응시에 붙은 최신 풀이 하나, 해결할 때까지. 단 가장 최근 3월 1일(한국 날짜) 전에 쓴 것은 모두 비움.
-- 답 · 점수 · 시간, 관찰 메모(teacher_notes), 설명 필기(focus_notes), 수행평가 제출물은 건드리지 않음.

-- 학생 · 문제마다 틀린 응시에 붙은 비어 있지 않은 풀이 중 최신 하나 (올해 3월 1일부터 쓴 것만)
create or replace function public.latest_wrong_work(p_student_no text default null)
returns table (id bigint, student_no text, problem_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct on (w.student_no, w.problem_id) w.id, w.student_no, w.problem_id
  from work w
  join responses r on r.attempt_id = w.attempt_id and r.problem_id = w.problem_id and not r.is_correct
  cross join (select now() at time zone 'Asia/Seoul' as t) k
  where w.data <> '' and (p_student_no is null or w.student_no = p_student_no)
    and w.updated_at >= make_timestamptz(extract(year from k.t)::int - case when extract(month from k.t) < 3 then 1 else 0 end, 3, 1, 0, 0, 0, 'Asia/Seoul')
  order by w.student_no, w.problem_id, w.updated_at desc, w.id desc
$$;
revoke all on function public.latest_wrong_work(text) from public, anon, authenticated;

-- 해결 판정은 js/student.js noteSolved 와 같음: 비슷한 문제 맞힘 · 복습 맞힘 · get_wrong_note(053)의 fixed
create or replace function public.purge_old_work() returns int
language sql security definer set search_path = public as $$
  with latest as (
    select distinct on (a.student_no, a.set_id) a.id, a.student_no
    from attempts a order by a.student_no, a.set_id, a.created_at desc),
  lr as (
    select l.student_no, r.problem_id, bool_and(r.is_correct) ok
    from latest l join responses r on r.attempt_id = l.id group by l.student_no, r.problem_id),
  cfix as (
    select c.student_no, c.problem_id, bool_or(c.ever_ok) ok
    from public.chal_firsts(null) c where not c.is_correct group by c.student_no, c.problem_id),
  keep as (
    select k.id from public.latest_wrong_work(null) k
    left join lr on lr.student_no = k.student_no and lr.problem_id = k.problem_id
    left join cfix on cfix.student_no = k.student_no and cfix.problem_id = k.problem_id
    where not coalesce(lr.ok, cfix.ok, false)
      and not exists (select 1 from twin_tries tt where tt.student_no = k.student_no and tt.problem_id = k.problem_id
                      and (tt.is_correct is true or tt.review_ok is true))),
  x as (
    update work w set data = ''
    from (select now() at time zone 'Asia/Seoul' as t) n
    where w.data <> ''
      and (w.updated_at < make_timestamptz(extract(year from n.t)::int - case when extract(month from n.t) < 3 then 1 else 0 end, 3, 1, 0, 0, 0, 'Asia/Seoul')
           or (w.updated_at < now() - interval '14 days' and w.id not in (select id from keep)))
    returning 1)
  select count(*)::int from x;
$$;
revoke all on function public.purge_old_work() from public, anon, authenticated;

-- 학생: 오답노트에서 '틀렸을 때 내 풀이' (본인 것만, 위와 같은 기준. 해결했어도 아직 안 비워졌으면 돌려줌)
create or replace function public.get_my_wrong_work(p_student_no text, p_student_name text, p_pin text, p_problem_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_check jsonb; v_no text := left(trim(coalesce(p_student_no, '')), 20);
begin
  v_check := public.check_student(v_no, p_student_name, p_pin, false);
  if v_check ? 'error' then return v_check; end if;
  if v_check ->> 'status' <> 'ok' then return jsonb_build_object('error', '아직 등록되지 않은 학생입니다.'); end if;
  return coalesce((
    select jsonb_build_object('data', w.data, 'at', w.updated_at)
    from public.latest_wrong_work(v_no) k join work w on w.id = k.id
    where k.problem_id = p_problem_id), '{}'::jsonb);
end $$;
revoke all on function public.get_my_wrong_work(text, text, text, uuid) from public;
grant execute on function public.get_my_wrong_work(text, text, text, uuid) to anon, authenticated;

-- 하루 한 번 (한국 시간 새벽 4시 41분)
create extension if not exists pg_cron;
select cron.unschedule('purge-work-daily') where exists (select 1 from cron.job where jobname = 'purge-work-daily');
select cron.schedule('purge-work-daily', '41 19 * * *', $$select public.purge_old_work()$$);
