-- 103: 이음 전자칠판 '켜짐 · 전체화면' 확인. 102 다음. 여러 번 실행해도 안전.
-- 칠판(로그인 없음)은 eum_board_check 로 1분마다 알리고, 내용이 바뀌었을 때만 자료를 받음.
-- 기존 eum_board 는 그대로 (옛 화면 · 미리보기 · 되돌아가기에 씀).
-- 서명(sig) = eum_board 가 이미 내는 ver (결과 전체의 md5). 결과에 지금 시각은 없고 목록 순서는 고정,
-- 'today'(한국 날짜)는 들어 있어 날짜가 바뀌면 새로 받음.
-- 주의: 칠판은 로그인이 없어 주소를 아는 사람은 '켜짐' 알림을 흉내 낼 수 있음 (자료는 바뀌지 않음).

create table if not exists public.eum_board_status (
  ban     int primary key check (ban between 1 and 20),
  seen_at timestamptz not null default now(),
  full_at timestamptz
);
alter table public.eum_board_status enable row level security;
revoke all on public.eum_board_status from public, anon, authenticated;

create or replace function public.eum_board_check(p_ban int, p_sig text default null, p_full boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_data jsonb;
begin
  if p_ban between 1 and public.eum_classes() then
    insert into eum_board_status as s (ban, seen_at, full_at)
    values (p_ban, now(), case when p_full then now() end)
    on conflict (ban) do update set seen_at = excluded.seen_at, full_at = coalesce(excluded.full_at, s.full_at);
  end if;
  v_data := public.eum_board(p_ban, p_sig);
  if coalesce((v_data ->> 'same')::boolean, false) then
    return jsonb_build_object('same', true);
  end if;
  return jsonb_build_object('sig', v_data ->> 'ver', 'data', v_data);
end;
$$;

create or replace function public.eum_board_states()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 선생님만 볼 수 있어요.'; end if;
  return jsonb_build_object('now', now(), 'bans', (
    select jsonb_agg(jsonb_build_object('ban', n, 'seen_at', s.seen_at, 'full_at', s.full_at) order by n)
    from generate_series(1, public.eum_classes()) n left join eum_board_status s on s.ban = n));
end;
$$;

revoke all on function public.eum_board_check(int, text, boolean), public.eum_board_states() from public, anon, authenticated;
grant execute on function public.eum_board_check(int, text, boolean) to anon, authenticated;
grant execute on function public.eum_board_states() to authenticated;
