-- 이음: '할 일'의 '끝낸 일' 목록(최근 7일). 094 다음. 여러 번 실행해도 안전.
-- 실수로 체크한 것을 다시 살리는 곳. 읽기만 하며, 되살리기는 094 의 eum_todo_check(번호, false).
-- 규칙은 094 와 같음: 내가 올린 것은 내 것, 받은 것은 지금도 받는 사람일 때 내가 체크한 것만.
create or replace function public.eum_todo_done_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text := public.eum_role();
  v_from date := (now() at time zone 'Asia/Seoul')::date - 6;
  v_list jsonb;
begin
  if v_role is null or v_uid is null then raise exception '이음 교사만 볼 수 있어요.'; end if;

  select coalesce(jsonb_agg(x.item order by x.at desc, x.seq desc), '[]') into v_list from (
    select t.seq, m.at, jsonb_build_object(
        'no', t.seq, 'id', t.id, 'text', t.body, 'due', t.due, 'to', t.audience, 'track', t.track,
        'mine', t.owner = v_uid, 'by', s.name, 'done', true,
        'doneAt', (m.at at time zone 'Asia/Seoul')::date, 'n', null, 'm', null) as item
    from eum_todos t
    join auth.users u on u.id = t.owner
    join eum_staff s on s.email = lower(u.email) and s.active
    join lateral (
      select t.done_at as at where t.owner = v_uid
      union all
      select k.done_at from eum_todo_checks k
      where t.owner <> v_uid and k.no = t.seq and k.uid = v_uid and public.eum_todo_to(t.audience, v_role)
    ) m on (m.at at time zone 'Asia/Seoul')::date >= v_from
  ) x;
  return v_list;
end;
$$;

revoke all on function public.eum_todo_done_list() from public, anon, authenticated;
grant execute on function public.eum_todo_done_list() to authenticated;
