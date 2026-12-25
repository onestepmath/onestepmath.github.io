-- 085 단원 문제집 '3일 뒤 다시 도전' (2026-12 사용자). 여러 번 실행해도 안전. 표 · 자료는 바꾸지 않고 함수만 더하고 고침.
-- 회마다 인정 기록 = 처음 제출. 거기서 한국 날짜로 retry_days()일 지난 전체 다시 풀기가 있으면 그것으로 바뀜(반복, 낮아져도). '틀린 문제만'은 안 셈.
-- 성취도 · 교사 화면은 지금처럼 최근 응시(다시 푼 점수 반영), 시간 통계 · 속도 순위는 처음 기록.
begin;

create or replace function public.series_record_at(p_set_id uuid, p_no text)
returns timestamptz language plpgsql stable set search_path = public as $$
declare v_rec timestamptz; r record;
begin
  for r in select created_at from attempts where set_id = p_set_id and student_no = p_no and not coalesce(only_wrong, false) order by created_at loop
    if v_rec is null or (r.created_at at time zone 'Asia/Seoul')::date >= (v_rec at time zone 'Asia/Seoul')::date + public.retry_days() then
      v_rec := r.created_at;
    end if;
  end loop;
  return v_rec;
end $$;
revoke all on function public.series_record_at(uuid, text) from public, anon, authenticated;

create or replace function public.get_series_redo(p_student_no text, p_student_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_check jsonb;
  v_no text := left(trim(coalesce(p_student_no, '')), 20);
begin
  v_check := public.check_student(v_no, p_student_name, p_pin, false);
  if v_check ? 'error' then return v_check; end if;
  if v_check ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정하세요.'); end if;
  return jsonb_build_object('attempts', coalesce((
    select jsonb_agg(jsonb_build_object(
      'set_id', a.set_id, 'at', a.created_at, 'score', a.score, 'total', a.total,
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'my_sec', r.seconds, 'my_ok', true, 'fast', coalesce(public.attempt_is_fast(a.id), false),
          'guess', r.seconds <= public.guess_secs() and not public.fast_ok(a.id, r.problem_id),
          'targets', to_jsonb(public.blend_targets(public.time_est(p.difficulty, p.time_factor), null, 0))))
        from responses r join problems p on p.id = r.problem_id
        where r.attempt_id = a.id and r.is_correct and r.seconds is not null and not coalesce(r.carried, false)), '[]'::jsonb))
      order by a.created_at)
    from attempts a join problem_sets s on s.id = a.set_id
    where a.student_no = v_no and s.series_step is not null and not coalesce(a.only_wrong, false)), '[]'::jsonb));
