import { SIDE_LABEL, type Trade } from "@/lib/domain";
import { dateTime, price } from "@/lib/format";
import type { Stage, StageKind } from "@/lib/position-r";

/**
 * 가격 흐름 한 장 — 현재 포지션 화면 맨 위(REQ-0113).
 *
 * 단계 표 안의 그림은 열 폭(112px)에 묶여 단계가 많으면 폰에서 가로로 밀어야 보인다. 이 그림은 화면 폭에 맞춘다.
 * 선·면은 SVG 를 늘려 그리고(`preserveAspectRatio="none"` + 굵기 고정), 점과 글자는 HTML 을 % 위치에 얹는다 —
 * 늘린 SVG 안에 글자를 넣으면 폰에서 찌그러지고 작아진다.
 *
 * 가로축은 시간이 아니라 단계 순서다. 진입과 추가 사이가 여덟 시간이고 추가끼리는 몇 분이라, 시간축이면 단계가
 * 한쪽에 뭉친다. 값은 단계 표와 같은 `Stage` 를 그대로 쓴다.
 */

const SHORT: Record<StageKind, string> = {
  entry: "진입",
  add: "추가",
  stop_move: "손절",
  stop_widen: "확대",
  partial: "부분",
  close: "청산",
  resync: "수량",
  now: "현재",
};

/** 오른쪽 값 꼬리표끼리 최소 간격(높이 %) — 겹치면 아래로 민다. */
const TAG_GAP = 11;

