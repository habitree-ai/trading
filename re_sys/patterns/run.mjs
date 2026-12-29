/**
 * 차트 패턴 라이브러리 — BTC 캔들에서 12종을 찾아 스냅샷을 만든다 (REQ-0122).
 *
 * 전환점(ATR 지그재그) → 추세선 → 패턴 판정 → 결판·돌파 뒤·기준선 집계.
 * 규칙은 각 모듈 머리말, 상수는 params.mjs.
 *
 * 실행: node re_sys/fetch.mjs && node re_sys/patterns/null.mjs && node re_sys/patterns/run.mjs
 *   (null.mjs 는 판정의 비교 기준인 귀무 상방 비율을 만든다 — 캔들이 바뀌면 둘 다 다시 돌린다)
 * 테스트: node --test "re_sys/patterns/*.test.mjs"
 * 출력:
 *   src/data/patterns.json            PatternsData (src/lib/patterns.ts). 사례·집계 모두 1D·4H·1H.
 *   public/patterns/candles-{1D,4H}.json   [[t(초), o, h, l, c], ...] — 화면 차트가 사례 구간을 잘라 쓴다.
 *   public/patterns/candles-1H-{YYYY}.json 1H 는 UTC 연도별로 나눈다(한 파일이면 너무 크다).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NULL_FILE } from "./null.mjs";
import { buildCases, summarize } from "./outcome.mjs";
import { paramsForJson, ZZ_KS } from "./params.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const OUT = join(ROOT, "src", "data", "patterns.json");
const PUBLIC = join(ROOT, "public", "patterns");

const load = (tf) => JSON.parse(readFileSync(join(HERE, "..", "data", `candles-BTC-${tf}.json`), "utf8")).candles;
const r1 = (x) => Math.round(x * 10) / 10;

if (!existsSync(NULL_FILE)) {
  console.error("귀무 기준 파일이 없다 — 먼저 node re_sys/patterns/null.mjs 를 돌릴 것.");
  process.exit(1);
}
const nulls = JSON.parse(readFileSync(NULL_FILE, "utf8"));

const ranges = {};
const byK = {};
const summaries = [];
const cases = [];
mkdirSync(PUBLIC, { recursive: true });

for (const tf of ["1D", "4H", "1H"]) {
  const c = load(tf);
  // 귀무 기준은 같은 캔들에서 낸 것이어야 한다 — 캔들이 갱신됐으면 다시 만든다.
  if (nulls[tf]?.bars !== c.length || nulls[tf]?.to !== c[c.length - 1].t) {
    console.error(`[${tf}] 귀무 기준이 지금 캔들과 다르다 — node re_sys/patterns/null.mjs 를 다시 돌릴 것.`);
    process.exit(1);
  }
  const found = buildCases(c, tf);
  ranges[tf] = { from: c[0].t, to: c[c.length - 1].t, bars: c.length };
  summaries.push(...summarize(found, c, tf, nulls[tf].rates));
  cases.push(...found);
  const rows = c.map((k) => [k.t / 1000, r1(k.o), r1(k.h), r1(k.l), r1(k.c)]);
  if (tf === "1H") {
    const byYear = new Map();
    for (const row of rows) {
      const y = new Date(row[0] * 1000).getUTCFullYear();
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(row);
    }
    for (const [y, part] of byYear) writeFileSync(join(PUBLIC, `candles-1H-${y}.json`), JSON.stringify(part));
  } else {
    writeFileSync(join(PUBLIC, `candles-${tf}.json`), JSON.stringify(rows));
  }
  byK[tf] = ZZ_KS.map((k) => found.filter((e) => e.k === k).length);
}

mkdirSync(dirname(OUT), { recursive: true });
const json = JSON.stringify({ generatedAt: Date.now(), ranges, params: paramsForJson(), summaries, cases });
writeFileSync(OUT, json);

const pad = (v, n) => String(v).padStart(n);
const num = (v, d) => (v === null ? "-" : v.toFixed(d));
console.log("패턴                 tf   total resolved   up  down  exp open  상방비율   rwUp nullUp  nullN      z  verdict");
for (const s of summaries.filter((x) => x.context === "all")) {
  console.log(
    `${s.pattern.padEnd(20)} ${s.tf.padEnd(3)} ${pad(s.total, 6)} ${pad(s.resolved, 8)} ${pad(s.up, 4)} ${pad(s.down, 5)} ${pad(s.expired, 4)} ${pad(s.open, 4)}  ${pad(s.resolved ? (s.up / s.resolved).toFixed(3) : "-", 7)} ${pad(num(s.rwUp, 3), 6)} ${pad(num(s.nullUp, 3), 6)} ${pad(s.nullN ?? "-", 6)} ${pad(num(s.zUp, 2), 6)}  ${s.verdict}`,
  );
}
for (const tf of Object.keys(byK)) {
  console.log(`[${tf}] 민감도별 사례 — ${ZZ_KS.map((k, i) => `K ${k}: ${byK[tf][i]}`).join(" · ")} · 합 ${byK[tf].reduce((a, b) => a + b, 0)}`);
}
console.log(`저장 → src/data/patterns.json (${(Buffer.byteLength(json) / 1024).toFixed(0)} KB, 사례 ${cases.length}) · public/patterns/candles-{1D,4H,1H-연도}.json`);
