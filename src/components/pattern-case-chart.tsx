"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type SeriesMarker,
  type UTCTimestamp,
} from "lightweight-charts";

import type { PatternCase, PatternLine, PatternTf } from "@/lib/patterns";

/** 캔들 한 줄 — [시각(초), 시가, 고가, 저가, 종가] */
type Candle = [number, number, number, number, number];

function isCandle(row: unknown): row is Candle {
  return Array.isArray(row) && row.length >= 5 && row.slice(0, 5).every((v) => typeof v === "number" && Number.isFinite(v));
}

/** 시각 오름차순·중복 없음을 보장한다 — lightweight-charts 는 어긋난 순서에 예외를 던진다. */
function tidy(rows: Candle[]): Candle[] {
  const sorted = [...rows].sort((a, b) => a[0] - b[0]);
  return sorted.filter((r, i) => i === 0 || r[0] !== sorted[i - 1][0]);
}

/*
 * 파일당 한 번만 받는다. 사례를 여닫을 때마다 수 MB 를 다시 받지 않게 Promise 째로 들고 있는다.
 * 실패한 Promise 는 지운다 — 남겨 두면 파일이 올라온 뒤에도 새로고침 전까지 계속 실패로 남는다.
 */
const FILE_CACHE = new Map<string, Promise<Candle[]>>();

