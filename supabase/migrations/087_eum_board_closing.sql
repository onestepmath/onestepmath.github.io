-- 이음: 칠판에서 지난 종례 보기. 086 다음. 여러 번 실행해도 안전.
-- 그 날짜가 게시 기간에 든 종례(공통 + 우리 반). 지운 것은 없고, 오늘부터 1년 전까지만. 접근은 eum_board 와 같음(로그인 없음).

create or replace function public.eum_board_closing(p_ban int, p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := public.eum_today(); v_list jsonb;
begin
  if p_ban is null or p_ban < 1 or p_ban > public.eum_classes() then
    return jsonb_build_object('ok', false, 'badBan', true, 'message', '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', body, 'c', case when ban = 0 then 0 else 1 end)
                              || case when image <> '' then jsonb_build_object('img', image) else '{}'::jsonb end
                            order by (ban <> 0), created_at, id), '[]')
    into v_list
    from eum_notices
    where kind = '종례' and ban in (0, p_ban) and p_date between start_date and end_date
      and p_date between v_today - 365 and v_today;
  return jsonb_build_object('ok', true, 'date', to_char(p_date, 'YYYY-MM-DD'), 'closing', v_list);
end;
$$;

revoke all on function public.eum_board_closing(int, date) from public, anon, authenticated;
grant execute on function public.eum_board_closing(int, date) to anon, authenticated;
