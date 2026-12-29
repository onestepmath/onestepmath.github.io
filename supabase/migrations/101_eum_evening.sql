-- 101: 이음 교사의 '방과후 일정' (저녁 1~3타임에 방과후 · 초근 · 출장 · 기타). 100 다음. 여러 번 실행해도 안전.
-- 본인 것만 보고 고침(부장 · 관리자도 남의 것은 못 봄). 표는 직접 접근 없음 → 함수로만.

create table if not exists public.eum_evening (
  email text not null,
  day date not null,
  slot smallint not null check (slot between 1 and 3),
  kind text not null check (kind in ('방과후', '초근', '출장', '기타')),
  memo text not null default '' check (char_length(memo) <= 30),
  primary key (email, day, slot)
);
alter table public.eum_evening enable row level security;
revoke all on public.eum_evening from anon, authenticated;

create or replace function public.eum_evening_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 볼 수 있어요.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'slot', slot, 'kind', kind, 'memo', memo) order by day, slot)
    from eum_evening where email = lower(auth.jwt() ->> 'email')), '[]'::jsonb);
end $$;

-- 고른 날짜 × 타임에 넣기 · 바꾸기 (종류가 비면 그 칸을 비움). 한 칸에 하나
create or replace function public.eum_evening_save(p_days date[], p_slots int[], p_kind text, p_memo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_email text := lower(auth.jwt() ->> 'email');
  v_kind text := coalesce(p_kind, '');
  v_memo text := public.eum_clean_line(coalesce(p_memo, ''));
begin
  if not public.eum_is_staff() then raise exception '이음 교사만 할 수 있어요.'; end if;
  if coalesce(cardinality(p_days), 0) not between 1 and 62 then raise exception '날짜는 한 번에 62일까지 고를 수 있어요.'; end if;
  if coalesce(cardinality(p_slots), 0) not between 1 and 3
    or exists (select 1 from unnest(p_slots) s where s is null or s not between 1 and 3) then raise exception '타임을 골라 주세요.'; end if;
  if exists (select 1 from unnest(p_days) d where d is null or d < date '2000-01-01' or d > date '2100-12-31') then raise exception '날짜가 맞지 않아요.'; end if;
  if v_kind = '' then
    delete from eum_evening where email = v_email and day = any(p_days) and slot = any(p_slots);
    return;
  end if;
  if v_kind not in ('방과후', '초근', '출장', '기타') then raise exception '종류를 골라 주세요.'; end if;
  if char_length(v_memo) > 30 then raise exception '메모는 30자까지 적을 수 있어요.'; end if;
  insert into eum_evening (email, day, slot, kind, memo)
    select distinct v_email, d, s, v_kind, v_memo from unnest(p_days) d cross join unnest(p_slots) s
  on conflict (email, day, slot) do update set kind = excluded.kind, memo = excluded.memo;
end $$;

revoke all on function public.eum_evening_list(), public.eum_evening_save(date[], int[], text, text) from public, anon;
grant execute on function public.eum_evening_list(), public.eum_evening_save(date[], int[], text, text) to authenticated;
