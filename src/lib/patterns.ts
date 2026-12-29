/**
 * 차트 패턴 분석 스냅샷의 모양 — 엔진(re_sys/patterns)과 화면(/patterns)의 계약 (REQ-0122).
 *
 * 숫자는 `re_sys/patterns/run.mjs` 가 만든다. 화면은 읽기만 하고 다시 계산하지 않는다.
 * 여기에는 타입과 라벨만 둔다 — JSON 은 서버 화면에서만 import 한다(클라이언트 묶음에 싣지 않는다).
 *
 * 시각은 전부 ms(UTC), 가격은 USDT.
 */

export type PatternKey =
  | "sym-triangle"
  | "asc-triangle"
  | "desc-triangle"
  | "rising-wedge"
  | "falling-wedge"
  | "bull-flag"
  | "bear-flag"
  | "rectangle"
  | "double-bottom"
  | "double-top"
  | "inv-head-shoulders"
  | "head-shoulders";

export type PatternTf = "1D" | "4H" | "1H";

/** 패턴이 시작되기 전의 흐름 — 같은 모양도 어디서 나왔느냐로 갈라 본다. */
export type PatternContext = "after-drop" | "after-rally" | "neutral";

export type PatternDirection = "up" | "down";

/** 두 점을 잇는 선 — 추세선·넥라인·수평선. 화면은 t1→t2 를 그리고 필요하면 결판 봉까지 늘인다. */
export interface PatternLine {
  role: "upper" | "lower" | "neck" | "pole";
  t1: number;
  p1: number;
  t2: number;
  p2: number;
}

/** 패턴을 이루는 전환점 — 차트에 점·라벨로 찍는다. */
export interface PatternPoint {
  t: number;
  p: number;
  kind: "high" | "low";
  /** 짧은 한글 라벨 — 「고점1」「왼쪽 어깨」「머리」 등 */
  label: string;
}

export interface PatternCase {
  /** `${tf}:${pattern}:${tDetect}` */
  id: string;
  pattern: PatternKey;
  tf: PatternTf;
  context: PatternContext;
  /** 패턴 첫 전환점의 시각 */
  tStart: number;
  /** 패턴이 확정된(탐지된) 봉 — 이 봉까지의 정보만으로 판정했다 */
  tDetect: number;
  /** tStart~tDetect 봉 수 */
  bars: number;
  /** 이 사례를 찾은 전환점 민감도(ATR 배수) — 작을수록 잔물결까지 본 작은 구조 (REQ-0123) */
  k: number;
  lines: PatternLine[];
  points: PatternPoint[];
  /** 탐지 봉의 종가 */
  refClose: number;
  /** 탐지 봉에서의 위·아래 경계 값(선을 그 봉까지 늘인 값) */
  upperAtDetect: number;
  lowerAtDetect: number;
  /** 목표 계산에 쓰는 패턴 높이(가격) */
  height: number;
  /** 교과서가 말하는 방향 — 없으면 null(대칭 삼각·박스) */
  expected: PatternDirection | null;
  /** 추세 없는 걸음이 위 경계에 먼저 닿을 확률 = (종가 − 아래) ÷ (위 − 아래) */
  rwUp: number;
  /** 먼저 난 쪽. expired = 결판 없이 시한(꼭짓점·최대 봉 수)을 넘김, open = 아직 진행 중 */
  first: PatternDirection | "expired" | "open";
  tBreak: number | null;
  breakPrice: number | null;
  barsToBreak: number | null;
  /** 돌파 뒤 — target: 돌파 방향으로 높이만큼 도달, failed: 반대 경계 너머 종가, open: 미결 */
  after: "target" | "failed" | "open" | null;
  /** 탐지 종가 대비 수익률(비율) — 패턴 길이 1배·2배 뒤. 데이터가 모자라면 null */
  fwd1: number | null;
  fwd2: number | null;
}

