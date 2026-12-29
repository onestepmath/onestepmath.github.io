-- 098: 이음 교사의 '내 시간표' (월~금 × 1~7교시). 097 다음. 여러 번 실행해도 안전.
-- 본인 것만 보고 고침(부장 · 관리자도 남의 것은 못 봄). 표는 직접 접근 없음 → 함수로만.

create table if not exists public.eum_my_tt (
  email text not null,
  dow smallint not null check (dow between 1 and 5),
  period smallint not null check (period between 1 and 7),
  subject text not null check (char_length(subject) between 1 and 20),
  room text not null default '' check (char_length(room) <= 20),
  primary key (email, dow, period)
);
alter table public.eum_my_tt enable row level security;
revoke all on public.eum_my_tt from anon, authenticated;

create or replace function public.eum_my_tt_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'period', period, 'subject', subject, 'room', room) order by dow, period)
    from eum_my_tt where email = lower(auth.jwt() ->> 'email')), '[]'::jsonb);
end $$;

-- 한 칸 넣기 · 바꾸기 (과목이 비면 그 칸을 비움)
create or replace function public.eum_my_tt_save(p_dow int, p_period int, p_subject text, p_room text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text := lower(auth.jwt() ->> 'email');
  v_subject text := public.eum_clean_line(coalesce(p_subject, ''));
  v_room text := public.eum_clean_line(coalesce(p_room, ''));
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if p_dow is null or p_period is null or p_dow not between 1 and 5 or p_period not between 1 and 7 then raise exception '요일 · 교시가 맞지 않아요.'; end if;
  if v_subject = '' then delete from eum_my_tt where email = v_email and dow = p_dow and period = p_period; return; end if;
  if char_length(v_subject) > 20 or char_length(v_room) > 20 then raise exception '20자 안으로 적어 주세요.'; end if;
  insert into eum_my_tt (email, dow, period, subject, room) values (v_email, p_dow, p_period, v_subject, v_room)
  on conflict (email, dow, period) do update set subject = excluded.subject, room = excluded.room;
end $$;

revoke all on function public.eum_my_tt_list(), public.eum_my_tt_save(int, int, text, text) from public, anon;
grant execute on function public.eum_my_tt_list(), public.eum_my_tt_save(int, int, text, text) to authenticated;
