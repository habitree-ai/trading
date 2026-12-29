/**
 * 추세선 — 봉 인덱스 위의 직선 { i0, p0, slope } (REQ-0122).
 * 가격은 선형(로그 아님). 경계는 탐지 뒤에도 같은 기울기로 봉마다 늘려 쓴다.
 */

export const lineThrough = (a, b) => ({ i0: a.i, p0: a.p, slope: (b.p - a.p) / (b.i - a.i) });
export const horizontal = (i0, p) => ({ i0, p0: p, slope: 0 });
export const at = (ln, i) => ln.p0 + ln.slope * (i - ln.i0);

/**
 * 같은 쪽 전환점 2~3개를 지나는 선. 첫·끝 전환점을 잇고, 가운데 전환점은 tol 안에 있어야 한다.
 * @returns 선 또는 null(가운데가 선에서 벗어남)
 */
export function fitSide(pts, tol) {
  const ln = lineThrough(pts[0], pts[pts.length - 1]);
  for (let k = 1; k < pts.length - 1; k++) {
    if (Math.abs(pts[k].p - at(ln, pts[k].i)) > tol) return null;
  }
  return ln;
}

/** 선의 이동 폭 비율 → 수평/상승/하락. */
export const classifyDrift = (drift, flat) => (Math.abs(drift) <= flat ? "flat" : drift > 0 ? "up" : "down");

/**
 * [from, to] 의 종가가 전부 (아래 − tol) ~ (위 + tol) 안에 있고, 마지막 봉(to)의 종가는 두 선 사이에 있는가.
 * sgn 이 −1 이면 경계가 v 공간(부호를 뒤집은 가격)에 있다 — 종가도 뒤집어 비교한다.
 */
export function contained(c, from, to, upper, lower, tol, sgn = 1) {
  for (let j = from; j <= to; j++) {
    const v = sgn * c[j].c;
    if (v > at(upper, j) + tol || v < at(lower, j) - tol) return false;
  }
  const v = sgn * c[to].c;
  return v < at(upper, to) && v > at(lower, to);
}

// ── 거울 — 가격 부호를 뒤집어 "바닥형" 탐지 하나로 "천장형" 까지 잡는다 ──

/** 전환점을 v 공간(v = sgn·가격)으로. sgn 이 −1 이면 고점↔저점. */
export const toV = (pv, sgn) =>
  sgn === 1 ? pv : { i: pv.i, ci: pv.ci, p: -pv.p, kind: pv.kind === "high" ? "low" : "high" };

const flipKind = (k) => (k === "high" ? "low" : "high");
const flipRole = (r) => (r === "upper" ? "lower" : r === "lower" ? "upper" : r);

/** v 공간에서 만든 사례를 실제 가격으로 되돌린다. */
export function fromV(raw, sgn) {
  if (sgn === 1) return raw;
  const ln = (b) => ({ i0: b.i0, p0: -b.p0, slope: -b.slope });
  return {
    ...raw,
    upper: ln(raw.lower),
    lower: ln(raw.upper),
    lines: raw.lines.map((l) => ({ role: flipRole(l.role), i1: l.i1, p1: -l.p1, i2: l.i2, p2: -l.p2 })),
    points: raw.points.map((p) => ({ ...p, p: -p.p, kind: flipKind(p.kind) })),
  };
}
