/**
 * 사례의 맥락·결판·돌파 뒤 경로와 묶음 집계 (REQ-0122).
 *
 * 탐지(detect.mjs)는 과거만 보고, 여기서 처음으로 탐지 뒤의 봉을 읽는다.
 */
import { detectAll, EXPECTED, PATTERNS } from "./detect.mjs";
import { at } from "./lines.mjs";
import { P } from "./params.mjs";

const r1 = (x) => Math.round(x * 10) / 10;
const r4 = (x) => (x === null ? null : Math.round(x * 1e4) / 1e4);
const clip01 = (x) => Math.min(1, Math.max(0, x));

export const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

/**
 * 패턴 시작 전 흐름 — 시작 봉 종가 ÷ n 봉 전 종가의 로그수익률을 σ·√n 으로 나눈 값.
 * σ 는 시작 봉까지 최근 CTX_VOL_BARS 봉의 종가 로그수익률 표준편차. 이력이 모자라면 neutral.
 */
export function contextOf(c, s, bars) {
  const n = Math.max(P.CTX_MIN_BARS, Math.round(bars * P.CTX_LEN_MULT));
  if (s - n < 0) return "neutral";
  const from = Math.max(1, s - P.CTX_VOL_BARS + 1);
  if (s - from + 1 < 30) return "neutral";
  let m = 0;
  for (let k = from; k <= s; k++) m += Math.log(c[k].c / c[k - 1].c);
  m /= s - from + 1;
  let v = 0;
  for (let k = from; k <= s; k++) v += (Math.log(c[k].c / c[k - 1].c) - m) ** 2;
  const sd = Math.sqrt(v / (s - from + 1));
  if (!(sd > 0)) return "neutral";
  const z = Math.log(c[s].c / c[s - n].c) / (sd * Math.sqrt(n));
  return z <= -P.CTX_Z ? "after-drop" : z >= P.CTX_Z ? "after-rally" : "neutral";
}

/**
 * 결판 — 탐지 뒤 첫 "위 선 위 종가"(up) / "아래 선 아래 종가"(down). 선은 봉마다 늘인 값.
 * 두 선이 만나거나(꼭짓점) 패턴 길이 × EXPIRE_MULT 를 넘기면 expired, 데이터 끝이면 open.
 * 돌파 뒤 — 돌파 봉의 경계에서 돌파 방향으로 height 만큼 가면(고가·저가) target,
 * 그 전에 돌파 봉 시점의 반대 경계 너머로 종가가 나오면 failed.
 */
export function resolve(raw, c) {
  const { d, upper, lower, height } = raw;
  const N = c.length;
  const bars = d - raw.s;
  const limit = d + Math.round(P.EXPIRE_MULT * bars);
  let first = "open";
  let b = -1;
  for (let j = d + 1; j < N; j++) {
    const u = at(upper, j);
    const l = at(lower, j);
    if (j > limit || u <= l) { first = "expired"; break; }
    if (c[j].c > u) { first = "up"; b = j; break; }
    if (c[j].c < l) { first = "down"; b = j; break; }
  }

  let after = null;
  if (b >= 0) {
    after = "open";
    const u = at(upper, b);
    const l = at(lower, b);
    for (let j = b; j < N; j++) {
      if (first === "up") {
        if (c[j].h >= u + height) { after = "target"; break; }
        if (c[j].c < l) { after = "failed"; break; }
      } else {
        if (c[j].l <= l - height) { after = "target"; break; }
        if (c[j].c > u) { after = "failed"; break; }
      }
    }
  }

  const fwd = (m) => {
    const k = d + Math.round(bars * m);
    return k < N ? c[k].c / c[d].c - 1 : null;
  };
  return { first, b, after, fwd1: fwd(1), fwd2: fwd(2) };
}

/** 캔들 → PatternCase[] (src/lib/patterns.ts). 가격은 소수 1자리, 비율은 4자리. */
export function buildCases(c, tf) {
  return detectAll(c).map((raw) => {
    const { d, s } = raw;
    const up = at(raw.upper, d);
    const lo = at(raw.lower, d);
    const res = resolve(raw, c);
    return {
      id: `${tf}:${raw.pattern}:${c[d].t}`,
      pattern: raw.pattern,
      tf,
      context: contextOf(c, s, d - s),
      tStart: c[s].t,
      tDetect: c[d].t,
      bars: d - s,
      k: raw.k,
      lines: raw.lines.map((l) => ({ role: l.role, t1: c[l.i1].t, p1: r1(l.p1), t2: c[l.i2].t, p2: r1(l.p2) })),
      points: raw.points.map((p) => ({ t: c[p.i].t, p: r1(p.p), kind: p.kind, label: p.label })),
      refClose: r1(c[d].c),
      upperAtDetect: r1(up),
      lowerAtDetect: r1(lo),
      height: r1(raw.height),
      expected: EXPECTED[raw.pattern],
      rwUp: r4(clip01((c[d].c - lo) / (up - lo))),
      first: res.first,
      tBreak: res.b >= 0 ? c[res.b].t : null,
      breakPrice: res.b >= 0 ? r1(c[res.b].c) : null,
      barsToBreak: res.b >= 0 ? res.b - d : null,
      after: res.after,
      fwd1: r4(res.fwd1),
      fwd2: r4(res.fwd2),
    };
  });
}

