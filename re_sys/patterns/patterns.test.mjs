/**
 * 패턴 엔진 단위 테스트 (REQ-0122) — node --test re_sys/patterns/
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dedupeAcrossK, detectAll, detectAtK, EXPECTED, PATTERNS } from "./detect.mjs";
import { nullRates, shuffledCandles } from "./null.mjs";
import { buildCases, resolve, summarize, verdictOf } from "./outcome.mjs";
import { P, ZZ_KS } from "./params.mjs";
import { atrSeries, zigzag } from "./pivots.mjs";
import { detectShape } from "./shapes.mjs";
import { fromWaypoints, IDEAL, randomWalk, rng } from "./synth.mjs";

const K = P.ZZ_K_MID;

// ── 전환점 ──

test("지그재그: 고점·저점이 번갈아 나오고 확정 봉은 극값 봉 뒤다", () => {
  const c = randomWalk(3000, { seed: 3 });
  const atr = atrSeries(c, P.ATR_LEN);
  const pv = zigzag(c, atr, K);
  assert.ok(pv.length > 20);
  for (let k = 0; k < pv.length; k++) {
    assert.ok(pv[k].ci > pv[k].i, "확정 봉이 극값 봉보다 뒤");
    if (k) {
      assert.notEqual(pv[k].kind, pv[k - 1].kind);
      assert.ok(pv[k].ci > pv[k - 1].ci, "확정 순서");
      assert.ok(pv[k].i > pv[k - 1].i, "극값 순서");
    }
    // 극값에서 확정 봉까지 k·ATR 이상 되돌렸다
    const back = pv[k].kind === "high" ? pv[k].p - c[pv[k].ci].l : c[pv[k].ci].h - pv[k].p;
    assert.ok(back >= K * atr[pv[k].ci] - 1e-9);
  }
});

test("지그재그: 확정 봉 뒤의 캔들을 바꿔도 이미 확정된 전환점은 같다", () => {
  const c = randomWalk(2000, { seed: 5 });
  const pv = zigzag(c, atrSeries(c, P.ATR_LEN), K);
  const cut = pv[Math.floor(pv.length / 2)].ci;
  const head = c.slice(0, cut + 1);
  const pvHead = zigzag(head, atrSeries(head, P.ATR_LEN), K);
  assert.deepEqual(pvHead, pv.filter((x) => x.ci <= cut));
});

// ── 이상형 합성 시계열 ──

for (const pattern of PATTERNS) {
  test(`이상형 → ${pattern} 으로 탐지된다`, () => {
    const way = IDEAL[pattern];
    const c = fromWaypoints(way, { seed: 11 });
    const found = detectAll(c).filter((e) => e.pattern === pattern);
    assert.equal(found.length, 1, `탐지 ${found.length}건`);
    // 전환점이 꼭짓점 자리(±1봉, 잡음 범위)에 선다
    for (const pt of found[0].points) {
      const w = way.find(([i]) => Math.abs(i - pt.i) <= 1);
      assert.ok(w, `전환점 ${pt.label} 이 꼭짓점 자리가 아님 (봉 ${pt.i})`);
      assert.ok(Math.abs(w[1] - pt.p) < 1, `${pt.label} 가격`);
    }
    const cs = buildCases(c, "1H").find((e) => e.pattern === pattern);
    assert.equal(cs.expected, EXPECTED[pattern]);
    assert.ok(cs.rwUp > 0 && cs.rwUp < 1);
    assert.ok(cs.lowerAtDetect < cs.refClose && cs.refClose < cs.upperAtDetect);
  });
}

// ── 전환점 개수 4~7 ──

/** 이상형을 K 2.5 전환점으로 바꾸고, 마지막 전환점에서 삼각·쐐기·박스 판정을 직접 부른다. */
function shapeAtEnd(way) {
  const c = fromWaypoints(way, { seed: 11 });
  const atr = atrSeries(c, P.ATR_LEN);
  const pv = zigzag(c, atr, K);
  return detectShape(pv, pv.length - 1, c, atr);
}

