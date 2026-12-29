/**
 * 급락 저점 삼각수렴 — 과거 사례 탐지·이후 경로 집계 (REQ-0120).
 *
 * 구조: 급락 저점(L) → 약한 반등 고점(H1) → 높아진 저점(L2) → 상단 재접근(T).
 * 추세선을 긋지 않고 고점·저점 수치로만 정의한 근사다 — 상단선이 수평인지 내려오는지는 가르지 않는다.
 *
 * 규칙(전부 확정 봉, 미래 참조 없음):
 * - 급락: 직전 60봉 최저가이고, 30·60·120·300봉 창 가운데 하나에서
 *   ln(고점/저점) ÷ (σ·√봉수) ≥ Z_MIN. σ 는 그 고점 앞 최대 1000봉의 종가 로그수익률 표준편차.
 *   낙폭은 기준을 넘긴 창 가운데 가장 높은 고점에서 잰다.
 * - 반등 고점 H1 = 저점 뒤 최고가. 경신되면 눌림을 처음부터 다시 잰다. 낙폭의 10~50%.
 * - 높아진 저점 L2 = H1 뒤 최저가. 반등폭의 40% 이상 눌렸고, L 보다 반등폭의 5% 이상 위.
 * - 탐지 T = 저점에서 15봉 이상 지나 종가가 반등폭의 80% 위로 돌아온 첫 봉.
 * - 결판 = T 뒤 "H1 위 종가(상방)" 와 "L2 아래 종가(하방)" 가운데 먼저 난 쪽.
 * - 무작위 기대 = (T 종가 − L2) ÷ (H1 − L2). 추세 없는 걸음이 위 경계에 먼저 닿을 확률.
 *
 * 실행: node re_sys/fetch.mjs && node re_sys/low-triangle.mjs
 * 출력: src/data/low-triangle.json (/patterns 화면이 그대로 읽는다)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "src", "data", "low-triangle.json");
const Z_MIN = 3;
/** 사례별 캔들을 싣는 시간대 — 나머지는 표만. 전부 실으면 화면이 수 MB 가 된다. */
const CHART_TFS = new Set(["1D", "4H"]);
const MAX_CHART_BARS = 500;

const load = (tf) => JSON.parse(readFileSync(join(HERE, "data", `candles-BTC-${tf}.json`), "utf8")).candles;
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

