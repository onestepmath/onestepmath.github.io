-- 105: 출석 대리 지정 · 취소 · 목록은 부장 · 관리자만 (2026-12-30 사용자). 102 의 담임 자기 반 허용을 없앰
create or replace function public.eum_att_proxy_list(p_ban int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(p_ban between 1 and public.eum_classes() and public.eum_is_head(), false) then raise exception '대리 지정은 부장 선생님만 할 수 있어요.'; end if;
  return jsonb_build_object(
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'name', name, 'ban', ban) order by ban, name)
      from eum_staff where active and role = '담임' and ban <= public.eum_classes() and ban <> p_ban), '[]'::jsonb),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', s.name, 'from', to_char(x.from_day, 'YYYY-MM-DD'), 'to', to_char(x.to_day, 'YYYY-MM-DD')) order by x.from_day, s.name)
      from eum_att_proxy x join eum_staff s on s.email = x.email
      where x.ban = p_ban and x.to_day >= public.eum_att_today()), '[]'::jsonb));
end $$;

create or replace function public.eum_att_proxy_add(p_ban int, p_email text, p_from date, p_to date)
returns void language plpgsql security definer set search_path = public as $$
declare v_to text := lower(coalesce(p_email, ''));
begin
  if not coalesce(p_ban between 1 and public.eum_classes() and public.eum_is_head(), false) then raise exception '대리 지정은 부장 선생님만 할 수 있어요.'; end if;
  if not exists (select 1 from eum_staff where email = v_to and active and role = '담임' and ban <> p_ban) then raise exception '다른 반 담임 선생님을 골라 주세요.'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception '시작일과 끝나는 날을 확인해 주세요.'; end if;
  if p_to < public.eum_att_today() then raise exception '끝나는 날이 이미 지났어요.'; end if;
  if p_to - p_from > 60 then raise exception '한 번에 61일까지 맡길 수 있어요.'; end if;
  delete from eum_att_proxy where ban = p_ban and email = v_to and from_day = p_from and to_day = p_to;   -- 같은 지정 두 번 방지
  insert into eum_att_proxy (ban, email, from_day, to_day, by_email)
    values (p_ban, v_to, p_from, p_to, lower(auth.jwt() ->> 'email'));
end $$;

create or replace function public.eum_att_proxy_remove(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_ban int;
begin
  select ban into v_ban from eum_att_proxy where id = p_id;
  if not coalesce(public.eum_is_head() and v_ban is not null, false) then raise exception '이 대리 지정은 취소할 수 없어요.'; end if;
  delete from eum_att_proxy where id = p_id;
end $$;