test("전환점 4개(위 2 + 아래 2) 대칭 삼각이 잡힌다", () => {
  // 고점 120 → 저점 84 → 고점 112 → 저점 90, 그 앞은 한참 아래에서 올라온다(5번째 점은 선에 안 맞는다)
  const raw = shapeAtEnd([[0, 40], [30, 120], [40, 84], [50, 112], [60, 90], [64, 97], [80, 97]]);
  assert.equal(raw?.pattern, "sym-triangle");
  assert.equal(raw.points.length, 4);
  assert.deepEqual(raw.points.map((p) => p.kind), ["high", "low", "high", "low"]);
});

test("전환점 6개(위 3 + 아래 3) 대칭 삼각은 6개를 다 쓴다", () => {
  // 위 선 기울기 −0.4, 아래 선 +0.4 — 가운데 점도 선 위에 있다
  const raw = shapeAtEnd([[0, 30], [30, 130], [40, 74], [50, 122], [60, 82], [70, 114], [80, 90], [85, 99], [100, 99]]);
  assert.equal(raw?.pattern, "sym-triangle");
  assert.equal(raw.points.length, 6);
  assert.equal(raw.lines.find((l) => l.role === "upper").i1, raw.points[0].i);
  assert.equal(raw.lines.find((l) => l.role === "lower").i2, raw.points[5].i);
});

test("삼각·쐐기·박스는 한 끝 전환점에서 하나만 잡힌다", () => {
  const family = new Set(["sym-triangle", "asc-triangle", "desc-triangle", "rising-wedge", "falling-wedge", "rectangle"]);
  const c = randomWalk(20000, { seed: 9 });
  const atr = atrSeries(c, P.ATR_LEN);
  for (const k of ZZ_KS) {
    const seen = new Set();
    for (const e of detectAtK(c, atr, k).filter((x) => family.has(x.pattern))) {
      assert.ok(!seen.has(e.d), "같은 탐지 봉에 두 패턴");
      seen.add(e.d);
      assert.ok(e.points.length >= P.SHAPE_MIN_PIVOTS && e.points.length <= P.SHAPE_MAX_PIVOTS);
    }
  }
});

// ── 중복 제거 ──

test("같은 민감도 안에서는 같은 패턴의 구간이 겹치지 않는다", () => {
  const c = randomWalk(20000, { seed: 9 });
  const atr = atrSeries(c, P.ATR_LEN);
  for (const k of ZZ_KS) {
    const last = {};
    for (const e of detectAtK(c, atr, k)) {
      assert.equal(e.k, k);
      if (last[e.pattern] !== undefined) assert.ok(e.s > last[e.pattern]);
      last[e.pattern] = e.d;
    }
  }
});

test("민감도 사이 중복 제거 — 절반 이상 겹치면 먼저 탐지된 것, 동률이면 큰 K", () => {
  const mk = (id, k, s, d, pattern = "rectangle") => ({ id, k, s, d, pattern });
  const ids = (list) => dedupeAcrossK(list).map((e) => e.id);
  // 긴 쪽(100봉)의 60% 가 겹친다 → 늦게 탐지된 b 를 버린다
  assert.deepEqual(ids([mk("b", 4, 40, 140), mk("a", 1.5, 0, 100)]), ["a"]);
  // 30% 만 겹친다 → 둘 다
  assert.deepEqual(ids([mk("a", 1.5, 0, 100), mk("b", 4, 70, 170)]), ["a", "b"]);
  // 큰 구조 안의 작은 구조 — 긴 쪽 기준 20% → 둘 다
  assert.deepEqual(ids([mk("a", 1.5, 50, 70), mk("b", 4, 0, 100)]), ["a", "b"]);
  // 탐지 봉이 같으면 큰 K
  assert.deepEqual(ids([mk("a", 1.5, 0, 100), mk("b", 4, 10, 100)]), ["b"]);
  assert.deepEqual(ids([mk("a", 1.5, 80, 100), mk("b", 4, 0, 100)]), ["b"]);
  // 다른 패턴끼리는 상관없다
  assert.deepEqual(ids([mk("a", 1.5, 0, 100), mk("b", 4, 10, 110, "sym-triangle")]), ["a", "b"]);
  // 버려진 사례는 뒤 사례를 막지 못한다: b 는 a 에 밀려 빠지고, c 는 a 와 덜 겹쳐 남는다
  assert.deepEqual(ids([mk("a", 1.5, 0, 100), mk("b", 2.5, 30, 130), mk("c", 4, 60, 160)]), ["a", "c"]);
});