function detect(c, withCandles) {
  const N = c.length;
  const ret = c.map((x, i) => (i ? Math.log(x.c / c[i - 1].c) : 0));
  const events = [];
  let skipUntil = 0;

  for (let i = 400; i < N - 5; i++) {
    if (i < skipUntil) continue;
    const L = c[i].l;
    let isLow = true;
    for (let k = i - 60; k < i; k++) if (c[k].l <= L) { isLow = false; break; }
    if (!isLow) continue;

    let best = null;
    for (const n of [30, 60, 120, 300]) {
      let hi = -Infinity;
      let hiIdx = -1;
      for (let k = i - n; k <= i; k++) if (c[k].h > hi) { hi = c[k].h; hiIdx = k; }
      const len = i - hiIdx;
      if (len < 5) continue;
      const s0 = Math.max(1, hiIdx - 1000);
      if (hiIdx - s0 < 200) continue;
      let m = 0;
      let v = 0;
      for (let k = s0; k < hiIdx; k++) m += ret[k];
      m /= hiIdx - s0;
      for (let k = s0; k < hiIdx; k++) v += (ret[k] - m) ** 2;
      const sd = Math.sqrt(v / (hiIdx - s0));
      const z = Math.log(hi / L) / (sd * Math.sqrt(len));
      if (z >= Z_MIN && (!best || hi > best.hi)) best = { z, hi, hiIdx };
    }
    if (!best) continue;
    const drop = best.hi - L;

    let runHigh = c[i].c;
    let hIdx = i;
    let runLow = Infinity;
    let lowIdx = -1;
    let T = -1;
    for (let j = i + 1; j < Math.min(N, i + 400); j++) {
      if (c[j].l < L) break;
      if (c[j].h > runHigh) { runHigh = c[j].h; hIdx = j; runLow = Infinity; lowIdx = -1; continue; }
      if (c[j].l < runLow) { runLow = c[j].l; lowIdx = j; }
      const hgt = runHigh - L;
      if (hgt / drop > 0.5) break;
      if (
        j - i >= 15 && hgt / drop >= 0.1 && (runLow - L) / hgt >= 0.05 &&
        runHigh - runLow >= 0.4 * hgt && c[j].c >= L + 0.8 * hgt
      ) { T = j; break; }
    }
    if (T < 0) continue;

    const H1 = runHigh;
    const L2 = runLow;
    const height = H1 - L;
    const len = T - i;
    const e = {
      tH0: c[best.hiIdx].t, H0: best.hi, tL: c[i].t, L, tH1: c[hIdx].t, H1, tL2: c[lowIdx].t, L2,
      tT: c[T].t, cT: c[T].c, z: best.z, dropPct: drop / best.hi, reb: height / drop, len,
      rwUp: (c[T].c - L2) / (H1 - L2),
      first: "open", resBars: null, tRes: null, after: null, half: null,
    };

    let r = -1;
    for (let j = T + 1; j < Math.min(N, T + 1000); j++) {
      if (c[j].c > H1) { e.first = "up"; r = j; break; }
      if (c[j].c < L2) { e.first = "down"; r = j; break; }
    }
    if (r >= 0) {
      e.resBars = r - T;
      e.tRes = c[r].t;
      const hz = Math.min(N, r + 1000);
      e.after = "open";
      if (e.first === "up") {
        for (let j = r + 1; j < hz; j++) {
          if (c[j].h >= H1 + height) { e.after = "target"; break; }
          if (c[j].c < L2) { e.after = "fallback"; break; }
        }
        e.half = "open";
        for (let j = r + 1; j < hz; j++) {
          if (c[j].h >= H1 + 0.5 * height) { e.half = "hit"; break; }
          if (c[j].c < L2) { e.half = "fail"; break; }
        }
      } else {
        for (let j = r + 1; j < hz; j++) {
          if (c[j].l < L) { e.after = "newLow"; break; }
          if (c[j].c > H1) { e.after = "recover"; break; }
        }
      }
    }

    // T 뒤 패턴 길이의 3배 안에 급락 저점을 다시 깼는가 — 기간이 아직 안 찼으면 null.
    let broke = false;
    for (let j = T + 1; j < Math.min(N, T + 3 * len); j++) if (c[j].l < L) { broke = true; break; }
    e.newLow = broke ? true : T + 3 * len <= N ? false : null;

    e.fwd = {};
    for (const m of [0.5, 1, 2]) {
      const k = T + Math.round(len * m);
      e.fwd[m] = k < N ? c[k].c / c[T].c - 1 : null;
    }

    if (withCandles) {
      const end = Math.min(N, Math.max(r, T) + Math.max(2 * len, 60));
      const start = Math.max(best.hiIdx - 10, end - MAX_CHART_BARS, 0);
      e.candles = c.slice(start, end).map((k) => [k.t / 1000, k.o, k.h, k.l, k.c]);
    }
    events.push(e);
    skipUntil = T;
  }
  return events;
}

const timeframes = [];
for (const tf of ["1D", "4H", "1H", "15m"]) {
  const c = load(tf);
  const events = detect(c, CHART_TFS.has(tf));
  const done = events.filter((e) => e.first !== "open");
  const up = done.filter((e) => e.first === "up");
  const down = done.filter((e) => e.first === "down");
  const count = (arr, key, val) => arr.filter((e) => e[key] === val).length;
  const known = events.filter((e) => e.newLow !== null);
  const fwd = {};
  for (const m of [0.5, 1, 2]) {
    const a = events.map((e) => e.fwd[m]).filter((x) => x !== null);
    fwd[m] = { median: median(a), mean: mean(a), positive: a.filter((x) => x > 0).length, n: a.length };
  }
  timeframes.push({
    tf,
    from: c[0].t,
    to: c[c.length - 1].t,
    total: events.length,
    resolved: done.length,
    upFirst: up.length,
    downFirst: down.length,
    rwUp: mean(done.map((e) => e.rwUp)),
    upTarget: count(up, "after", "target"),
    upFallback: count(up, "after", "fallback"),
    upOpen: count(up, "after", "open"),
    halfHit: count(up, "half", "hit"),
    halfFail: count(up, "half", "fail"),
    downNewLow: count(down, "after", "newLow"),
    downRecover: count(down, "after", "recover"),
    downOpen: count(down, "after", "open"),
    newLow: known.filter((e) => e.newLow).length,
    newLowKnown: known.length,
    fwd,
    medianResBars: median(done.map((e) => e.resBars)),
    medianLen: median(events.map((e) => e.len)),
    events,
  });
  console.log(
    `[${tf}] 사례 ${events.length} · 결판 ${done.length} · 상방 ${up.length} / 하방 ${down.length} · 미결 ${events.length - done.length}`,
  );
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ generatedAt: Date.now(), zMin: Z_MIN, timeframes }));
console.log(`저장 → src/data/low-triangle.json`);
