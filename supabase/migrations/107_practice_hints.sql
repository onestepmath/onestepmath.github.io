-- 107 유형별 연습에도 힌트 보내기 (도형 복습): get_practice_problem 결과에 hints 추가
create or replace function public.get_practice_problem(p_student_no text, p_student_name text, p_pin text, p_problem_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_check jsonb; v_no text := left(trim(coalesce(p_student_no, '')), 20); p problems;
begin
  v_check := public.check_student(v_no, p_student_name, p_pin, false);
  if v_check ? 'error' then return v_check; end if;
  if v_check ->> 'status' <> 'ok' then return jsonb_build_object('error', '처음 화면에서 비밀번호를 먼저 정하세요.'); end if;
  select * into p from problems where id = p_problem_id and practice and twin_of is null;
  if not found then return jsonb_build_object('error', '지금은 풀 수 없는 연습 문제예요.'); end if;
  return jsonb_build_object('id', p.id, 'kind', p.kind, 'body', p.body, 'choices', p.choices, 'image_url', p.image_url,
                            'label', p.label, 'category', p.category, 'difficulty', p.difficulty, 'subject', coalesce(p.subject, '확률과 통계'),
                            'hints', coalesce(to_jsonb(p.hints), '[]'::jsonb));
end $function$;
