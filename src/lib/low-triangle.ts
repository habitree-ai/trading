/**
 * 급락 저점 삼각수렴 스냅샷의 모양 (REQ-0120).
 *
 * 숫자는 `re_sys/low-triangle.mjs` 가 만든다 — 규칙의 정본도 그 파일 머리말이다.
 * 화면은 읽기만 하고 다시 계산하지 않는다. JSON 은 서버 화면(page)에서만 import 한다 —
 * 여기서 하면 라벨만 쓰는 클라이언트 묶음에 300KB 가 딸려 간다.
 */

export type FirstMove = "up" | "down" | "open";
export type AfterMove = "target" | "fallback" | "newLow" | "recover" | "open";

/** [초 단위 시각, 시가, 고가, 저가, 종가] */
export type PatternCandle = [number, number, number, number, number];

export interface PatternEvent {
  tH0: number;
  H0: number;
  tL: number;
  L: number;
  tH1: number;
  H1: number;
  tL2: number;
  L2: number;
  tT: number;
  cT: number;
  z: number;
  dropPct: number;
  /** 반등폭 ÷ 낙폭 */
  reb: number;
  /** 저점에서 탐지까지 봉 수 */
  len: number;
  rwUp: number;
  first: FirstMove;
  resBars: number | null;
  tRes: number | null;
  after: AfterMove | null;
  half: "hit" | "fail" | "open" | null;
  /** 탐지 뒤 패턴 길이의 3배 안에 급락 저점을 깼는가 — 기간이 안 찼으면 null */
  newLow: boolean | null;
  fwd: Record<"0.5" | "1" | "2", number | null>;
  candles?: PatternCandle[];
}

export interface FwdStat {
  median: number | null;
  mean: number | null;
  positive: number;
  n: number;
}

export interface PatternTimeframe {
  tf: string;
  from: number;
  to: number;
  total: number;
  resolved: number;
  upFirst: number;
  downFirst: number;
  rwUp: number | null;
  upTarget: number;
  upFallback: number;
  upOpen: number;
  halfHit: number;
  halfFail: number;
  downNewLow: number;
  downRecover: number;
  downOpen: number;
  newLow: number;
  newLowKnown: number;
  fwd: Record<"0.5" | "1" | "2", FwdStat>;
  medianResBars: number | null;
  medianLen: number | null;
  events: PatternEvent[];
}

export interface LowTriangleData {
  generatedAt: number;
  zMin: number;
  timeframes: PatternTimeframe[];
}

export const TF_LABEL: Record<string, string> = {
  "1D": "일봉",
  "4H": "4시간",
  "1H": "1시간",
  "15m": "15분",
};

export const FIRST_LABEL: Record<FirstMove, string> = { up: "상방", down: "하방", open: "미결" };

export const AFTER_LABEL: Record<AfterMove, string> = {
  target: "목표 도달",
  fallback: "되밀림",
  newLow: "신저점",
  recover: "상단 회복",
  open: "미결",
};