end $$;
revoke all on function public.get_series_redo(text, text, text) from public;
grant execute on function public.get_series_redo(text, text, text) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_attempt(p_set_id uuid, p_student_no text, p_student_name text, p_pin text, p_answers jsonb, p_times jsonb DEFAULT NULL::jsonb, p_only_wrong boolean DEFAULT false, p_hints jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_check jsonb;
  v_attempt uuid;
  v_no   text := left(trim(coalesce(p_student_no, '')), 20);
  v_name text := left(trim(coalesce(p_student_name, '')), 30);
  v_score int := 0;
  v_total int := 0;
  v_results jsonb := '[]'::jsonb;
  v_given text;
  v_ok boolean;
  v_sec int;
  v_hint int;
  v_prev uuid;
  v_prev_given text;
  v_last timestamptz;
  v_from date;
  v_class boolean;
  v_live_at timestamptz;
  v_redo boolean;
  r record;
begin
  v_check := public.check_student(v_no, v_name, p_pin, false);
  if v_check ? 'error' then return v_check; end if;
  if v_check ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정하세요.'); end if;
  select (live_on or live_ended_at > now() - interval '3 hours'), live_at into v_class, v_live_at
    from problem_sets where id = p_set_id and is_open;
  if not found then
    return jsonb_build_object('error', '지금은 풀 수 없는 문제지입니다.');
  end if;
  v_class := coalesce(v_class, false) and not coalesce(p_only_wrong, false);

  perform pg_advisory_xact_lock(hashtext(v_no || '/' || p_set_id::text));
  -- 085: 단원 문제집 전체 다시 풀기는 3번 제한 없음, 기다리는 날은 인정 기록부터
  select series_step is not null and not coalesce(p_only_wrong, false) into v_redo from problem_sets where id = p_set_id;
  if not v_redo and (select count(*) from attempts where set_id = p_set_id and student_no = v_no) >= 3 then
    return jsonb_build_object('error', '이 문제지는 3번까지만 풀 수 있어요. (처음 1번 + 다시 풀기 2번)');
  end if;
  select max(created_at) into v_last from attempts where set_id = p_set_id and student_no = v_no;
  if v_redo then v_last := public.series_record_at(p_set_id, v_no); end if;
  if v_last is not null and not v_class then
    v_from := (v_last at time zone 'Asia/Seoul')::date + public.retry_days();
    if (now() at time zone 'Asia/Seoul')::date < v_from then
      return jsonb_build_object('error', '다시 풀기는 ' || extract(month from v_from)::int || '월 ' || extract(day from v_from)::int
        || '일부터 할 수 있어요. (' || case when v_redo then '인정된 기록' else '마지막으로 푼 날' end || '부터 ' || public.retry_days() || '일 뒤)');
    end if;
  end if;

  if p_only_wrong then
    select id into v_prev from attempts where set_id = p_set_id and student_no = v_no order by created_at desc limit 1;
    if v_prev is null then return jsonb_build_object('error', '먼저 문제지를 한 번 풀어야 해요.'); end if;
  end if;

  select student_name into v_name from students where student_no = v_no;

  insert into attempts (set_id, student_no, student_name, only_wrong, in_class)
  values (p_set_id, v_no, v_name, coalesce(p_only_wrong, false), v_class) returning id into v_attempt;

  for r in
    select p.* from set_items i join problems p on p.id = i.problem_id
    where i.set_id = p_set_id order by i.position
  loop
    if v_prev is not null then
      select given into v_prev_given from responses where attempt_id = v_prev and problem_id = r.id and is_correct;
      if found then
        insert into responses (attempt_id, problem_id, given, is_correct, seconds, carried)
        values (v_attempt, r.id, v_prev_given, true, null, true);
        v_total := v_total + 1; v_score := v_score + 1;
        continue;
      end if;
    end if;
    v_given := left(coalesce(p_answers ->> r.id::text, ''), 100);
    v_ok := public.answers_match(v_given, r.answer);
    v_sec := null;
    if p_times is not null and (p_times ->> r.id::text) ~ '^[0-9]{1,6}$' then
      v_sec := least((p_times ->> r.id::text)::int, 3600);
    end if;
    v_hint := null;
    if p_hints is not null and (p_hints ->> r.id::text) ~ '^[0-9]{1,2}$' then
      v_hint := least((p_hints ->> r.id::text)::int, 3);
    end if;
    insert into responses (attempt_id, problem_id, given, is_correct, seconds, hint_n)
    values (v_attempt, r.id, v_given, v_ok, v_sec, nullif(v_hint, 0));
    v_total := v_total + 1;
    if v_ok then v_score := v_score + 1; end if;
    v_results := v_results || jsonb_build_object(
      'problem_id', r.id, 'label', r.label, 'category', r.category, 'kind', r.kind, 'body', r.body,
      'choices', r.choices, 'image_url', r.image_url, 'given', v_given, 'answer', r.answer,
      'explanation', r.explanation, 'is_correct', v_ok, 'seconds', v_sec, 'hint_n', coalesce(v_hint, 0));
  end loop;

  update attempts set score = v_score, total = v_total where id = v_attempt;
  update work set attempt_id = v_attempt where student_no = v_no and set_id = p_set_id and attempt_id is null;
  if v_live_at is not null then
    update live_seen set submitted_at = now() where set_id = p_set_id and live_at = v_live_at and student_no = v_no;
  end if;
  return jsonb_build_object('score', v_score, 'total', v_total, 'results', v_results, 'only_wrong', coalesce(p_only_wrong, false));
end $function$;
grant execute on function public.submit_attempt(uuid, text, text, text, jsonb, jsonb, boolean, jsonb) to anon, authenticated;

commit;
