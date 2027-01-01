"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { PathMarkedChart } from "@/app/(app)/notes/trade-path-view";
import { deleteTrade, updateTradeTargets } from "@/app/(app)/trades/actions";
import { ExitPlanLines } from "@/components/exit-plan";
import { formatDuration } from "@/components/measure-tool";
import { TradesOverviewChart } from "@/components/trades-overview-chart";
import {
  isCounterTrend,
  OPENNESS_LABEL,
  RESULT_LABEL,
  SIDE_LABEL,
  TREND_LABEL,
  type TradeFill,
  type TradeResult,
} from "@/lib/domain";
import { summarizeExits } from "@/lib/exit-plan";
import { DASH, dateTime, price as fmtPrice, num, pct, pnlClass, signed, signedPct } from "@/lib/format";
import { describeImpulse, impulseTone, type Impulse } from "@/lib/impulse";
import type { TradeDerived } from "@/lib/metrics";
import { R_UNMEASURED_LABEL, RISK_BASIS_LABEL, type TradeR } from "@/lib/r-multiple";

type ResultFilter = TradeResult | "all";
/** 정렬 — 시간순이 기본, R 배수·위험 배수는 큰 것부터(REQ-0089) */
type SortKey = "time" | "r" | "risk";
/** 위험 배수 거르기 — 기준 R 의 몇 배를 걸었나. 미측정은 R 을 잴 수 없는 청산 거래 */
type RiskFilter = "all" | "over2" | "over10" | "unmeasured";

/** 위험 배수가 이보다 크면 노랗게 — 1R 수량보다 두 배 넘게 걸었다 */
const RISK_WARN = 2;

/** 짧게 줄인 머리글의 풀이 */
const COLUMN_TITLE: Record<string, string> = {
  R: "R 배수 — 순손익 ÷ 위험. 위험은 보유 중 가장 컸던 남은 위험(손절 스냅샷이 있는 거래), 스냅샷이 없으면 최초 손절폭 × 전체 진입 수량. * 는 추정 손절로 잰 값",
  "투입 · Lv": "투입(명목가) · 레버리지",
  진입: "진입 가격 · 시각 · 직전 청산 뒤 간격 · 뇌동매매지수",
  청산: "청산 가격 · 시각",
  "자금 · MDD": "청산 뒤 자금 · 고점 대비 낙폭",
  "위험×": "위험 배수 — 위험(예상 왕복 수수료 포함) ÷ 진입 때 기준 R",
};

/** 닫힌 거래의 체결은 목록이 읽지 않는다(북 전량 부담) — 실적은 청산가 한 점으로 되짚는다. */
const NO_FILLS: TradeFill[] = [];

/**
 * 복기가 비어 있는 청산 거래.
 *
 * API로 받아 온 거래는 숫자만 채워져 들어온다 — 손으로 쓸 칸(근거·복기·감정)이
 * 비어 있는 건을 눈에 띄게 해 두지 않으면 그대로 묻힌다.
 */
function needsReview({ trade, result }: TradeDerived): boolean {
  return result !== "open" && (trade.review ?? "").trim() === "";
}

