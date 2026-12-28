/**
 * ATR 손절 기준 — 현재 포지션 화면 맨 위에서 "지금 ATR 로 손절이 어디인가"를 숫자로 읽는다(REQ-0119).
 *
 * 기준은 과거 거래에서 정했다(2026-08-24~12-28, ONDO·ETH·BTC 청산 444건을 5분봉과 대조).
 * 보유시간 중앙값이 91분이라 15분봉이 여섯 개 들어가고, 내 최초 손절폭의 중앙값이 15분봉 ATR 의
 * 1.4배였다. 5분봉은 왕복 수수료가 ATR 의 0.36배라 손절을 그만큼 좁히면 수수료가 R 을 갉고,
 * 1시간봉은 보유시간의 한 봉도 안 된다.
 *
 * 배수를 넓혀도 평균 R 은 플러스가 되지 않았다 — 손절 배수는 엣지를 만들지 않는다(REQ-0040 과 같은
 * 결론). 이 기준은 "평소 흔들림에 털리지 않는 바닥"을 읽는 참고선이다.
 */

import { atrWilder, ATR_BAND_PERIOD } from "@/lib/indicators";
import { BAR_MS, type Bar, type Candle } from "@/lib/okx";

/** 고를 수 있는 봉 단위 — 단기 매매가 보는 범위. */
export const ATR_STOP_BARS = ["5m", "15m", "1H", "4H"] as const satisfies readonly Bar[];
export type AtrStopBar = (typeof ATR_STOP_BARS)[number];

/** 기본 봉 단위 — 보유시간 중앙 91분에 여섯 봉. */
export const ATR_STOP_DEFAULT_BAR: AtrStopBar = "15m";

export const ATR_STOP_BAR_LABEL: Record<AtrStopBar, string> = {
  "5m": "5분",
  "15m": "15분",
  "1H": "1시간",
  "4H": "4시간",
};

/**
 * ATR 을 굴릴 봉 수 — Wilder 평균은 첫 값(단순평균)의 흔적이 (13/14)^n 으로 줄어든다.
 * 150봉이면 0.004% 아래라 트레이딩뷰 값과 자릿수까지 맞는다.
 */
export const ATR_STOP_LOOKBACK = 150;

/** `/api/atr-stop` 의 응답. */
export interface AtrStopResponse {
  instId: string;
  /** 읽은 시각(ms) */
  at: number;
  price: number;
  /** 봉 단위별 닫힌 봉 ATR(14). 재료가 모자라면 null */
  atr: Record<AtrStopBar, number | null>;
}

export interface AtrStopLevel {
  k: number;
  label: string;
  /** 과거 444건, 15분봉 — 이 배수 손절에 닿은 비율·이긴 거래가 살아남은 비율 */
  hitRate: number;
  winnerKept: number;
}

/** 손절 후보 세 단계. 비율은 15분봉 기준의 과거 실측이다 — 다른 봉 단위에는 맞지 않는다. */
export const ATR_STOP_LEVELS: readonly AtrStopLevel[] = [
  { k: 1.5, label: "타이트", hitRate: 0.48, winnerKept: 0.62 },
  { k: 2, label: "표준", hitRate: 0.33, winnerKept: 0.71 },
  { k: 3, label: "넓게", hitRate: 0.16, winnerKept: 0.82 },
];

/** 이 배수 아래의 손절은 평소 흔들림 안쪽이다 — 15분봉 1배는 65%가 닿았다. */
export const ATR_STOP_NOISE_BELOW = ATR_STOP_LEVELS[0].k;

/**
 * 닫힌 봉만으로 본 최신 ATR. 진행 중인 봉은 고가·저가가 아직 자라는 중이라 넣으면 봉 초반마다
 * ATR 이 작게 나온다. 재료가 모자라면 null.
 */
export function closedAtr(
  candles: readonly Candle[],
  bar: Bar,
  nowMs: number,
  period: number = ATR_BAND_PERIOD,
): number | null {
  const closed = candles.filter((c) => c.t + BAR_MS[bar] <= nowMs);
  const atr = atrWilder(closed, period);
  return atr.length > 0 ? atr[atr.length - 1] : null;
}

export interface AtrStopRow extends AtrStopLevel {
  /** 기준가 − k×ATR — 롱의 손절 */
  long: number;
  /** 기준가 + k×ATR — 숏의 손절 */
  short: number;
  /** 손절폭 ÷ 기준가 */
  distPct: number;
  /** 왕복 수수료 ÷ 손절폭 — 손절 한 번에 R 의 몇 할이 수수료로 더 나가는가. 수수료율을 모르면 null */
  feeShare: number | null;
}

/** 배수마다 롱·숏 손절가. 기준가·ATR 이 양수가 아니면 빈 배열. */
export function atrStopRows(basis: number, atr: number, feeRate: number | null): AtrStopRow[] {
  if (!(basis > 0) || !(atr > 0)) return [];
  return ATR_STOP_LEVELS.map((level) => {
    const dist = level.k * atr;
    return {
      ...level,
      long: basis - dist,
      short: basis + dist,
      distPct: dist / basis,
      feeShare: feeRate !== null && feeRate >= 0 ? (2 * feeRate * basis) / dist : null,
    };
  });
}

export type AtrStopTone = "bad" | "ok" | "wide";

export interface AtrStopVerdict {
  /** 손절폭 ÷ ATR. 손절이 이익 쪽(본전 위)에 있으면 음수 */
  multiple: number;
  tone: AtrStopTone;
  text: string;
}

/**
 * 지금 건 손절이 기준가에서 ATR 의 몇 배인가.
 * 손절이 이익 쪽으로 넘어가 있으면(잠긴 이익) 배수는 음수이고 판정은 하지 않는다 — 그건 좁은 손절이
 * 아니라 옮긴 손절이다.
 */
export function atrStopVerdict(
  side: "long" | "short",
  basis: number,
  stop: number,
  atr: number,
): AtrStopVerdict | null {
  if (!(basis > 0) || !(stop > 0) || !(atr > 0)) return null;
  const multiple = (side === "long" ? basis - stop : stop - basis) / atr;
  if (multiple <= 0) return { multiple, tone: "ok", text: "기준가보다 이익 쪽 — 옮긴 손절" };
  if (multiple < ATR_STOP_NOISE_BELOW) {
    return { multiple, tone: "bad", text: `잡음 안쪽(${ATR_STOP_NOISE_BELOW}× 미만은 평소 흔들림에 닿습니다)` };
  }
  const widest = ATR_STOP_LEVELS[ATR_STOP_LEVELS.length - 1].k;
  if (multiple > widest) return { multiple, tone: "wide", text: `${widest}× 보다 넓음 — 수량이 그만큼 작아야 합니다` };
  return { multiple, tone: "ok", text: "기준 범위 안" };
}