test("민감도 셋을 합친 결과 — 세 크기가 다 나오고, 같은 패턴끼리 절반 이상 겹치지 않으며 id 가 겹치지 않는다", () => {
  const c = randomWalk(20000, { seed: 9 });
  const cases = detectAll(c);
  for (const k of ZZ_KS) assert.ok(cases.some((e) => e.k === k), `K ${k} 사례 없음`);
  const keys = new Set(cases.map((e) => `${e.pattern}:${e.d}`));
  assert.equal(keys.size, cases.length);
  for (const p of PATTERNS) {
    const mine = cases.filter((e) => e.pattern === p);
    for (let a = 0; a < mine.length; a++) {
      for (let b = a + 1; b < mine.length; b++) {
        const x = mine[a];
        const y = mine[b];
        const inter = Math.min(x.d, y.d) - Math.max(x.s, y.s);
        if (inter <= 0) continue;
        assert.notEqual(x.k, y.k, "같은 K 에서 겹침");
        assert.ok(inter / Math.max(x.d - x.s, y.d - y.s) < P.CROSS_K_OVERLAP);
      }
    }
  }
});

// ── 미래 참조 ──

/** 탐지 봉 뒤를 아무 값으로 바꿔도 그 사례의 구간·선·전환점이 같아야 한다. */
function assertNoLookahead(c, cs, seed) {
  const d = c.findIndex((x) => x.t === cs.tDetect);
  const rand = rng(seed);
  const scrambled = c.map((x, i) => {
    if (i <= d) return x;
    const a = 1 + rand() * 1e6;
    const b = 1 + rand() * 1e6;
    return { t: x.t, o: a, h: Math.max(a, b) * (1 + rand()), l: Math.min(a, b) * rand(), c: b, v: 1 };
  });
  const again = buildCases(scrambled, cs.tf).find((e) => e.id === cs.id);
  assert.ok(again, `${cs.id} 가 사라졌다`);
  for (const key of ["tStart", "tDetect", "bars", "k", "lines", "points", "refClose", "upperAtDetect", "lowerAtDetect", "height", "rwUp", "context"]) {
    assert.deepEqual(again[key], cs[key], `${cs.id} ${key}`);
  }
  // 뒤를 잘라내도 같다
  const cut = buildCases(c.slice(0, d + 1), cs.tf).find((e) => e.id === cs.id);
  assert.ok(cut, `${cs.id} 가 잘라낸 시계열에서 사라졌다`);
  assert.deepEqual(cut.lines, cs.lines);
  assert.equal(cut.first, "open");
}

for (const pattern of ["sym-triangle", "double-bottom", "head-shoulders"]) {
  test(`미래 참조 없음 — 이상형 ${pattern}`, () => {
    const c = fromWaypoints(IDEAL[pattern], { seed: 11 });
    const cs = buildCases(c, "1H").find((e) => e.pattern === pattern);
    assertNoLookahead(c, cs, 21);
  });
}

test("미래 참조 없음 — 무작위 보행 8천 봉의 12종 전 사례", () => {
  const c = randomWalk(8000, { seed: 13 });
  const cases = buildCases(c, "1H");
  assert.ok(cases.length > 30);
  const kinds = new Set();
  const ks = new Set();
  cases.forEach((cs, k) => {
    kinds.add(cs.pattern);
    ks.add(cs.k);
    assertNoLookahead(c, cs, 100 + k);
  });
  assert.equal(ks.size, ZZ_KS.length, "세 민감도의 사례가 다 들어 있다");
  assert.ok(kinds.has("sym-triangle") || kinds.has("asc-triangle") || kinds.has("desc-triangle"));
});

// ── 결판·집계 ──