/** 같은 시간대에서 아무 봉에나 들어가 L 봉 보유했을 때의 수익률 중앙값·양수 비율. */
export function baseline(c, L) {
  if (!(L >= 1) || c.length <= L) return { median: null, positive: null };
  const a = [];
  for (let i = 0; i + L < c.length; i++) a.push(c[i + L].c / c[i].c - 1);
  return { median: median(a), positive: a.filter((x) => x > 0).length / a.length };
}

/** 사전 등록 판정 — REQ-0122. */
export function verdictOf(resolved, z) {
  if (resolved < P.VERDICT_MIN_RESOLVED || z === null) return "small-sample";
  if (z >= P.VERDICT_Z) return "edge-up";
  if (z <= -P.VERDICT_Z) return "edge-down";
  return "no-edge";
}

function summarizeGroup(group, pattern, tf, context, c, baseCache, nullRates) {
  const done = group.filter((e) => e.first === "up" || e.first === "down");
  const up = done.filter((e) => e.first === "up");
  const down = done.filter((e) => e.first === "down");
  const rw = mean(done.map((e) => e.rwUp));
  // 귀무 기준 — 섞은 실제 봉에서 같은 묶음이 낸 상방 비율. 모의 결판이 모자라면 기준 없음(대체하지 않는다).
  const nul = nullRates?.[pattern]?.[context];
  const nullN = nul ? nul.resolved : null;
  // 귀무에서 돌파 뒤 목표 도달 비율 — 표시용, 판정에는 쓰지 않는다.
  const nullTarget = (t, f) => (nul && t + f >= P.NULL_MIN_N ? t / (t + f) : null);
  const nullUp = nul && nul.resolved >= P.NULL_MIN_N ? nul.up / nul.resolved : null;
  let z = null;
  if (done.length && nullUp !== null && nullUp > 0 && nullUp < 1) {
    z = (up.length / done.length - nullUp) / Math.sqrt((nullUp * (1 - nullUp)) / done.length);
  }
  const f1 = group.map((e) => e.fwd1).filter((x) => x !== null);
  const medBars = median(group.map((e) => e.bars));
  let base = { median: null, positive: null };
  if (medBars !== null) {
    const L = Math.round(medBars);
    if (!baseCache.has(L)) baseCache.set(L, baseline(c, L));
    base = baseCache.get(L);
  }
  const cnt = (arr, v) => arr.filter((e) => e.after === v).length;
  const exp = EXPECTED[pattern];
  return {
    pattern,
    tf,
    context,
    total: group.length,
    resolved: done.length,
    up: up.length,
    down: down.length,
    expired: group.filter((e) => e.first === "expired").length,
    open: group.filter((e) => e.first === "open").length,
    rwUp: r4(rw),
    nullUp: r4(nullUp),
    nullN,
    zUp: z === null ? null : Math.round(z * 100) / 100,
    expectedHit: exp === null ? null : done.filter((e) => e.first === exp).length,
    upTarget: cnt(up, "target"),
    upFailed: cnt(up, "failed"),
    downTarget: cnt(down, "target"),
    downFailed: cnt(down, "failed"),
    nullUpTarget: r4(nullTarget(nul?.upTarget, nul?.upFailed)),
    nullDownTarget: r4(nullTarget(nul?.downTarget, nul?.downFailed)),
    medianBarsToBreak: median(done.map((e) => e.barsToBreak)),
    fwd1Median: r4(median(f1)),
    fwd1Positive: f1.length ? r4(f1.filter((x) => x > 0).length / f1.length) : null,
    baseFwd1Median: r4(base.median),
    baseFwd1Positive: r4(base.positive),
    medianBars: medBars,
    verdict: verdictOf(done.length, z),
  };
}

/**
 * 패턴 × 맥락(3) + 전체 줄. 사례가 0 이어도 줄은 낸다.
 * @param nullRates 그 시간대의 귀무 집계 { [pattern]: { [context]: { resolved, up, upTarget, upFailed, downTarget, downFailed } } } — 없으면 z·판정을 내지 않는다.
 */
export function summarize(cases, c, tf, nullRates) {
  const out = [];
  const baseCache = new Map();
  for (const pattern of PATTERNS) {
    const mine = cases.filter((e) => e.pattern === pattern);
    for (const ctx of ["after-drop", "after-rally", "neutral"]) {
      out.push(summarizeGroup(mine.filter((e) => e.context === ctx), pattern, tf, ctx, c, baseCache, nullRates));
    }
    out.push(summarizeGroup(mine, pattern, tf, "all", c, baseCache, nullRates));
  }
  return out;
}