export function PriceFlowHero({
  trade,
  stages,
  livePrice,
}: {
  trade: Trade;
  stages: Stage[];
  livePrice: number | null;
}) {
  const n = stages.length;
  const last = stages[n - 1];
  const dir = trade.side === "long" ? 1 : -1;

  const known = stages
    .flatMap((s) => [s.price, s.stopPx, s.qty > 0 ? s.avgPx : null])
    .filter((p): p is number => p !== null && p > 0);
  if (n === 0 || known.length === 0) return null;
  const rawLo = Math.min(...known);
  const rawHi = Math.max(...known);
  const pad = (rawHi - rawLo || rawHi * 0.01) * 0.12;
  const lo = rawLo - pad;
  const hi = rawHi + pad;
  /** 위에서부터의 높이 % */
  const y = (p: number) => ((hi - p) / (hi - lo)) * 100;
  /** 단계 i 칸의 가운데·양끝 가로 % */
  const xc = (i: number) => ((i + 0.5) / n) * 100;
  const x0 = (i: number) => (i / n) * 100;
  const x1 = (i: number) => ((i + 1) / n) * 100;

  // 계단선 — 값이 없는 칸에서 끊는다.
  const stepPaths = (pick: (s: Stage) => number | null) => {
    const out: string[] = [];
    let cur = "";
    stages.forEach((s, i) => {
      const v = pick(s);
      if (v === null) {
        if (cur) out.push(cur);
        cur = "";
        return;
      }
      cur += `${cur ? "L" : "M"}${x0(i)},${y(v)} L${x1(i)},${y(v)} `;
    });
    if (cur) out.push(cur);
    return out;
  };
  const avgPaths = stepPaths((s) => (s.qty > 0 ? s.avgPx : null));
  const stopPaths = stepPaths((s) => (s.qty > 0 ? s.stopPx : null));
  const pricePts = stages
    .map((s, i) => (s.price === null ? null : `${xc(i)},${y(s.price)}`))
    .filter((p): p is string => p !== null);

  // 오른쪽 끝 값 꼬리표 — 지금 기준. 겹치면 아래로 민다.
  const tags = [
    { key: "now", label: "현재", px: livePrice ?? last.price, cls: "bg-text text-bg" },
    { key: "avg", label: "평단", px: last.qty > 0 ? last.avgPx : null, cls: "border border-dim bg-surface text-dim" },
    { key: "stop", label: "손절", px: last.qty > 0 ? last.stopPx : null, cls: "bg-loss text-white" },
  ]
    .filter((t): t is typeof t & { px: number } => t.px !== null && t.px > 0)
    .map((t) => ({ ...t, top: y(t.px) }))
    .sort((a, b) => a.top - b.top);
  for (let i = 1; i < tags.length; i++) {
    if (tags[i].top - tags[i - 1].top < TAG_GAP) tags[i].top = tags[i - 1].top + TAG_GAP;
  }

  const safeNow = last.qty > 0 && last.stopPx !== null ? dir * (last.stopPx - last.avgPx) >= 0 : null;

  return (
    <section className="rounded-xl border border-border bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span>가격 흐름</span>
          <span className="text-dim">·</span>
          <span>{trade.symbol}</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${trade.side === "long" ? "bg-profit/15 text-profit" : "bg-loss/15 text-loss"}`}
          >
            {SIDE_LABEL[trade.side]}
          </span>
        </h2>
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-dim">
          <li className="flex items-center gap-1">
            <span className="inline-block size-2 rounded-full bg-text" /> 체결·현재가
          </li>
          <li className="flex items-center gap-1">
            <span className="inline-block w-3 border-t border-dashed border-dim" /> 평단
          </li>
          <li className="flex items-center gap-1">
            <span className="inline-block w-3 border-t-2 border-loss" /> 손절
          </li>
          <li className="flex items-center gap-1">
            <span className="inline-block size-2 rounded-sm bg-profit/40" /> 손절이 이익 쪽
          </li>
          <li className="flex items-center gap-1">
            <span className="inline-block size-2 rounded-sm bg-loss/40" /> 손실 쪽
          </li>
        </ul>
      </div>

      <div className="mt-3 flex">
        {/* 그림 영역 */}
        <div className="relative h-52 min-w-0 flex-1 sm:h-60">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            role="img"
            aria-label={`${trade.symbol} 단계별 가격·평단·손절 흐름`}
          >
            {stages.map((s, i) =>
              s.kind === "now" ? (
                <rect key={`bg${i}`} x={x0(i)} y={0} width={x1(i) - x0(i)} height={100} className="fill-surface-2" />
              ) : null,
            )}
            {stages.map((s, i) => {
              if (s.qty <= 0 || s.stopPx === null) return null;
              const safe = dir * (s.stopPx - s.avgPx) >= 0;
              const top = Math.min(y(s.avgPx), y(s.stopPx));
              return (
                <rect
                  key={`z${i}`}
                  x={x0(i)}
                  y={top}
                  width={x1(i) - x0(i)}
                  height={Math.max(Math.abs(y(s.avgPx) - y(s.stopPx)), 0.4)}
                  className={safe ? "fill-profit/25" : "fill-loss/20"}
                />
              );
            })}
            {avgPaths.map((d, k) => (
              <path
                key={`a${k}`}
                d={d}
                fill="none"
                className="stroke-dim"
                strokeWidth={1.2}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {stopPaths.map((d, k) => (
              <path key={`s${k}`} d={d} fill="none" className="stroke-loss" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            ))}
            {pricePts.length > 1 ? (
              <polyline
                points={pricePts.join(" ")}
                fill="none"
                className="stroke-text/50"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {/* 점 — HTML 이라 늘어나지 않는다 */}
          {stages.map((s, i) =>
            s.price === null ? null : (
              <span
                key={`d${i}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-text ${s.kind === "now" ? "size-3 ring-4 ring-text/20" : "size-2"}`}
                style={{ left: `${xc(i)}%`, top: `${y(s.price)}%` }}
              />
            ),
          )}
          <span className="tnum absolute left-0 top-0 text-[10px] text-dim">{price(rawHi)}</span>
          <span className="tnum absolute bottom-0 left-0 text-[10px] text-dim">{price(rawLo)}</span>
        </div>

        {/* 오른쪽 값 꼬리표 */}
        <div className="relative w-[5.75rem] shrink-0 sm:w-28">
          {tags.map((t) => (
            <div
              key={t.key}
              className={`tnum absolute left-1 -translate-y-1/2 whitespace-nowrap rounded px-1 py-0.5 text-[10px] leading-tight sm:text-xs ${t.cls}`}
              style={{ top: `${t.top}%` }}
            >
              <span className="opacity-80">{t.label}</span> {price(t.px)}
            </div>
          ))}
        </div>
      </div>

      {/* 단계 이름 — 그림의 칸과 같은 가로 위치 */}
      <div className="mt-1 flex">
        <div className="relative h-4 min-w-0 flex-1">
          {stages.map((s, i) => (
            <span
              key={`l${i}`}
              className={`absolute -translate-x-1/2 whitespace-nowrap text-[10px] sm:text-[11px] ${
                s.kind === "now"
                  ? "font-semibold text-text"
                  : s.kind === "stop_widen" || s.riskUp
                    ? "text-loss"
                    : "text-dim"
              }`}
              style={{ left: `${xc(i)}%` }}
            >
              {SHORT[s.kind]}
            </span>
          ))}
        </div>
        <div className="w-[5.75rem] shrink-0 sm:w-28" />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-dim">
        <span className="tnum">
          {dateTime(new Date(stages[0].atMs).toISOString())} 진입 → 지금 · {n - 1}단계
        </span>
        {safeNow === null ? null : safeNow ? (
          <span className="text-profit">손절이 평단 이익 쪽 — 손절돼도 잃지 않음</span>
        ) : (
          <span className="text-loss">손절이 평단 손실 쪽 — 손절되면 손실</span>
        )}
      </div>
    </section>
  );
}