test("결판: 위 선 위 종가는 up, 목표·실패·만료를 가른다", () => {
  const flat = (n, p) => Array.from({ length: n }, (_, i) => ({ t: i, o: p, h: p + 0.1, l: p - 0.1, c: p }));
  const raw = { s: 0, d: 20, upper: { i0: 0, p0: 110, slope: 0 }, lower: { i0: 0, p0: 90, slope: 0 }, height: 20 };
  const bar = (p) => ({ t: 0, o: p, h: p + 0.1, l: p - 0.1, c: p });

  let c = [...flat(25, 100), bar(111), bar(120), bar(131)];
  let r = resolve(raw, c);
  assert.deepEqual([r.first, r.b, r.after], ["up", 25, "target"]);

  c = [...flat(25, 100), bar(111), bar(100), bar(89)];
  r = resolve(raw, c);
  assert.deepEqual([r.first, r.after], ["up", "failed"]);

  c = [...flat(25, 100), bar(89), bar(80), bar(69.9)];
  r = resolve(raw, c);
  assert.deepEqual([r.first, r.after], ["down", "target"]);

  // 고가만 넘고 종가는 안쪽 — 결판 아님. 길이(20) × EXPIRE_MULT 를 넘기면 만료.
  c = [...flat(25, 100), { t: 0, o: 100, h: 115, l: 99, c: 100 }, ...flat(60, 100)];
  r = resolve(raw, c);
  assert.equal(r.first, "expired");
  assert.equal(r.after, null);

  r = resolve(raw, flat(30, 100));
  assert.equal(r.first, "open");

  // 수렴: 두 선이 만나면 만료
  const tri = { s: 0, d: 20, upper: { i0: 0, p0: 110, slope: -0.4 }, lower: { i0: 0, p0: 90, slope: 0.4 }, height: 20 };
  r = resolve(tri, flat(40, 100));
  assert.equal(r.first, "expired");
});

test("판정 규칙 — 사전 등록 그대로", () => {
  assert.equal(verdictOf(29, 5), "small-sample");
  assert.equal(verdictOf(30, 2), "edge-up");
  assert.equal(verdictOf(30, -2), "edge-down");
  assert.equal(verdictOf(30, 1.99), "no-edge");
  assert.equal(verdictOf(0, null), "small-sample");
});

test("집계: 패턴마다 맥락 3줄 + 전체 줄, 수가 맞는다", () => {
  const c = randomWalk(8000, { seed: 13 });
  const cases = buildCases(c, "1H");
  const sum = summarize(cases, c, "1H");
  assert.equal(sum.length, PATTERNS.length * 4);
  for (const pattern of PATTERNS) {
    const rows = sum.filter((x) => x.pattern === pattern);
    const all = rows.find((x) => x.context === "all");
    assert.equal(all.total, cases.filter((e) => e.pattern === pattern).length);
    assert.equal(all.total, rows.filter((x) => x.context !== "all").reduce((s, x) => s + x.total, 0));
    assert.equal(all.resolved, all.up + all.down);
    assert.equal(all.total, all.resolved + all.expired + all.open);
  }
});

// ── 귀무 기준 ──

test("섞은 캔들: 봉 묶음은 같고 순서만 다르다, 시드가 같으면 같다", () => {
  const c = randomWalk(500, { seed: 4 });
  const a = shuffledCandles(c, 1);
  assert.deepEqual(shuffledCandles(c, 1), a);
  assert.notDeepEqual(shuffledCandles(c, 2), a);
  assert.equal(a.length, c.length);
  // 종가 수익률의 묶음이 같다 → 마지막 종가도 같다
  const rets = (x) => x.slice(1).map((k, i) => Math.log(k.c / x[i].c)).sort((p, q) => p - q);
  const ra = rets(a);
  rets(c).forEach((r, i) => assert.ok(Math.abs(r - ra[i]) < 1e-9));
  assert.ok(Math.abs(a.at(-1).c / c.at(-1).c - 1) < 1e-9);
  assert.notDeepEqual(a.map((k) => k.c), c.map((k) => k.c));
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].h >= Math.max(a[i].o, a[i].c) - 1e-9 && a[i].l <= Math.min(a[i].o, a[i].c) + 1e-9);
    assert.ok(Math.abs(a[i].o - a[i - 1].c) < 1e-6, "시가는 직전 종가에서 이어진다(원본이 그렇다)");
  }
});

