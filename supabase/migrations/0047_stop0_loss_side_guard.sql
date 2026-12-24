-- 최초 손절은 손실 쪽 값만 자동으로 받는다 (REQ-0117).
--
-- 손절을 걸고 동기화 전에 진입가 위(롱)로 옮기면, 동기화가 처음 본 값이 이미 옮긴 값이다. OKX 는 알고 주문의
-- 수정 전 값을 남기지 않는다. 0041 은 평균 진입가로 방향을 봐서 추가 진입 뒤엔 이익 쪽 손절도 손실 쪽으로
-- 보였고, 마지막 분기(okx_stop_price)는 방향을 아예 보지 않았다 — 위험폭 ≤ 0 이라 E·R 이 조용히 비었다.
--
-- 바꾼 것: 기준을 첫 진입 체결가(trade_fills 의 가장 이른 open, 없으면 entry_price)로 하고, 자동으로 채우는
-- 세 분기 모두 손실 쪽일 때만 받는다. 못 받으면 stop_px_0 을 비워 둔다 — 화면이 「최초 손절 입력 필요」를
-- 띄우고, 사람이 넣은 값은 stop_px_0 을 직접 채우므로 이 판정을 거치지 않는다.
-- 이미 들어 있는 stop_px_0 은 건드리지 않는다.

create or replace function public.trades_pin_stop_px_0()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ref_px numeric;
  first_is_loss boolean;
begin
  if tg_op = 'UPDATE' then
    new.stop_px_0 := coalesce(new.stop_px_0, old.stop_px_0);
    new.stop_px_0_source := coalesce(new.stop_px_0_source, old.stop_px_0_source);
    -- 처음 값은 처음 정해진 것을 지킨다 — 나중 동기화가 늦게 본 값으로 덮지 못하게.
    new.okx_stop_first := coalesce(old.okx_stop_first, new.okx_stop_first);
    new.okx_tp_first := coalesce(old.okx_tp_first, new.okx_tp_first);
  end if;

  -- 방향 판정 기준 — 첫 진입 체결가. 추가 진입으로 평균이 움직여도 최초 위험은 첫 진입 기준이다.
  select f.price into ref_px
    from public.trade_fills f
   where f.trade_id = new.id and f.role = 'open' and f.price > 0
   order by f.filled_at
   limit 1;
  ref_px := coalesce(ref_px, new.entry_price);

  first_is_loss := new.okx_stop_first is not null and ref_px is not null and (
    (new.side = 'long' and new.okx_stop_first < ref_px) or
    (new.side = 'short' and new.okx_stop_first > ref_px)
  );

  if new.stop_px_0 is null and ref_px is not null then
    if new.stop_price is not null and (
         (new.side = 'long' and new.stop_price < ref_px) or
         (new.side = 'short' and new.stop_price > ref_px)) then
      new.stop_px_0 := new.stop_price;
      new.stop_px_0_source := 'plan';
    elsif first_is_loss then
      new.stop_px_0 := new.okx_stop_first;
      new.stop_px_0_source := 'okx_first';
    elsif new.okx_stop_price is not null and (
         (new.side = 'long' and new.okx_stop_price < ref_px) or
         (new.side = 'short' and new.okx_stop_price > ref_px)) then
      new.stop_px_0 := new.okx_stop_price;
      new.stop_px_0_source := case when new.exit_at is null then 'okx_first' else 'okx_last' end;
    end if;
  elsif tg_op = 'UPDATE' and old.okx_stop_first is null and first_is_loss
        and new.stop_px_0_source in ('okx_first', 'okx_last') then
    -- 처음 값이 이번에 처음 들어왔다 — 거래소 손절로 잡아 둔 최초 손절을 그 값으로 올린다(계획 손절은 그대로).
    new.stop_px_0 := new.okx_stop_first;
    new.stop_px_0_source := 'okx_first';
  end if;
  return new;
end;
$$;
