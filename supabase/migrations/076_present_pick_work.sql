-- 076: 교실 화면 [맞힌 풀이 보기]의 [좋은 풀이] (2026-12). 화면에는 이름 · 학번이 끝까지 없고, 서버가 풀이의 학생을 찾아
-- teacher_notes에 칩 '풀이 선정' 한 건(작성자 = 교실 코드의 교사). pick_problem이 있는 것만 이 기능이 만든 기록.
-- 같은 학생 · 문제지 · 문항은 한 번만. 학번 변경 · 학생 삭제는 teacher_notes의 외래키(cascade)로 따라감.
-- 여러 번 실행해도 안전.
alter table public.teacher_notes add column if not exists pick_problem uuid;
create unique index if not exists teacher_notes_pick on public.teacher_notes (student_no, set_id, pick_problem) where pick_problem is not null;

-- 075와 같고 picked(이미 뽑았는지)만 더함. 반환에 학번 · 이름 없음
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
                where n.student_no = x.student_no and n.set_id = s.id and n.pick_problem = p_problem)) order by x.o), '[]'::jsonb) into v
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

-- [좋은 풀이] 누르기(p_on true) · 취소(false). 마감 뒤, 그 수업에서 맞힌 풀이(present_good_work와 같은 조건)만. { picked }만 돌려줌
create or replace function public.present_pick_work(p_code text, p_deck uuid, p_problem uuid, p_work bigint, p_on boolean)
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
    return jsonb_build_object('error', '지금은 이 풀이를 고를 수 없어요.');
  end if;

  if not coalesce(p_on, false) then
    delete from teacher_notes where student_no = v_no and set_id = s.id and pick_problem = p_problem;
    return jsonb_build_object('picked', false);
  end if;

  -- 'N번': 문제 번호표가 있으면 그것, 없으면 문제지 안 순서
  select nullif(trim(label), '') into v_label from problems where id = p_problem;
  select t.n into v_rank from (select problem_id, row_number() over (order by position) as n from set_items where set_id = s.id) t
   where t.problem_id = p_problem;
  v_label := coalesce(v_label, v_rank::text);
  if v_label ~ '^[0-9]{1,4}$' then v_label := v_label::int::text || '번'; end if;
  v_tail := coalesce(' · ' || left(v_label, 20), '');
  insert into teacher_notes (student_no, set_id, pick_problem, body, tag, ctx, author)
  values (v_no, s.id, p_problem, '', '풀이 선정', left(s.title, 80 - char_length(v_tail)) || v_tail, public.present_code_owner(p_code))
  on conflict (student_no, set_id, pick_problem) where pick_problem is not null do nothing;
  return jsonb_build_object('picked', true);
end $$;
revoke all on function public.present_pick_work(text, uuid, uuid, bigint, boolean) from public;
grant execute on function public.present_pick_work(text, uuid, uuid, bigint, boolean) to anon, authenticated;

-- 학생 본인의 선정 횟수만(뱃지). 메모 내용은 주지 않음
create or replace function public.get_my_pick_count(p_student_no text, p_student_name text, p_pin text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_check jsonb; v_no text := left(trim(coalesce(p_student_no, '')), 20);
begin
  v_check := public.check_student(v_no, p_student_name, p_pin, false);
  if v_check ? 'error' then return v_check; end if;
  if v_check ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정하세요.'); end if;
  return jsonb_build_object('n', (select count(*) from teacher_notes where student_no = v_no and pick_problem is not null));
end $$;
revoke all on function public.get_my_pick_count(text, text, text) from public;
grant execute on function public.get_my_pick_count(text, text, text) to anon, authenticated;
