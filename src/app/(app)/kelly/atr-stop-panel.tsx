"use client";

import { useEffect, useState } from "react";

import {
  ATR_STOP_BAR_LABEL,
  ATR_STOP_BARS,
  ATR_STOP_DEFAULT_BAR,
  ATR_STOP_LEVELS,
  atrStopRows,
  atrStopVerdict,
  type AtrStopBar,
  type AtrStopResponse,
} from "@/lib/atr-stop";
import { SIDE_LABEL, type Side } from "@/lib/domain";
import { DASH, num, pct, price } from "@/lib/format";
import { ATR_BAND_PERIOD } from "@/lib/indicators";

/** 화면이 떠 있는 동안 시세를 다시 읽는 간격 — 15분봉 ATR 은 봉이 닫힐 때만 바뀌고, 현재가만 따라가면 된다. */
const REFRESH_MS = 60_000;

const CHIP = "rounded-lg border px-2.5 py-1 text-xs whitespace-nowrap";
const CHIP_ON = "border-accent bg-accent/10 text-text";
const CHIP_OFF = "border-border text-dim hover:text-text";

export interface AtrStopHolding {
  symbol: string;
  side: Side;
  /** 평균 진입가 */
  entry: number;
  /** 지금 걸린 손절 — 없으면 null */
  stop: number | null;
}

type Loaded = { symbol: string; data: AtrStopResponse } | { symbol: string; error: string };

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/**
 * ATR 손절 기준 — 현재 포지션 화면 맨 위(REQ-0119).
 *
 * 보유 종목이 있으면 그 종목, 없으면 최근 거래 종목(또는 직접 입력)의 현재가·ATR 을 읽어 배수별
 * 롱·숏 손절가를 보인다. 기준(15분봉 · 1.5/2/3배)은 과거 거래에서 정했다 — `@/lib/atr-stop`.
 * 계산만 한다. 주문도 저장도 하지 않는다.
 */
