/**
 * 패턴 12종 탐지 — 전환점이 확정될 때마다 그 시점까지의 전환점으로만 판정한다 (REQ-0122).
 *
 * 탐지 봉 d = 패턴의 마지막 전환점이 확정된 봉. d 뒤의 봉은 하나도 쓰지 않는다.
 * 전환점 민감도(K) 셋을 따로 돌려 세 크기의 구조를 본다 (REQ-0123).
 * 중복 제거(전부 과거만 본다):
 *   - 같은 K 안: 같은 패턴의 사례끼리 구간(s~d)이 조금이라도 겹치면 먼저 탐지된 것만.
 *   - K 사이: 같은 패턴이고 겹친 봉 수 ÷ 긴 쪽 구간 ≥ CROSS_K_OVERLAP 이면 먼저 탐지된 것만(동률이면 큰 K).
 *     탐지 봉이 같은 같은 패턴은 겹침과 무관하게 큰 K 하나만 남긴다(사례 id 가 탐지 봉이라서).
 */
import { detectBearFlag, detectBullFlag } from "./flags.mjs";
import { P, ZZ_KS } from "./params.mjs";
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

/** 한 민감도에서의 탐지 — 같은 패턴 구간 겹침 제거까지. */
export function detectAtK(c, atr, k) {
  const pv = zigzag(c, atr, k);
  const out = [];
  const lastEnd = {};
  for (let n = 0; n < pv.length; n++) {
    for (const det of DETECTORS) {
      const raw = det(pv, n, c, atr);
      if (!raw) continue;
      if (lastEnd[raw.pattern] !== undefined && raw.s <= lastEnd[raw.pattern]) continue;
      lastEnd[raw.pattern] = raw.d;
      raw.k = k;
      out.push(raw);
    }
  }
  return out;
}

/** K 사이 중복 제거 — 탐지 순(동률이면 큰 K 먼저)으로 훑으며, 이미 남긴 같은 패턴과 많이 겹치면 버린다. */
export function dedupeAcrossK(list) {
  const sorted = [...list].sort((a, b) => a.d - b.d || b.k - a.k);
  const kept = {};
  const out = [];
  for (const e of sorted) {
    const mine = (kept[e.pattern] ??= []);
    let dup = false;
    // mine 은 탐지 순 — 뒤에서부터 보다가 이 사례가 시작하기 전에 끝난 것이 나오면 그 앞은 겹칠 수 없다.
    for (let q = mine.length - 1; q >= 0 && !dup; q--) {
      const o = mine[q];
      if (o.d <= e.s) break;
      if (o.d === e.d) dup = true;
      else if (o.k !== e.k) {
        const inter = o.d - Math.max(o.s, e.s);
        dup = inter / Math.max(o.d - o.s, e.d - e.s) >= P.CROSS_K_OVERLAP;
      }
    }
    if (dup) continue;
    mine.push(e);
    out.push(e);
  }
  return out;
}

/**
 * @param c 캔들 [{t,o,h,l,c}]
 * @returns 사례(봉 인덱스 기준) — { pattern, k, s, d, upper, lower, height, lines, points }, 탐지 순.
 */
export function detectAll(c) {
  const atr = atrSeries(c, P.ATR_LEN);
  return dedupeAcrossK(ZZ_KS.flatMap((k) => detectAtK(c, atr, k)));
}
