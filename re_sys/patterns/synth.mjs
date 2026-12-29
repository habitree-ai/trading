/**
 * 테스트용 합성 시계열 — 이상형 패턴과 무작위 보행 (REQ-0122).
 */

/** 시드 고정 난수 (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

const HOUR = 3600_000;

/**
 * 꼭짓점 [[봉, 가격], ...] 을 직선으로 잇고 약한 잡음을 얹은 캔들.
 * 꼭짓점 봉의 종가는 잡음 없이 그 가격이다(전환점이 정확히 그 자리에 선다).
 */
export function fromWaypoints(way, { noise = 0.15, seed = 1 } = {}) {
  const rand = rng(seed);
  const c = [];
  let prev = way[0][1];
  for (let k = 0; k < way.length - 1; k++) {
    const [i0, p0] = way[k];
    const [i1, p1] = way[k + 1];
    for (let i = k === 0 ? i0 : i0 + 1; i <= i1; i++) {
      const exact = p0 + ((p1 - p0) * (i - i0)) / (i1 - i0);
      const close = i === i0 || i === i1 ? exact : exact + (rand() - 0.5) * noise;
      const wick = rand() * noise;
      c.push({ t: i * HOUR, o: prev, h: Math.max(prev, close) + wick, l: Math.min(prev, close) - wick, c: close, v: 1 });
      prev = close;
    }
  }
  return c;
}

/** 가격을 pivot 기준으로 뒤집는다 — 바닥형 ↔ 천장형. */
export const mirror = (way, pivot) => way.map(([i, p]) => [i, pivot - p]);

/**
 * 추세 없는 산술 무작위 보행 캔들 — 봉 하나를 sub 걸음으로 만들어 고가·저가를 낸다.
 * 선형 가격에서 정확히 마팅게일이라 "먼저 위 경계에 닿을 확률" 의 귀무 기준이 된다.
 */
export function randomWalk(n, { seed = 7, start = 100_000, step = 10, sub = 8 } = {}) {
  const rand = rng(seed);
  const c = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    const o = p;
    let h = p;
    let l = p;
    for (let k = 0; k < sub; k++) {
      p += gauss(rand) * step;
      if (p > h) h = p;
      if (p < l) l = p;
    }
    c.push({ t: i * HOUR, o, h, l, c: p, v: 1 });
  }
  return c;
}

/** 패턴별 이상형 — [[봉, 가격], ...]. 마지막 두 점은 마지막 전환점을 확정시키는 되돌림과 그 뒤 횡보. */
const SYM = [[0, 60], [30, 120], [40, 84], [50, 112], [60, 90], [70, 104], [74, 97], [90, 97]];
const ASC = [[0, 50], [30, 110], [40, 80], [50, 110], [60, 92], [70, 110], [74, 103], [90, 104]];
const RISING_WEDGE = [[0, 40], [30, 100], [40, 70], [50, 108], [60, 86], [70, 116], [73, 107], [90, 114]];
const RECT = [[0, 50], [30, 110], [40, 90], [50, 110], [60, 90], [70, 110], [74, 101], [90, 101]];
const BULL_FLAG = [[0, 100], [20, 80], [30, 130], [40, 112], [50, 124], [55, 113], [70, 110]];
const DOUBLE_BOTTOM = [[0, 120], [15, 150], [35, 90], [47, 110], [59, 91], [65, 101], [80, 101]];
const HEAD_SHOULDERS = [[0, 100], [10, 70], [30, 120], [40, 100], [52, 140], [64, 101], [74, 121], [80, 110], [95, 110]];

export const IDEAL = {
  "sym-triangle": SYM,
  "asc-triangle": ASC,
  "desc-triangle": mirror(ASC, 220),
  "rising-wedge": RISING_WEDGE,
  "falling-wedge": mirror(RISING_WEDGE, 220),
  "bull-flag": BULL_FLAG,
  "bear-flag": mirror(BULL_FLAG, 220),
  rectangle: RECT,
  "double-bottom": DOUBLE_BOTTOM,
  "double-top": mirror(DOUBLE_BOTTOM, 260),
  "inv-head-shoulders": mirror(HEAD_SHOULDERS, 260),
  "head-shoulders": HEAD_SHOULDERS,
};