export function AtrStopPanel({
  holdings,
  symbols,
  feeRate,
}: {
  holdings: AtrStopHolding[];
  /** 최근 거래 종목(최신순, 보유 종목 제외) */
  symbols: string[];
  feeRate: number | null;
}) {
  const [symbol, setSymbol] = useState(holdings[0]?.symbol ?? symbols[0] ?? "BTC");
  const [bar, setBar] = useState<AtrStopBar>(ATR_STOP_DEFAULT_BAR);
  const [fromPrice, setFromPrice] = useState(false);
  const [typed, setTyped] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch(`/api/atr-stop?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as AtrStopResponse | { error: string };
          if (!alive) return;
          setLoaded("error" in json ? { symbol, error: json.error } : { symbol, data: json });
        })
        .catch(() => {
          if (alive) setLoaded({ symbol, error: "시세를 가져오지 못했습니다." });
        });
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [symbol]);

  // 종목을 바꾼 직후에는 앞 종목의 값이 남아 있다 — 다른 종목의 손절가를 보이지 않는다.
  const current = loaded?.symbol === symbol ? loaded : null;
  const data = current && "data" in current ? current.data : null;
  const error = current && "error" in current ? current.error : null;

  const holding = holdings.find((h) => h.symbol === symbol) ?? null;
  const atr = data?.atr[bar] ?? null;
  const basis = data === null ? null : holding && !fromPrice ? holding.entry : data.price;
  const rows = basis !== null && atr !== null ? atrStopRows(basis, atr, feeRate) : [];
  const verdict =
    holding && holding.stop !== null && atr !== null ? atrStopVerdict(holding.side, holding.entry, holding.stop, atr) : null;
  const barLabel = ATR_STOP_BAR_LABEL[bar];
  const held = new Set(holdings.map((h) => h.symbol));
  const chips = [...holdings.map((h) => h.symbol), ...symbols.filter((s) => !held.has(s))];
  if (!chips.includes(symbol)) chips.push(symbol);

  const sideClass = (side: Side) =>
    holding === null ? "text-text" : holding.side === side ? "font-semibold text-text" : "text-dim/60";

  return (
    <section className="rounded-xl border border-border bg-surface p-3 sm:p-4" aria-label="ATR 손절 기준">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">
          ATR 손절 기준{" "}
          <span className="font-normal text-dim">
            — {barLabel}봉 ATR({ATR_BAND_PERIOD}) × {ATR_STOP_LEVELS.map((l) => l.k).join(" · ")}
          </span>
        </h2>
        <div className="flex items-center gap-1" role="group" aria-label="ATR 봉 단위">
          {ATR_STOP_BARS.map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={bar === b}
              onClick={() => setBar(b)}
              title={b === ATR_STOP_DEFAULT_BAR ? "기본 — 보유시간 중앙 91분에 여섯 봉" : undefined}
              className={`${CHIP} ${bar === b ? CHIP_ON : CHIP_OFF}`}
            >
              {ATR_STOP_BAR_LABEL[b]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="종목">
        {chips.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={symbol === s}
            onClick={() => setSymbol(s)}
            className={`${CHIP} ${symbol === s ? CHIP_ON : CHIP_OFF}`}
          >
            {s}
            {held.has(s) ? <span className="ml-1 text-[10px] text-alpha">보유</span> : null}
          </button>
        ))}
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const next = typed.trim().toUpperCase();
            if (/^[A-Z0-9]{1,15}$/.test(next)) {
              setSymbol(next);
              setTyped("");
            }
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="다른 종목"
            aria-label="다른 종목"
            className="w-24 rounded-lg border border-border bg-bg px-2 py-1 text-xs uppercase outline-none focus:border-accent"
          />
          <button type="submit" className={`${CHIP} ${CHIP_OFF}`}>
            보기
          </button>
        </form>
      </div>

      {error ? (
        <p className="mt-3 text-sm text-loss">
          {symbol} — {error}
        </p>
      ) : data === null ? (
        <p className="mt-3 text-sm text-dim">{symbol} 시세를 읽는 중…</p>
      ) : atr === null || basis === null ? (
        <p className="mt-3 text-sm text-beta">
          {symbol} — {barLabel}봉이 모자라 ATR 을 낼 수 없습니다.
        </p>
      ) : (
        <>
          <div className="tnum mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span>
              <span className="text-dim">현재가 </span>
              <span className="font-semibold">{price(data.price)}</span>
            </span>
            <span>
              <span className="text-dim">ATR </span>
              <span className="font-semibold">{price(atr)}</span>
              <span className="text-dim"> ({pct(atr / data.price, 2)})</span>
            </span>
            {holding ? (
              <span className="flex items-center gap-1" role="group" aria-label="기준가">
                <span className="text-dim">기준가</span>
                <button
                  type="button"
                  aria-pressed={!fromPrice}
                  onClick={() => setFromPrice(false)}
                  className={`${CHIP} ${!fromPrice ? CHIP_ON : CHIP_OFF}`}
                >
                  진입가 {price(holding.entry)}
                </button>
                <button
                  type="button"
                  aria-pressed={fromPrice}
                  onClick={() => setFromPrice(true)}
                  className={`${CHIP} ${fromPrice ? CHIP_ON : CHIP_OFF}`}
                >
                  현재가
                </button>
              </span>
            ) : (
              <span className="text-xs text-dim">기준가 = 현재가</span>
            )}
          </div>

          <table className="tnum mt-3 w-full text-right text-sm">
            <thead className="text-xs text-dim">
              <tr>
                <th className="py-1 text-left font-normal">배수</th>
                <th className="py-1 font-normal">롱 손절</th>
                <th className="py-1 font-normal">숏 손절</th>
                <th className="py-1 font-normal">폭</th>
                <th className="py-1 font-normal">수수료÷R</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k} className="border-t border-border/60">
                  <td className="py-1.5 text-left">
                    <span className="font-semibold text-alpha">{r.k}×</span>{" "}
                    <span className="text-xs text-dim">{r.label}</span>
                  </td>
                  <td className={`py-1.5 ${sideClass("long")}`}>{price(r.long)}</td>
                  <td className={`py-1.5 ${sideClass("short")}`}>{price(r.short)}</td>
                  <td className="py-1.5 text-dim">{pct(r.distPct, 2)}</td>
                  <td className={`py-1.5 ${(r.feeShare ?? 0) > 0.15 ? "text-loss" : "text-dim"}`}>
                    {r.feeShare === null ? DASH : pct(r.feeShare, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {holding ? (
            <p className="tnum mt-2 text-sm">
              <span className="text-dim">
                {symbol} {SIDE_LABEL[holding.side]} · 지금 손절{" "}
              </span>
              {holding.stop === null ? (
                <span className="text-loss">없음</span>
              ) : verdict === null ? (
                price(holding.stop)
              ) : (
                <>
                  {price(holding.stop)} = 진입가에서{" "}
                  <span
                    className={`font-semibold ${
                      verdict.tone === "bad" ? "text-loss" : verdict.tone === "wide" ? "text-beta" : "text-profit"
                    }`}
                  >
                    {num(verdict.multiple, 2)}×ATR
                  </span>
                  <span className="text-dim"> — {verdict.text}</span>
                </>
              )}
            </p>
          ) : null}

          <p className="mt-2 text-xs leading-relaxed text-dim">
            {clock(data.at)} 기준 · 닫힌 봉만 · 1분마다 갱신.{" "}
            {bar === ATR_STOP_DEFAULT_BAR
              ? `과거 444건(15분봉): ${ATR_STOP_LEVELS.map(
                  (l) => `${l.k}× 손절률 ${pct(l.hitRate, 0)}·승 거래 생존 ${pct(l.winnerKept, 0)}`,
                ).join(" / ")}. 1× 는 65%가 닿았습니다. `
              : "배수 기준(1.5·2·3)은 15분봉에서 잰 값입니다 — 다른 봉 단위는 참고로만. "}
            배수를 넓혀도 기대값이 플러스가 되지는 않았습니다 — 평소 흔들림의 바닥을 읽는 참고선입니다.
          </p>
        </>
      )}
    </section>
  );
}
