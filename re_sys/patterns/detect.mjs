/**
 * 패턴 12종 탐지 — 전환점이 확정될 때마다 그 시점까지의 전환점으로만 판정한다 (REQ-0122).
 *
 * 탐지 봉 d = 패턴의 마지막 전환점이 확정된 봉. d 뒤의 봉은 하나도 쓰지 않는다.
 * 중복 제거: 같은 패턴의 사례끼리 구간(s~d)이 겹치면 먼저 탐지된 것만 남긴다 — 이것도 과거만 본다.
 */
import { detectBearFlag, detectBullFlag } from "./flags.mjs";
import { P } from "./params.mjs";
import { atrSeries, zigzag } from "./pivots.mjs";
import {
  detectDoubleBottom,
  detectDoubleTop,
  detectHeadShoulders,
  detectInvHeadShoulders,
} from "./reversals.mjs";
import { detectShape } from "./shapes.mjs";

/** 교과서 방향 — src/lib/patterns.ts 의 PATTERN_EXPECTED 와 같아야 한다. */
export const EXPECTED = {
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
export const PATTERNS = Object.keys(EXPECTED);

const DETECTORS = [
  detectShape,
  detectBullFlag,
  detectBearFlag,
  detectDoubleBottom,
  detectDoubleTop,
  detectHeadShoulders,
  detectInvHeadShoulders,
];

/**
 * @param c 캔들 [{t,o,h,l,c}]
 * @returns 사례(봉 인덱스 기준) — { pattern, s, d, upper, lower, height, lines, points }, 탐지 순.
 */
export function detectAll(c) {
  const atr = atrSeries(c, P.ATR_LEN);
  const pv = zigzag(c, atr, P.ZZ_K);
  const out = [];
  const lastEnd = {};
  for (let n = 0; n < pv.length; n++) {
    for (const det of DETECTORS) {
      const raw = det(pv, n, c, atr);
      if (!raw) continue;
      if (lastEnd[raw.pattern] !== undefined && raw.s <= lastEnd[raw.pattern]) continue;
      lastEnd[raw.pattern] = raw.d;
      out.push(raw);
    }
  }
  return out;
}
