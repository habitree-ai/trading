/**
 * 삼각 3종 · 쐐기 2종 · 박스권 — 전환점 4~7개(위·아래 각각 2점 이상)에 위·아래 선을 긋고
 * 두 선의 기울기 조합으로 가른다 (REQ-0122, 개수 범위는 REQ-0123).
 * 선은 그 쪽의 첫·끝 전환점을 잇고, 사이 전환점(3점 이상일 때)은 허용 오차 안에 있어야 한다.
 * 같은 끝 전환점에서 여러 개수가 성립하면 가장 많은 전환점을 쓴 것 하나만 낸다.
 *
 * 기울기 분류는 "패턴 구간 동안 선이 움직인 폭 ÷ 시작 폭" 으로 한다
 * (= ATR/봉 기울기 × 봉 수 ÷ ATR 단위 높이 — ATR 이 약분된다). 길이가 다른 패턴을 같은 잣대로 본다.
 *
 *   위 선   아래 선   조건      패턴
 *   하락    상승      (수렴)    대칭 삼각
 *   수평    상승      수렴      상승 삼각
 *   하락    수평      수렴      하락 삼각
 *   상승    상승      수렴      상승 쐐기
 *   하락    하락      수렴      하락 쐐기
 *   수평    수평      —         박스권
 * 한 조합은 한 패턴에만 해당한다(상호 배타). 나머지 조합(확산·평행 채널)은 버린다.
 */
import { at, classifyDrift, contained, fitSide } from "./lines.mjs";
import { P } from "./params.mjs";

const TABLE = {
  "down|up": "sym-triangle",
  "flat|up": "asc-triangle",
  "down|flat": "desc-triangle",
  "up|up": "rising-wedge",
  "down|down": "falling-wedge",
  "flat|flat": "rectangle",
};

/** n 번째 전환점이 확정된 봉에서, 마지막 7→4개 전환점 순으로 판정해 처음 성립한 것을 낸다. */
export function detectShape(pv, n, c, atr) {
  for (let m = P.SHAPE_MAX_PIVOTS; m >= P.SHAPE_MIN_PIVOTS; m--) {
    if (n < m - 1) continue;
    const raw = shapeOf(pv.slice(n - m + 1, n + 1), c, atr);
    if (raw) return raw;
  }
  return null;
}

function shapeOf(w, c, atr) {
  const last = w[w.length - 1];
  const d = last.ci;
  const s = w[0].i;
  const bars = d - s;
  if (bars < P.MIN_BARS || bars > P.MAX_BARS) return null;
  const A = atr[d];

  const highs = w.filter((x) => x.kind === "high");
  const lows = w.filter((x) => x.kind === "low");
  const upper = fitSide(highs, P.TOUCH_TOL_ATR * A);
  const lower = fitSide(lows, P.TOUCH_TOL_ATR * A);
  if (!upper || !lower) return null;

  const iE = last.i;
  const span = iE - s;
  const g0 = at(upper, s) - at(lower, s);
  const gE = at(upper, iE) - at(lower, iE);
  if (g0 <= 0 || gE <= 0) return null;

  const u = classifyDrift((upper.slope * span) / g0, P.FLAT_DRIFT);
  const l = classifyDrift((lower.slope * span) / g0, P.FLAT_DRIFT);
  const pattern = TABLE[`${u}|${l}`];
  if (!pattern) return null;
  if (pattern !== "rectangle" && gE / g0 > P.CONVERGE_MAX) return null;

  if (!contained(c, s, d, upper, lower, P.CONTAIN_TOL_ATR * A)) return null;

  const hiA = highs[0];
  const hiB = highs[highs.length - 1];
  const loA = lows[0];
  const loB = lows[lows.length - 1];
  let hN = 0;
  let lN = 0;
  return {
    pattern,
    s,
    d,
    upper,
    lower,
    height: g0,
    lines: [
      { role: "upper", i1: hiA.i, p1: hiA.p, i2: hiB.i, p2: hiB.p },
      { role: "lower", i1: loA.i, p1: loA.p, i2: loB.i, p2: loB.p },
    ],
    points: w.map((x) => ({
      i: x.i,
      p: x.p,
      kind: x.kind,
      label: x.kind === "high" ? `고점${++hN}` : `저점${++lN}`,
    })),
  };
}
