-- 075: 교실 화면 [맞힌 풀이 보기] (2026-12). 고른 문제를 설명할 때 이번 수업에서 맞힌 학생의 펜 풀이를 이름 없이.
-- 교실 코드로만(present_* 함수와 같은 코드 확인 · 시도 제한). 마감 전(풀이 중)에는 주지 않음.
-- 빈 풀이 · 찍은 답(5초 이하, fast_ok로 인정 안 된 것) · 옮겨 온 답은 뺌. 학번 · 이름은 내려주지 않음.
-- p_data = false면 번호(id)만(버튼을 보일지 확인), true면 풀이까지. 최대 8장, 순서는 섞되 같은 수업에서는 고정.
-- 여러 번 실행해도 안전.
create or replace function public.present_good_work(p_code text, p_deck uuid, p_problem uuid, p_data boolean default false)
 returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare d decks; s problem_sets; v jsonb;
begin
  if (select count(*) from present_tries where at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('error', '코드를 여러 번 잘못 넣어서 잠시 막혔어요. 몇 분 뒤에 다시 해 주세요.');
  end if;
  if not public.present_code_ok(p_code) then
    insert into present_tries default values;
    delete from present_tries where at < now() - interval '1 day';
    return jsonb_build_object('error', '코드 시간이 지났어요.');
  end if;
  d := public.present_pick(p_code, p_deck);
  if d.id is null or d.set_id is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  select * into s from problem_sets where id = d.set_id;
  -- 수업이 끝났거나(null) 마감(closed)일 때만
  if s.live_at is null or coalesce(public.solve_phase(s), 'closed') <> 'closed' then
    return jsonb_build_object('items', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(case when p_data then jsonb_build_object('id', x.id, 'data', x.data)
           else jsonb_build_object('id', x.id) end order by x.o), '[]'::jsonb) into v
  from (
    select t.id, t.data, md5(t.id::text || s.live_at::text) as o
    from (
      select distinct on (a.student_no) w.id, w.data
      from attempts a
      join responses r on r.attempt_id = a.id and r.problem_id = p_problem
      join work w on w.attempt_id = a.id and w.problem_id = p_problem
      where a.set_id = s.id and a.in_class and a.created_at >= s.live_at
        and r.is_correct and not coalesce(r.carried, false)
        and position('"s":[[' in w.data) > 0
        and (r.seconds is null or r.seconds > public.guess_secs() or public.fast_ok(a.id, p_problem))
      order by a.student_no, a.created_at desc, w.updated_at desc
    ) t
    order by o
    limit 8
  ) x;
  return jsonb_build_object('items', v);
end $$;

revoke all on function public.present_good_work(text, uuid, uuid, boolean) from public;
grant execute on function public.present_good_work(text, uuid, uuid, boolean) to anon, authenticated;