test("귀무 집계: 맥락별 합이 전체와 같다", () => {
  const rates = nullRates(randomWalk(4000, { seed: 6 }), "1H", 2, 50);
  for (const p of PATTERNS) {
    const r = rates[p];
    assert.equal(r.all.resolved, r["after-drop"].resolved + r["after-rally"].resolved + r.neutral.resolved);
    assert.ok(r.all.up <= r.all.resolved);
  }
});

test("판정 기준은 nullUp — 모의 결판이 모자라면 z 없이 표본 부족", () => {
  const c = randomWalk(50000, { seed: 7 });
  const cases = buildCases(c, "1H");
  const all = (rates) => summarize(cases, c, "1H", rates).find((x) => x.pattern === "double-bottom" && x.context === "all");
  const zero = { resolved: 0, up: 0, upTarget: 0, upFailed: 0, downTarget: 0, downFailed: 0 };
  const blank = { "after-drop": zero, "after-rally": zero, neutral: zero };

  const none = all(undefined);
  assert.ok(none.resolved >= 30);
  assert.deepEqual([none.nullUp, none.nullN, none.zUp, none.verdict], [null, null, null, "small-sample"]);

  const few = all({ "double-bottom": { ...blank, all: { ...zero, resolved: P.NULL_MIN_N - 1, up: 50 } } });
  assert.deepEqual([few.nullUp, few.nullN, few.zUp, few.verdict], [null, P.NULL_MIN_N - 1, null, "small-sample"]);

  const ok = all({ "double-bottom": { ...blank, all: { resolved: 1000, up: 100, upTarget: 30, upFailed: 70, downTarget: 50, downFailed: 49 } } });
  // 돌파 뒤 귀무 목표 도달률 — 분모(목표 + 실패)가 NULL_MIN_N 미만이면 null
  assert.equal(ok.nullUpTarget, 0.3);
  assert.equal(ok.nullDownTarget, null);
  assert.equal(few.nullUpTarget, null);
  const done = cases.filter((e) => e.pattern === "double-bottom" && e.barsToBreak !== null).map((e) => e.barsToBreak).sort((a, b) => a - b);
  assert.ok(ok.medianBarsToBreak >= done[0] && ok.medianBarsToBreak <= done.at(-1));
  assert.equal(ok.nullUp, 0.1);
  assert.equal(ok.nullN, 1000);
  const ratio = ok.up / ok.resolved;
  assert.ok(Math.abs(ok.zUp - (ratio - 0.1) / Math.sqrt((0.1 * 0.9) / ok.resolved)) < 0.006);
  assert.equal(ok.verdict, "edge-up");
  // rwUp 은 참고용으로 그대로
  assert.ok(ok.rwUp > 0 && ok.rwUp < 1);
});

// ── 참고 출력 — 검사가 아니다 ──

test("참고: 무작위 보행 5만 봉에서 12종의 건수와 상방 비율 − rwUp", () => {
  const c = randomWalk(50000, { seed: 7 });
  const sum = summarize(buildCases(c, "1H"), c, "1H").filter((x) => x.context === "all");
  const lines = ["패턴                 total resolved   up  상방비율   rwUp     차      z"];
  for (const x of sum) {
    const ratio = x.resolved ? x.up / x.resolved : null;
    const f = (v) => (v === null ? "     -" : v.toFixed(3).padStart(6));
    // rwUp 을 기준으로 삼았을 때의 z — 이것이 치우쳐서 판정 기준을 nullUp 으로 바꿨다.
    const z = x.resolved && x.rwUp > 0 && x.rwUp < 1 ? (ratio - x.rwUp) / Math.sqrt((x.rwUp * (1 - x.rwUp)) / x.resolved) : null;
    lines.push(
      `${x.pattern.padEnd(20)} ${String(x.total).padStart(5)} ${String(x.resolved).padStart(8)} ${String(x.up).padStart(4)}  ${f(ratio)} ${f(x.rwUp)} ${f(ratio === null ? null : ratio - x.rwUp)} ${f(z)}`,
    );
  }
  console.log(`\n[무작위 보행 5만 봉 · 시드 7]\n${lines.join("\n")}\n`);
});