export function TradeTable({
  rows,
  fills,
  rs,
  currency,
  now,
}: {
  rows: TradeDerived[];
  /** 들고 있는 거래의 체결 — 거래 id 로 묶여 온다. 부분청산 단계가 여기서 나온다 */
  fills: Record<string, TradeFill[]>;
  /** 거래별 R(REQ-0089) — 서버가 진입 체결로 계산해 넘긴다 */
  rs: Record<string, TradeR>;
  currency: string;
  /** 페이지를 그린 시각 — 아직 들고 있는 거래의 차트를 여기까지 그린다 */
  now: number;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ResultFilter>("all");
  const [symbol, setSymbol] = useState("all");
  const [newestFirst, setNewestFirst] = useState(true);
  const [onlyPending, setOnlyPending] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("time");
  const [risk, setRisk] = useState<RiskFilter>("all");
  /** 한 번에 하나만 펼친다 — 여러 개를 열면 OKX 요청이 동시에 쏟아진다. */
  const [openChart, setOpenChart] = useState<string | null>(null);
  /** "복기"로 연 거래 — 그 차트는 진입 봉부터 한 봉씩 다시 보는 모드로 시작한다. */
  const [replayFor, setReplayFor] = useState<string | null>(null);
  /** 목록에서 TP 만 바로 고친다 — 보유 중 계획 입력이 수정 화면 왕복 없이 끝나게. */
  const [tpEdit, setTpEdit] = useState<{ id: string; values: string[] } | null>(null);
  const [tpError, setTpError] = useState<string | null>(null);

  const saveTargets = (id: string) => {
    const edit = tpEdit;
    if (edit === null || edit.id !== id) return;
    startTransition(async () => {
      const result = await updateTradeTargets(id, {
        tp1: edit.values[0] ?? "",
        tp2: edit.values[1] ?? "",
        tp3: edit.values[2] ?? "",
      });
      if (result.error) {
        setTpError(result.error);
      } else {
        setTpEdit(null);
        setTpError(null);
      }
    });
  };
  /** 전체 차트 — 첫 거래부터 전 거래의 진입·청산을 한 장에. 표 위에 편다. */
  const [overview, setOverview] = useState(false);
  /**
   * 전체 차트에서 화살표로 고른 거래 — 행이 그려진 뒤 그 행으로 스크롤한다.
   *
   * 고르는 순간 필터를 풀 수 있어 행이 아직 없을 수 있다. 렌더가 끝난 뒤(effect) 찾아야
   * 스크롤할 대상이 있다.
   */
  const [scrollTo, setScrollTo] = useState<{ id: string; n: number } | null>(null);

  useEffect(() => {
    // `n` 은 같은 거래를 다시 눌러도 다시 스크롤하게 하는 일련번호다.
    if (scrollTo === null) return;
    document.getElementById(`trade-${scrollTo.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [scrollTo]);

  /**
   * 가로 스크롤 영역의 보이는 폭.
   *
   * 차트는 표 안(선택한 행 바로 아래)에 그리는데, 칸의 폭은 표 전체 폭을 따라가
   * 그대로 두면 차트를 보려고 옆으로 밀어야 한다. 보이는 만큼으로 폭을 묶는다.
   */
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);

  useEffect(() => {
    const host = scrollRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => setViewWidth(host.clientWidth));
    observer.observe(host);
    setViewWidth(host.clientWidth);
    return () => observer.disconnect();
  }, []);

  const symbols = useMemo(
    () => [...new Set(rows.map((r) => r.trade.symbol))].sort(),
    [rows],
  );

  const pendingCount = useMemo(() => rows.filter(needsReview).length, [rows]);

  const visible = useMemo(() => {
    const riskOk = (r: TradeDerived) => {
      if (risk === "all") return true;
      const tr = rs[r.trade.id];
      if (risk === "unmeasured") return tr !== undefined && tr.closed && !tr.measurable;
      const m = tr?.riskMultiple ?? null;
      return m !== null && m > (risk === "over2" ? 2 : 10);
    };
    const filtered = rows.filter(
      (r) =>
        (result === "all" || r.result === result) &&
        (symbol === "all" || r.trade.symbol === symbol) &&
        (!onlyPending || needsReview(r)) &&
        riskOk(r),
    );
    if (sortKey !== "time") {
      // 값이 없는 행은 맨 아래 — 큰 것부터 보는 정렬이라 null 이 위에 끼면 읽을 게 밀린다.
      const key = (r: TradeDerived) => {
        const tr = rs[r.trade.id];
        return (sortKey === "r" ? tr?.rMultiple : tr?.riskMultiple) ?? null;
      };
      return [...filtered].sort((a, b) => {
        const ka = key(a);
        const kb = key(b);
        if (ka === null) return kb === null ? 0 : 1;
        if (kb === null) return -1;
        return newestFirst ? kb - ka : ka - kb;
      });
    }
    return newestFirst ? [...filtered].reverse() : filtered;
  }, [rows, rs, result, symbol, newestFirst, onlyPending, sortKey, risk]);

  const SELECT =
    "rounded-lg border border-border bg-surface px-2 py-1 text-xs outline-none focus:border-accent";
  /**
   * 행 동작 버튼 — 셋을 한 테두리 안에 붙여 링크 글자보다 먼저 눈에 들어오게. 켜진 것은 채운다.
   * 라벨은 바꾸지 않는다("차트 닫기"로 늘리면 열이 넓어져 1536px 화면에서 표가 넘친다).
   */
  const ACTION = "px-1.5 py-1 text-xs whitespace-nowrap";
  const ACTION_OFF = `${ACTION} text-accent hover:bg-surface-2`;
  const ACTION_ON = `${ACTION} bg-accent text-white`;

  const columns = [
    "순번",
    // 차트·복기·수정 — 행마다 가장 자주 누르는 셋을 순번 옆에 둔다. 삭제는 끝 열에 따로.
    "",
    "방향",
    "종목",
    "진입",
    "손절 · 목표",
    "손익비",
    "청산",
    "승패",
    // 짝으로 읽는 값은 한 칸에 두 줄로 — 1263px 화면에서 R 열까지 가로 스크롤 없이 보이게(REQ-0091).
    "투입 · Lv",
    "실현손익",
    "손익률",
    // 머리글은 짧게 — 열 하나가 머리글 폭만큼 넓어진다. 풀이는 마우스 올림(COLUMN_TITLE)
    "R",
    "위험×",
    "자금 · MDD",
    "",
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="승패 필터"
          className={SELECT}
          value={result}
          onChange={(e) => setResult(e.target.value as ResultFilter)}
        >
          <option value="all">전체 승패</option>
          <option value="win">승</option>
          <option value="loss">패</option>
          <option value="be">본전</option>
          <option value="open">보유중</option>
        </select>
        <select
          aria-label="종목 필터"
          className={SELECT}
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
        >
          <option value="all">전체 종목</option>
          {symbols.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          aria-label="정렬"
          className={SELECT}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
        >
          <option value="time">시간순</option>
          <option value="r">R 배수순</option>
          <option value="risk">위험 배수순</option>
        </select>
        <button
          type="button"
          className={SELECT}
          onClick={() => setNewestFirst((v) => !v)}
        >
          {sortKey === "time"
            ? newestFirst
              ? "최신순 ↓"
              : "오래된순 ↑"
            : newestFirst
              ? "큰 것부터 ↓"
              : "작은 것부터 ↑"}
        </button>
        <select
          aria-label="위험 배수 필터"
          className={SELECT}
          value={risk}
          onChange={(e) => setRisk(e.target.value as RiskFilter)}
        >
          <option value="all">전체 위험 배수</option>
          <option value="over2">위험 2배 초과</option>
          <option value="over10">위험 10배 초과</option>
          <option value="unmeasured">R 미측정</option>
        </select>
        <button
          type="button"
          aria-pressed={onlyPending}
          className={`${SELECT} ${onlyPending ? "border-accent text-accent" : ""}`}
          onClick={() => setOnlyPending((v) => !v)}
        >
          복기 대기 {pendingCount}
        </button>
        <button
          type="button"
          aria-pressed={overview}
          className={`${SELECT} ${overview ? "border-accent text-accent" : ""}`}
          onClick={() => setOverview((v) => !v)}
        >
          {overview ? "전체 차트 닫기" : "전체 차트"}
        </button>
        <span className="ml-auto text-xs text-dim">{visible.length}건 표시</span>
      </div>

      {/* 전체 차트는 승패·복기 필터와 무관하게 북의 거래 전부를 올린다 — 종목만 안에서 가른다. */}
      {overview ? (
        <TradesOverviewChart
          trades={rows.map((r) => r.trade)}
          preferredSymbol={symbol === "all" ? null : symbol}
          now={now}
          onPick={(id) => {
            // 필터에 가려 있으면 보이지 않는 행이 펼쳐진다 — 승패·복기 필터는 풀고 종목은 맞춘다.
            const target = rows.find((r) => r.trade.id === id);
            if (!target) return;
            setResult("all");
            setOnlyPending(false);
            if (symbol !== "all" && symbol !== target.trade.symbol) setSymbol(target.trade.symbol);
            setReplayFor(null);
            setOpenChart(id);
            setScrollTo((prev) => ({ id, n: (prev?.n ?? 0) + 1 }));
          }}
        />
      ) : null}

      <div ref={scrollRef} className="scroll-x rounded-xl border border-border">
        {/* 최소폭은 사이드바를 뺀 1280px 급 화면에 스크롤 없이 들어가는 선 — 열을 더하면 다시 잰다. */}
        <table className="w-full min-w-[1200px] text-sm">
          <thead className="bg-surface-2 text-xs text-dim">
            <tr>
              {columns.map((h, i) => (
                <th
                  key={i}
                  className={`px-2 py-1.5 text-left font-medium whitespace-nowrap ${
                    i === 0 ? "pin-col" : ""
                  }`}
                  title={h === "실현손익" ? `실현손익 (${currency}) — 수수료·펀딩 반영` : COLUMN_TITLE[h]}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const { trade, equityAfter, drawdownPct, pnlPct, net, result: outcome } = row;
              // 한 행에서 두 칸(손절·목표, 손익비)이 같은 계획을 읽는다 — 한 번만 계산한다.
              const exits = summarizeExits(trade, fills[trade.id] ?? NO_FILLS, outcome === "open");
              const hasRationale = (trade.rationale ?? "").trim() !== "";
              return (
              <Fragment key={trade.id}>
                {/* id 는 전체 차트의 화살표가 이 행으로 스크롤할 때 쓴다. */}
                {/* 차트를 편 행은 배경을 밝혀 아래 펼쳐진 차트와 짝이 보이게 한다. */}
                <tr
                  id={`trade-${trade.id}`}
                  className={`border-t border-border hover:bg-surface-2/60 ${
                    openChart === trade.id ? "bg-surface-2/60" : ""
                  }`}
                >
                <td className="tnum pin-col px-2 py-1.5 text-dim">{trade.seq}</td>
                <td className="px-2 py-1.5">
                  <div className="inline-flex overflow-hidden rounded-md border border-border divide-x divide-border">
                    <button
                      type="button"
                      onClick={() => {
                        setReplayFor(null);
                        setOpenChart((id) => (id === trade.id ? null : trade.id));
                      }}
                      className={openChart === trade.id ? ACTION_ON : ACTION_OFF}
                      aria-expanded={openChart === trade.id}
                      title={openChart === trade.id ? "차트 닫기" : "이 거래의 차트를 아래에 폅니다"}
                    >
                      차트
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplayFor(trade.id);
                        setOpenChart(trade.id);
                      }}
                      className={openChart === trade.id && replayFor === trade.id ? ACTION_ON : ACTION_OFF}
                      title="진입 봉부터 한 봉씩 다시 봅니다"
                    >
                      복기
                    </button>
                    <Link href={`/trades/${trade.id}`} className={ACTION_OFF}>
                      수정
                    </Link>
                  </div>
                </td>
                <td className="px-2 py-1.5">
                  <span className={trade.side === "long" ? "text-profit" : "text-loss"}>
                    {SIDE_LABEL[trade.side]}
                  </span>
                  {/* 장기추세 판단 — 방향 아래. 판단과 반대면 노랑(역추세), 미기재면 아무것도 없다. */}
                  {trade.trend !== null ? (
                    <span
                      title={isCounterTrend(trade.trend, trade.side) ? "역추세 — 장기추세 판단과 반대 방향" : "장기추세 판단"}
                      className={`mt-0.5 block whitespace-nowrap text-xs ${
                        isCounterTrend(trade.trend, trade.side) ? "text-beta" : "text-dim"
                      }`}
                    >
                      {TREND_LABEL[trade.trend]}
                      {isCounterTrend(trade.trend, trade.side) ? " · 역" : ""}
                    </span>
                  ) : null}
                  {/* 위·아래 판단 — 추세 아래 한 줄. 방향과 견주지 않는다(원문에 방향 지침이 없다). */}
                  {trade.openness !== null ? (
                    <span title="시장 위·아래 판단" className="mt-0.5 block whitespace-nowrap text-xs text-dim">
                      {OPENNESS_LABEL[trade.openness]}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-1.5 font-medium">{trade.symbol}</td>
                <FillCell price={trade.entry_price} at={trade.entry_at} sinceLastExitMs={row.sinceLastExitMs} impulse={row.impulse} />
                {/* 진입 옆 — 단계별 청산. 체결된 차수는 실현값, 아직이면 등록된 TP 기준 예상치. */}
                <td className="w-[150px] px-2 py-1.5">
                  <ExitPlanLines summary={exits} />
                  {tpEdit?.id === trade.id ? (
                    <div className="mt-1.5 space-y-1">
                      {tpEdit.values.map((v, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <span className="w-7 text-xs text-dim">TP{i + 1}</span>
                          <input
                            aria-label={`TP${i + 1} 가격`}
                            value={v}
                            inputMode="decimal"
                            placeholder="비우면 해제"
                            onChange={(e) =>
                              setTpEdit((cur) =>
                                cur === null
                                  ? cur
                                  : {
                                      ...cur,
                                      values: cur.values.map((x, j) => (j === i ? e.target.value : x)),
                                    },
                              )
                            }
                            className="tnum w-24 rounded border border-border bg-bg px-1.5 py-0.5 text-xs outline-none focus:border-accent"
                          />
                        </div>
                      ))}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => saveTargets(trade.id)}
                          className="text-xs text-accent disabled:opacity-50"
                        >
                          {pending ? "저장 중…" : "저장"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTpEdit(null);
                            setTpError(null);
                          }}
                          className="text-xs text-dim"
                        >
                          취소
                        </button>
                      </div>
                      {tpError ? <p className="text-xs text-loss">{tpError}</p> : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTpError(null);
                        setTpEdit({
                          id: trade.id,
                          values: [trade.tp1_price, trade.tp2_price, trade.tp3_price].map((p) =>
                            p === null ? "" : String(p),
                          ),
                        });
                      }}
                      className="mt-1 text-xs text-accent"
                    >
                      {trade.tp1_price !== null || trade.tp2_price !== null || trade.tp3_price !== null
                        ? "TP 수정"
                        : "TP 입력"}
                    </button>
                  )}
                </td>
                {/* 기록된 손절·목표로 잰 계획 손익비 — 다단 TP 는 비중 혼합 R. 둘 중 하나라도 없으면 − */}
                <td className="tnum px-2 py-1.5">
                  {exits.plan.total.blendedR === null ? DASH : num(exits.plan.total.blendedR, 2)}
                </td>
                <FillCell price={trade.exit_price} at={trade.exit_at} />
                <td className="px-2 py-1.5 whitespace-nowrap">
                  <ResultBadge result={outcome} />
                  {/* 근거 입력 여부 — 어느 쪽이든 누르면 수정 화면에서 바로 적거나 읽는다. 배지 아래 줄에 둔다. */}
                  <div className="mt-1 flex flex-col items-start gap-1">
                    <Link
                      href={`/trades/${trade.id}`}
                      className={`rounded border px-1 py-0.5 text-xs ${
                        hasRationale ? "border-border text-dim" : "border-accent/40 text-accent"
                      }`}
                    >
                      {hasRationale ? "근거 ✓" : "근거 쓰기"}
                    </Link>
                    {needsReview(row) ? (
                      <span className="rounded border border-accent/40 px-1 py-0.5 text-xs text-accent">
                        복기
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="tnum px-2 py-1.5 whitespace-nowrap text-dim">
                  <div>{num(trade.notional, 0)}</div>
                  <div className="text-xs">×{num(trade.leverage, 1)}</div>
                </td>
                {/*
                  계좌가 실제로 움직인 값(=손익+수수료)을 앞세우고, 내역은 아래 작게.
                  아직 들고 있는 거래는 확정된 게 없어 평가손익을 대신 세운다 — 시세를
                  따라 움직이는 값이라 확정 손익과 같은 자리에 같은 모양으로 두면
                  둘을 구분할 수가 없다.
                */}
                <td
                  className={`px-2 py-1.5 whitespace-nowrap ${
                    outcome === "open" ? pnlClass(trade.unrealized_pnl) : pnlClass(net)
                  }`}
                >
                  {outcome === "open" ? (
                    <>
                      <div className="tnum font-medium">{signed(trade.unrealized_pnl)}</div>
                      <div className="text-xs text-dim">평가손익</div>
                    </>
                  ) : (
                    <>
                      <div className="tnum font-medium">{signed(net)}</div>
                      {trade.fee ? (
                        <div className="tnum text-xs text-dim">
                          <div>{signed(trade.pnl)}</div>
                          <div>수수료 {signed(trade.fee)}</div>
                        </div>
                      ) : null}
                    </>
                  )}
                </td>
                <td className={`tnum px-2 py-1.5 ${pnlClass(pnlPct)}`}>{signedPct(pnlPct)}</td>
                <RCells r={rs[trade.id]} />
                <td className="tnum px-2 py-1.5 whitespace-nowrap">
                  <div>{num(equityAfter, 0)}</div>
                  <div className={`text-xs ${drawdownPct < 0 ? "text-loss" : "text-dim"}`}>{pct(drawdownPct)}</div>
                </td>
                {/* 삭제만 끝에 따로, 작고 흐리게 — 자주 누르는 셋과 한 줄에 두지 않는다. */}
                <td className="px-2 py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      const ok = window.confirm(
                        `#${trade.seq} ${trade.symbol} 거래를 삭제할까요? 되돌릴 수 없습니다.`,
                      );
                      if (ok) startTransition(() => void deleteTrade(trade.id));
                    }}
                    className="text-xs text-loss hover:underline disabled:opacity-50"
                  >
                    삭제
                  </button>
                </td>
                </tr>

                {/* 차트는 고른 행 바로 아래에 편다 — 표 끝까지 내려가야 보이면 짝을 잃는다. */}
                {openChart === trade.id ? (
                  <tr className="border-t border-border bg-surface-2/40">
                    <td colSpan={columns.length} className="p-0">
                      {/* 왼쪽에 붙여 두고 폭을 보이는 만큼으로 묶는다 — 표를 옆으로 밀지 않고 보게. */}
                      <div
                        className="sticky left-0 p-3"
                        style={{ width: viewWidth || undefined }}
                      >
                        {/* TP 가 있으면 경로 복기 마커(도달 전 최대손실·손절선·TP 도달)를 함께 찍는다(REQ-0080·0081). */}
                        <PathMarkedChart trade={trade} now={now} startInReplay={replayFor === trade.id} />
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** 청산 후 다음 진입까지 비워 두는 시간 — docs/repeatable §2.2. 이보다 짧으면 간격 줄이 노랗다. */
const COOLDOWN_MS = 60 * 60_000;

/**
 * 체결 한 칸에 가격과 시각을 함께 담는다 — 둘을 따로 보면 짝짓기가 어렵다.
 *
 * 진입 칸에는 직전 청산에서 얼마 만에 들어왔는지를 한 줄 더 단다(REQ-0063). 앞서 끝난 거래가
 * 없으면(첫 거래) 줄을 그리지 않는다. 그 아래 뇌동매매지수(REQ-0076) — 같은 줄에 붙이면 열이 넓어진다.
 */
function FillCell({
  price,
  at,
  sinceLastExitMs,
  impulse,
}: {
  price: number | null;
  at: string | null;
  sinceLastExitMs?: number | null;
  impulse?: Impulse | null;
}) {
  const hurried = typeof sinceLastExitMs === "number" && sinceLastExitMs < COOLDOWN_MS;
  return (
    <td className="px-2 py-1.5 whitespace-nowrap">
      <div className="tnum text-sm">{fmtPrice(price)}</div>
      <div className="tnum text-xs text-dim">{dateTime(at)}</div>
      {typeof sinceLastExitMs === "number" ? (
        <div
          title={hurried ? "청산 후 60분 안에 다시 진입 — docs/repeatable §2.2" : "직전 청산에서 이 진입까지"}
          className={`tnum text-xs ${hurried ? "text-beta" : "text-dim"}`}
        >
          직전 +{formatDuration(sinceLastExitMs)}
        </div>
      ) : null}
      {impulse ? (
        <div title={describeImpulse(impulse)} className={`tnum text-xs ${impulseTone(impulse.score)}`}>
          뇌동 {impulse.score}
        </div>
      ) : null}
    </td>
  );
}

/**
 * R 배수 · 위험 배수 두 칸(REQ-0089). 추정 손절(과거 거래의 마지막 거래소 손절)로 잰 값은 `*` 를 단다 —
 * 손절을 옮긴 거래는 최초 위험이 틀릴 수 있다. 청산됐는데 잴 수 없으면 이유를 짧게.
 */
function RCells({ r }: { r: TradeR | undefined }) {
  const mark =
    r?.stop0Source === "okx_last" ? (
      <span title="추정 손절 — 과거 거래에 남은 마지막 거래소 손절로 잼" className="text-dim">
        *
      </span>
    ) : null;
  const m = r?.riskMultiple ?? null;
  // 어느 식으로 잰 위험인지 — 스냅샷이 없는 옛 거래는 옛 식이라 같은 열에 두 기준이 섞인다(REQ-0131).
  const basis =
    r !== undefined && r.riskBasis !== null && r.initialRisk !== null
      ? `위험 ${num(r.initialRisk, 2)} USDT — ${RISK_BASIS_LABEL[r.riskBasis]}`
      : undefined;
  let rCell;
  if (r !== undefined && r.closed && r.reason !== null) {
    rCell = (
      <span className="text-xs text-dim" title={R_UNMEASURED_LABEL[r.reason]}>
        미측정
      </span>
    );
  } else if (r !== undefined && r.rMultiple !== null) {
    rCell = (
      <span title={basis} className={`tnum font-medium ${pnlClass(r.rMultiple)}`}>
        {signed(r.rMultiple, 2)}R{mark}
      </span>
    );
  } else {
    rCell = <span className="text-dim">{DASH}</span>;
  }
  return (
    <>
      <td className="px-2 py-1.5 whitespace-nowrap">{rCell}</td>
      <td
        className={`tnum px-2 py-1.5 whitespace-nowrap ${m !== null && m > RISK_WARN ? "text-beta" : "text-dim"}`}
        title={`기준 R 의 몇 배를 걸었나 — 위험(예상 왕복 수수료 포함) ÷ 진입 때 기준 R${basis ? ` · ${basis}` : ""}`}
      >
        {m === null ? DASH : `${num(m, m >= 10 ? 0 : 1)}×`}
        {m !== null ? mark : null}
      </td>
    </>
  );
}

function ResultBadge({ result }: { result: TradeResult }) {
  const tone =
    result === "win"
      ? "border-profit/40 text-profit"
      : result === "loss"
        ? "border-loss/40 text-loss"
        : "border-border text-dim";

  return (
    <span className={`rounded border px-1.5 py-0.5 text-xs ${tone}`}>
      {RESULT_LABEL[result]}
    </span>
  );
}
