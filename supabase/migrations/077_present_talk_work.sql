-- 077: 교실 화면 맞힌 풀이의 [발표함] (2026-12). [좋은 풀이]로 고른 풀이에만. 서버가 풀이의 학생을 찾아
-- teacher_notes에 칩 '발표' 한 건(작성자 = 교실 코드의 교사). talk_problem이 있는 것만 이 버튼이 만든 기록이라,
-- 취소해도 리모컨 칩 '발표'는 안 지움. '풀이 선정'(pick_problem, 뱃지 횟수)과는 따로: 선정을 취소해도 발표 기록은 남음.
-- 같은 학생 · 문제지 · 문항은 한 번만. 여러 번 실행해도 안전.
alter table public.teacher_notes add column if not exists talk_problem uuid;
create unique index if not exists teacher_notes_talk on public.teacher_notes (student_no, set_id, talk_problem) where talk_problem is not null;

-- 076과 같고 talked(발표 기록이 있는지)만 더함. 반환에 학번 · 이름 없음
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
           else jsonb_build_object('id', x.id) end
           || jsonb_build_object('picked', exists (select 1 from teacher_notes n
                where n.student_no = x.student_no and n.set_id = s.id and n.pick_problem = p_problem),
              'talked', exists (select 1 from teacher_notes n
                where n.student_no = x.student_no and n.set_id = s.id and n.talk_problem = p_problem)) order by x.o), '[]'::jsonb) into v
  from (
    select t.id, t.student_no, t.data, md5(t.id::text || s.live_at::text) as o
    from (
      select distinct on (a.student_no) w.id, a.student_no, w.data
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

-- [발표함] 누르기(p_on true) · 취소(false). 코드 · 마감 · 맞힌 풀이 조건은 present_pick_work와 같음. { talked }만 돌려줌
create or replace function public.present_talk_work(p_code text, p_deck uuid, p_problem uuid, p_work bigint, p_on boolean)
 returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare d decks; s problem_sets; v_no text; v_label text; v_rank int; v_tail text;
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
  if d.id is not null and d.set_id is not null then
    select * into s from problem_sets where id = d.set_id;
    if s.live_at is not null and coalesce(public.solve_phase(s), 'closed') = 'closed' then
      select a.student_no into v_no
        from work w
        join attempts a on a.id = w.attempt_id
        join responses r on r.attempt_id = a.id and r.problem_id = p_problem
       where w.id = p_work and w.problem_id = p_problem
         and a.set_id = s.id and a.in_class and a.created_at >= s.live_at
         and r.is_correct and not coalesce(r.carried, false)
         and position('"s":[[' in w.data) > 0
         and (r.seconds is null or r.seconds > public.guess_secs() or public.fast_ok(a.id, p_problem));
    end if;
  end if;
  if v_no is null or not exists (select 1 from students where student_no = v_no) then
    return jsonb_build_object('error', '지금은 이 풀이에 발표 기록을 남길 수 없어요.');
  end if;

  if not coalesce(p_on, false) then
    delete from teacher_notes where student_no = v_no and set_id = s.id and talk_problem = p_problem;
    return jsonb_build_object('talked', false);
  end if;
  -- [좋은 풀이]로 고른 풀이에만 남김
  if not exists (select 1 from teacher_notes where student_no = v_no and set_id = s.id and pick_problem = p_problem) then
    return jsonb_build_object('error', '먼저 좋은 풀이로 골라 주세요.');
  end if;

  -- 'N번': 문제 번호표가 있으면 그것, 없으면 문제지 안 순서
  select nullif(trim(label), '') into v_label from problems where id = p_problem;
  select t.n into v_rank from (select problem_id, row_number() over (order by position) as n from set_items where set_id = s.id) t
   where t.problem_id = p_problem;
  v_label := coalesce(v_label, v_rank::text);
  if v_label ~ '^[0-9]{1,4}$' then v_label := v_label::int::text || '번'; end if;
  v_tail := coalesce(' · ' || left(v_label, 20), '');
  insert into teacher_notes (student_no, set_id, talk_problem, body, tag, ctx, author)
  values (v_no, s.id, p_problem, '', '발표', left(s.title, 80 - char_length(v_tail)) || v_tail, public.present_code_owner(p_code))
  on conflict (student_no, set_id, talk_problem) where talk_problem is not null do nothing;
  return jsonb_build_object('talked', true);
end $$;
revoke all on function public.present_talk_work(text, uuid, uuid, bigint, boolean) from public;
grant execute on function public.present_talk_work(text, uuid, uuid, bigint, boolean) to anon, authenticated;