/** 한 묶음(패턴 × 시간대 × 맥락)의 집계. context 가 "all" 이면 맥락을 합친 줄. */
export interface PatternSummary {
  pattern: PatternKey;
  tf: PatternTf;
  context: PatternContext | "all";
  total: number;
  /** up + down */
  resolved: number;
  up: number;
  down: number;
  expired: number;
  open: number;
  /** 결판 사례의 rwUp 평균 — 참고용. 경계가 기울면(쐐기·깃발) 추세가 없어도 한쪽으로 치우쳐 판정 기준으로는 쓰지 않는다 */
  rwUp: number | null;
  /**
   * 귀무 상방 비율 — 같은 시간대의 실제 봉을 순서만 섞은(추세·패턴 정보가 사라진) 시계열에
   * 같은 탐지기를 돌려 얻은 상방 비율. 이 패턴의 모양 자체가 만드는 치우침이 들어 있다.
   * 판정의 비교 기준이다. 모의 결판이 모자라면 null.
   */
  nullUp: number | null;
  /** nullUp 을 낸 모의 결판 사례 수 */
  nullN: number | null;
  /** (상방 비율 − nullUp) 의 z 값 — 이항 근사. 결판 0 이거나 nullUp 이 없으면 null */
  zUp: number | null;
  /** 교과서 방향이 있는 패턴만: 그 방향으로 먼저 난 수 */
  expectedHit: number | null;
  /** 상방 돌파 뒤 목표 도달 / 실패 */
  upTarget: number;
  upFailed: number;
  downTarget: number;
  downFailed: number;
  /** 귀무(섞은 봉)에서 상방·하방 돌파 뒤 목표 도달 비율 = target ÷ (target + failed). 모의 표본이 모자라면 null (REQ-0123) */
  nullUpTarget: number | null;
  nullDownTarget: number | null;
  /** 결판 사례의 탐지→돌파 봉 수 중앙값 (REQ-0123) */
  medianBarsToBreak: number | null;
  /** 패턴 길이 1배 뒤 수익률의 중앙값·양수 비율 */
  fwd1Median: number | null;
  fwd1Positive: number | null;
  /** 같은 시간대·같은 보유 길이로 아무 때나 들어갔을 때의 중앙값·양수 비율 (비교 기준) */
  baseFwd1Median: number | null;
  baseFwd1Positive: number | null;
  medianBars: number | null;
  /** 사전에 고정한 규칙으로 낸 판정 — 엔진이 채운다 */
  verdict: "edge-up" | "edge-down" | "no-edge" | "small-sample";
}

export interface PatternsData {
  generatedAt: number;
  /** 시간대별 데이터 범위 */
  ranges: Record<PatternTf, { from: number; to: number; bars: number }>;
  /** 탐지 규칙의 핵심 상수 — 화면이 「규칙」 칸에 그대로 보여 준다 */
  params: Record<string, number>;
  summaries: PatternSummary[];
  /**
   * 사례 — 1D·4H·1H 전부 싣는다(REQ-0123).
   * 캔들: public/patterns/candles-1D.json · candles-4H.json · candles-1H-{YYYY}.json(UTC 연도별, 2.5MB 를 한 번에 받지 않게)
   */
  cases: PatternCase[];
}

export const PATTERN_ORDER: PatternKey[] = [
  "sym-triangle",
  "asc-triangle",
  "desc-triangle",
  "rising-wedge",
  "falling-wedge",
  "bull-flag",
  "bear-flag",
  "rectangle",
  "double-bottom",
  "double-top",
  "inv-head-shoulders",
  "head-shoulders",
];

export const PATTERN_LABEL: Record<PatternKey, string> = {
  "sym-triangle": "대칭 삼각수렴",
  "asc-triangle": "상승 삼각형",
  "desc-triangle": "하락 삼각형",
  "rising-wedge": "상승 쐐기",
  "falling-wedge": "하락 쐐기",
  "bull-flag": "상승 깃발",
  "bear-flag": "하락 깃발",
  rectangle: "박스권",
  "double-bottom": "이중 바닥",
  "double-top": "이중 천장",
  "inv-head-shoulders": "역 헤드앤숄더",
  "head-shoulders": "헤드앤숄더",
};

/** 교과서가 말하는 방향 — 화면의 「통설」 칸. 엔진의 `expected` 와 같아야 한다. */
export const PATTERN_EXPECTED: Record<PatternKey, PatternDirection | null> = {
  "sym-triangle": null,
  "asc-triangle": "up",
  "desc-triangle": "down",
  "rising-wedge": "down",
  "falling-wedge": "up",
  "bull-flag": "up",
  "bear-flag": "down",
  rectangle: null,
  "double-bottom": "up",
  "double-top": "down",
  "inv-head-shoulders": "up",
  "head-shoulders": "down",
};

export const CONTEXT_LABEL: Record<PatternContext | "all", string> = {
  "after-drop": "하락 뒤",
  "after-rally": "상승 뒤",
  neutral: "횡보 중",
  all: "전체",
};

export const PATTERN_TF_LABEL: Record<PatternTf, string> = { "1D": "일봉", "4H": "4시간", "1H": "1시간" };

export const VERDICT_LABEL: Record<PatternSummary["verdict"], string> = {
  "edge-up": "상방 우위",
  "edge-down": "하방 우위",
  "no-edge": "우위 확인 안 됨",
  "small-sample": "표본 부족",
};