/** `name` = "1D" · "4H" · "1H-2024" → public/patterns/candles-{name}.json */
function loadFile(name: string): Promise<Candle[]> {
  const cached = FILE_CACHE.get(name);
  if (cached) return cached;
  const promise = fetch(`/patterns/candles-${name}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`candles-${name} ${res.status}`);
      return res.json() as Promise<unknown>;
    })
    .then((body) => {
      if (!Array.isArray(body)) throw new Error(`candles-${name} 형식`);
      return tidy(body.filter(isCandle));
    });
  promise.catch(() => FILE_CACHE.delete(name));
  FILE_CACHE.set(name, promise);
  return promise;
}

const HOUR_MS = 3_600_000;

/**
 * 사례 하나를 그리는 데 필요한 캔들.
 *
 * 일봉·4시간은 파일 하나다. 1시간은 UTC 연도별 파일이라, 여유 구간까지 포함한 시간 범위에 걸친 연도를
 * 전부 받아 이어 붙인다 — 연초·연말의 사례는 여유 구간이 연도 경계를 넘는다. 없는 연도(404)는 건너뛰고,
 * 하나도 못 받으면 빈 배열(「캔들 파일 없음」 안내)이다.
 */
function loadCandles(tf: PatternTf, fromMs: number, toMs: number, padBefore: number, padAfter: number): Promise<Candle[]> {
  if (tf !== "1H") return loadFile(tf);
  const firstYear = new Date(fromMs - padBefore * HOUR_MS).getUTCFullYear();
  const lastYear = new Date(toMs + padAfter * HOUR_MS).getUTCFullYear();
  const years: number[] = [];
  for (let y = firstYear; y <= lastYear; y++) years.push(y);
  return Promise.all(years.map((y) => loadFile(`1H-${y}`).catch((): Candle[] => []))).then((parts) => tidy(parts.flat()));
}

/** 시각(초)에 가장 가까운 봉의 자리 — 이진 탐색. candles 는 비어 있지 않아야 한다. */
function nearestIndex(candles: Candle[], tSec: number): number {
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid][0] < tSec) lo = mid + 1;
    else hi = mid;
  }
  // lo = tSec 이상인 첫 봉. 바로 앞 봉이 더 가까우면 그쪽.
  if (lo > 0 && tSec - candles[lo - 1][0] < candles[lo][0] - tSec) return lo - 1;
  return lo;
}

/** 선 역할별 색 — 도식(pattern-diagram)과 같은 뜻 */
const ROLE_COLOR: Record<PatternLine["role"], string> = {
  upper: "#f0a020",
  lower: "#5b8def",
  neck: "#c084fc",
  pole: "#8b8f98",
};

const ROLE_LABEL: Record<PatternLine["role"], string> = {
  upper: "위 선",
  lower: "아래 선",
  neck: "넥라인",
  pole: "깃대",
};

const MIN_PAD = 30;

type Status = "loading" | "ready" | "missing" | "out-of-range";

const STATUS_TEXT: Record<Exclude<Status, "ready">, string> = {
  loading: "캔들을 불러오는 중…",
  missing: "캔들 파일이 아직 없습니다 — 패턴 엔진을 돌려 스냅샷을 만든 뒤에 차트가 나옵니다.",
  "out-of-range": "이 사례의 구간이 캔들 파일에 없습니다.",
};

/**
 * 패턴 사례 차트 — 캔들 위에 엔진이 찾은 추세선·전환점·탐지·돌파를 그린다 (REQ-0122).
 *
 * 선은 엔진이 준 두 점을 그대로 잇고(실선), 결판 봉(없으면 탐지 봉)까지 같은 기울기로 늘인다(점선).
 * 여기서 패턴을 다시 찾지 않는다 — 그려진 것이 곧 엔진이 본 것이다.
 */
export function PatternCaseChart({ c, height = 380 }: { c: PatternCase; height?: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let dispose: (() => void) | null = null;

    const sec = (ms: number) => ms / 1000;
    // 패턴의 왼쪽 끝 — 깃대처럼 tStart 보다 앞에서 시작하는 선·점도 화면에 들어와야 한다.
    const leftMs = Math.min(c.tStart, ...c.lines.map((l) => Math.min(l.t1, l.t2)), ...c.points.map((p) => p.t));
    const endMs = c.tBreak ?? c.tDetect;
    // 여유 — 패턴 길이에 비례. 뒤쪽은 돌파 뒤 경로(목표·실패)가 보이게 패턴 길이만큼 둔다.
    const padBefore = Math.max(MIN_PAD, Math.ceil(c.bars * 0.5));
    const padAfter = Math.max(MIN_PAD, c.bars);

    loadCandles(c.tf, leftMs, endMs, padBefore, padAfter)
      .then((all) => {
        if (cancelled) return;
        if (all.length === 0) {
          setStatus("missing");
          return;
        }

        const first = all[0][0];
        const last = all[all.length - 1][0];
        if (sec(endMs) < first || sec(leftMs) > last) {
          setStatus("out-of-range");
          return;
        }

        const from = Math.max(0, nearestIndex(all, sec(leftMs)) - padBefore);
        const to = Math.min(all.length - 1, nearestIndex(all, sec(endMs)) + padAfter);
        const candles = all.slice(from, to + 1);

        // 이 아래의 모든 시각은 잘라 낸 캔들에 실제로 있는 봉의 시각이다.
        const barTime = (ms: number) => candles[nearestIndex(candles, sec(ms))][0] as UTCTimestamp;

        const chart = createChart(host, {
          height,
          autoSize: true,
          layout: { background: { color: "transparent" }, textColor: "#8b8f98", attributionLogo: false },
          grid: {
            vertLines: { color: "rgba(128,128,128,0.12)" },
            horzLines: { color: "rgba(128,128,128,0.12)" },
          },
          timeScale: { timeVisible: true, secondsVisible: false, borderColor: "rgba(128,128,128,0.25)" },
          rightPriceScale: { borderColor: "rgba(128,128,128,0.25)" },
        });
        dispose = () => chart.remove();

        const series = chart.addSeries(CandlestickSeries, {
          upColor: "#26a69a",
          downColor: "#ef5350",
          wickUpColor: "#26a69a",
          wickDownColor: "#ef5350",
          borderVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        series.setData(
          candles.map(([t, o, h, l, cl]) => ({ time: t as UTCTimestamp, open: o, high: h, low: l, close: cl })),
        );

        /** 두 점 직선 — 두 시각이 같은 봉에 맞춰지면 선이 아니므로 그리지 않는다. */
        const segment = (
          a: { time: UTCTimestamp; value: number },
          b: { time: UTCTimestamp; value: number },
          color: string,
          dashed: boolean,
        ) => {
          if (a.time === b.time) return;
          const data = a.time < b.time ? [a, b] : [b, a];
          const line = chart.addSeries(LineSeries, {
            color,
            lineWidth: 2,
            lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          });
          line.setData(data);
        };

        // 진행 중인 사례는 선을 최신 봉까지 늘인다 — 지금 경계가 어디인지가 이 차트의 용도다.
        const endTime = c.first === "open" ? (candles[candles.length - 1][0] as UTCTimestamp) : barTime(endMs);
        for (const l of c.lines) {
          // 엔진의 점이 시간 역순으로 와도 왼쪽→오른쪽으로 다룬다.
          const [p, q] = l.t1 <= l.t2 ? [{ t: l.t1, v: l.p1 }, { t: l.t2, v: l.p2 }] : [{ t: l.t2, v: l.p2 }, { t: l.t1, v: l.p1 }];
          const a = { time: barTime(p.t), value: p.v };
          const b = { time: barTime(q.t), value: q.v };
          segment(a, b, ROLE_COLOR[l.role], false);

          // 연장 — 깃대는 늘이지 않는다. 기울기는 엔진이 준 원래 두 점(시간 기준)에서 낸다.
          if (l.role === "pole" || q.t === p.t || endTime <= b.time) continue;
          const slope = (q.v - p.v) / (q.t - p.t);
          segment(b, { time: endTime, value: q.v + slope * (endTime * 1000 - q.t) }, ROLE_COLOR[l.role], true);
        }

        const markers: SeriesMarker<UTCTimestamp>[] = c.points.map((p) =>
          p.kind === "high"
            ? { time: barTime(p.t), position: "aboveBar", color: ROLE_COLOR.upper, shape: "circle", text: p.label }
            : { time: barTime(p.t), position: "belowBar", color: ROLE_COLOR.lower, shape: "circle", text: p.label },
        );
        markers.push({ time: barTime(c.tDetect), position: "aboveBar", color: "#c084fc", shape: "square", text: "탐지" });
        if (c.tBreak !== null && (c.first === "up" || c.first === "down")) {
          markers.push(
            c.first === "up"
              ? { time: barTime(c.tBreak), position: "belowBar", color: "#26a69a", shape: "arrowUp", text: "상방 돌파" }
              : { time: barTime(c.tBreak), position: "aboveBar", color: "#ef5350", shape: "arrowDown", text: "하방 이탈" },
          );
        }
        createSeriesMarkers(
          series,
          markers.sort((x, y) => x.time - y.time),
        );
        chart.timeScale().fitContent();
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("missing");
      });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [c, height]);

  const roles = [...new Set(c.lines.map((l) => l.role))];

  return (
    <div>
      <div className="relative w-full" style={{ height }}>
        <div ref={hostRef} className="h-full w-full" />
        {status !== "ready" ? (
          <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-dim">
            {STATUS_TEXT[status]}
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-dim">
        {roles.map((r) => (
          <span key={r} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-0.5 w-4" style={{ backgroundColor: ROLE_COLOR[r] }} />
            {ROLE_LABEL[r]}
          </span>
        ))}
        <span>실선 = 전환점을 이은 구간 · 점선 = 결판 봉까지 늘인 구간</span>
      </div>
    </div>
  );
}
