/**
 * 귀무 기준 — 실제 봉의 순서를 섞은 시계열에서 패턴이 내는 상방 비율 (REQ-0122).
 *
 * 왜: (종가 − 아래) ÷ (위 − 아래) 로 낸 rwUp 은 경계가 수평일 때만 맞다. 쐐기·깃발처럼 경계가 기울면
 * 추세가 없어도 한쪽 선이 가격 쪽으로 다가와 통설 방향으로 치우친다. 그래서 판정의 비교 기준을
 * "같은 탐지기를, 순서 정보가 없는 시계열에 돌렸을 때의 상방 비율" 로 잡는다.
 *
 * 귀무 시계열: 각 봉의 시가·고가·저가·종가를 직전 종가 대비 로그 비율로 바꾸고, 그 봉 묶음의 순서를
 * 시드 고정으로 섞어 다시 누적한다. 봉 모양과 수익률 분포(두꺼운 꼬리, 평균 수익률)는 그대로고
 * 순서에 든 것 — 추세의 지속, 변동성 군집 — 은 사라진다.
 *
 * 실행: node re_sys/patterns/null.mjs   (캔들이 갱신되면 이것부터, 그다음 run.mjs)
 * 출력: re_sys/patterns/null-rates.json — 시드 고정이라 같은 캔들이면 같은 결과.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PATTERNS } from "./detect.mjs";
import { buildCases, summarize } from "./outcome.mjs";
import { P } from "./params.mjs";
import { rng } from "./synth.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const NULL_FILE = join(HERE, "null-rates.json");
const CONTEXTS = ["after-drop", "after-rally", "neutral", "all"];
/** 자기 검증용 시드 — 모의(NULL_SEED + 시간대·회차)와 겹치지 않는다. */
const CHECK_SEED = 987_654_321;

/** 봉 순서를 섞은 캔들. 첫 봉은 그대로 두고(기준 종가), 나머지 봉의 직전 종가 대비 로그 비율을 섞는다. */
export function shuffledCandles(c, seed) {
  const N = c.length;
  const rel = new Array(N - 1);
  for (let i = 1; i < N; i++) {
    const pc = c[i - 1].c;
    rel[i - 1] = [Math.log(c[i].o / pc), Math.log(c[i].h / pc), Math.log(c[i].l / pc), Math.log(c[i].c / pc)];
  }
  const rand = rng(seed);
  for (let i = rel.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = rel[i];
    rel[i] = rel[j];
    rel[j] = tmp;
  }
  const out = [c[0]];
  let logC = Math.log(c[0].c);
  for (let i = 1; i < N; i++) {
    const [o, h, l, cl] = rel[i - 1];
    out.push({ t: c[i].t, o: Math.exp(logC + o), h: Math.exp(logC + h), l: Math.exp(logC + l), c: Math.exp(logC + cl), v: c[i].v });
    logC += cl;
  }
  return out;
}

/** 섞은 시계열 reps 벌에서 패턴 × 맥락별 결판 수·상방 수와 돌파 뒤 목표 도달·실패 수. */
export function nullRates(c, tf, reps, seed) {
  const rates = {};
  for (const p of PATTERNS) {
    rates[p] = {};
    for (const ctx of CONTEXTS) rates[p][ctx] = { resolved: 0, up: 0, upTarget: 0, upFailed: 0, downTarget: 0, downFailed: 0 };
  }
  for (let r = 0; r < reps; r++) {
    for (const e of buildCases(shuffledCandles(c, seed + r), tf)) {
      if (e.first !== "up" && e.first !== "down") continue;
      for (const ctx of [e.context, "all"]) {
        const x = rates[e.pattern][ctx];
        x.resolved++;
        if (e.first === "up") x.up++;
        if (e.after === "target") x[e.first === "up" ? "upTarget" : "downTarget"]++;
        if (e.after === "failed") x[e.first === "up" ? "upFailed" : "downFailed"]++;
      }
    }
  }
  return rates;
}

function main() {
  const load = (tf) => JSON.parse(readFileSync(join(HERE, "..", "data", `candles-BTC-${tf}.json`), "utf8")).candles;
  const TFS = [["1D", P.NULL_REPS_1D, 1e6], ["4H", P.NULL_REPS_4H, 2e6], ["1H", P.NULL_REPS_1H, 3e6]];
  const out = {};
  const check = [];
  for (const [tf, reps, offset] of TFS) {
    const t0 = Date.now();
    const c = load(tf);
    const rates = nullRates(c, tf, reps, P.NULL_SEED + offset);
    out[tf] = { bars: c.length, to: c[c.length - 1].t, reps, rates };
    console.log(`[${tf}] ${reps}회 × ${c.length}봉 · ${((Date.now() - t0) / 1000).toFixed(1)}초`);

    // 자기 검증 — 모의에 쓰지 않은 섞은 시계열 한 벌을 실제 데이터인 척 넣는다. z 가 ±2 안이어야 정상.
    const fake = shuffledCandles(c, CHECK_SEED + offset);
    for (const s of summarize(buildCases(fake, tf), fake, tf, rates)) {
      if (s.context === "all") check.push(s);
    }
  }
  writeFileSync(NULL_FILE, JSON.stringify(out));

  const pad = (v, n) => String(v).padStart(n);
  const num = (v, d) => (v === null ? "-" : v.toFixed(d));
  console.log("\n[귀무 기준 — 패턴 × 시간대 전체 줄]");
  console.log("패턴                 tf   nullN  nullUp");
  for (const [tf] of TFS) {
    for (const p of PATTERNS) {
      const x = out[tf].rates[p].all;
      console.log(`${p.padEnd(20)} ${tf.padEnd(3)} ${pad(x.resolved, 6)}  ${pad(x.resolved ? (x.up / x.resolved).toFixed(3) : "-", 6)}`);
    }
  }
  console.log("\n[자기 검증 — 섞은 시계열 한 벌(별도 시드)을 실제인 척]");
  console.log("패턴                 tf  resolved   up  상방비율  nullUp      z");
  for (const s of check) {
    console.log(
      `${s.pattern.padEnd(20)} ${s.tf.padEnd(3)} ${pad(s.resolved, 8)} ${pad(s.up, 4)}  ${pad(s.resolved ? (s.up / s.resolved).toFixed(3) : "-", 7)}  ${pad(num(s.nullUp, 3), 6)} ${pad(num(s.zUp, 2), 6)}`,
    );
  }
  const withZ = check.filter((s) => s.zUp !== null);
  const big = withZ.filter((s) => s.resolved >= P.VERDICT_MIN_RESOLVED);
  const over = (a) => a.filter((s) => Math.abs(s.zUp) >= P.VERDICT_Z).length;
  console.log(`z 가 난 ${withZ.length}묶음 가운데 |z| ≥ 2 는 ${over(withZ)}개 · 결판 30 이상 ${big.length}묶음 가운데 ${over(big)}개`);
  console.log("저장 → re_sys/patterns/null-rates.json");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
