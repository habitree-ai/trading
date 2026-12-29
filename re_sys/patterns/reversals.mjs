/**
 * 반전형 — 이중 바닥·천장, (역) 헤드앤숄더 (REQ-0122).
 *
 * 경계: 넥라인 쪽이 통설 방향의 돌파선, 반대 경계는 패턴의 극단(수평).
 * 천장형·역형은 가격 부호를 뒤집어 같은 규칙으로 잡는다.
 *
 * 이중 바닥(전환점 4개): 직전 고점 H0 → 바닥1 L1 → 사이 고점 Hm(넥라인, 수평) → 바닥2 L2.
 *   L2 가 확정된 봉에서 탐지. 높이 = Hm − 낮은 바닥. 패턴 시작은 L1(H0 는 직전 추세 확인용).
 * 헤드앤숄더(전환점 6개): 직전 저점 L0 → 왼쪽 어깨 → 골1 → 머리 → 골2 → 오른쪽 어깨.
 *   오른쪽 어깨가 확정된 봉에서 탐지. 넥라인 = 골1·골2 를 잇는 선. 높이 = 머리 − 머리 자리의 넥라인.
 */
import { at, contained, fromV, horizontal, lineThrough, toV } from "./lines.mjs";
import { P } from "./params.mjs";

function doubleBottom(pv, n, c, atr, sgn) {
  if (n < 3) return null;
  const [h0, l1, hm, l2] = pv.slice(n - 3, n + 1).map((x) => toV(x, sgn));
  if (l2.kind !== "low") return null;
  const d = l2.ci;
  const s = l1.i;
  const bars = d - s;
  if (bars < P.MIN_BARS || bars > P.MAX_BARS) return null;
  if (l2.i - l1.i < P.DBL_MIN_SEP) return null;

  const low = Math.min(l1.p, l2.p);
  const height = hm.p - low;
  if (Math.abs(l1.p - l2.p) > P.DBL_LEVEL_TOL * height) return null;
  if (h0.p - low < P.PRIOR_MOVE_MULT * height) return null;

  const upper = horizontal(hm.i, hm.p);
  const lower = horizontal(l1.i, low);
  if (!contained(c, s, d, upper, lower, P.CONTAIN_TOL_ATR * atr[d], sgn)) return null;

  const bottom = sgn === 1;
  return fromV(
    {
      pattern: bottom ? "double-bottom" : "double-top",
      s,
      d,
      upper,
      lower,
      height,
      lines: [
        { role: "neck", i1: hm.i, p1: hm.p, i2: d, p2: hm.p },
        { role: "lower", i1: l1.i, p1: low, i2: l2.i, p2: low },
      ],
      points: [
        { i: l1.i, p: l1.p, kind: "low", label: bottom ? "바닥1" : "천장1" },
        { i: hm.i, p: hm.p, kind: "high", label: "넥라인" },
        { i: l2.i, p: l2.p, kind: "low", label: bottom ? "바닥2" : "천장2" },
      ],
    },
    sgn,
  );
}

function headShoulders(pv, n, c, atr, sgn) {
  if (n < 5) return null;
  const [l0, ls, n1, hd, n2, rs] = pv.slice(n - 5, n + 1).map((x) => toV(x, sgn));
  if (rs.kind !== "high") return null;
  const d = rs.ci;
  const s = ls.i;
  const bars = d - s;
  if (bars < P.MIN_BARS || bars > P.MAX_BARS) return null;

  const neck = lineThrough(n1, n2);
  const height = hd.p - at(neck, hd.i);
  if (height <= 0) return null;
  if (hd.p - Math.max(ls.p, rs.p) < P.HS_HEAD_MIN * height) return null;
  if (Math.abs(ls.p - rs.p) > P.HS_SHOULDER_TOL * height) return null;
  if (Math.abs(n2.p - n1.p) > P.HS_NECK_TOL * height) return null;
  if (ls.p <= at(neck, ls.i) || rs.p <= at(neck, rs.i)) return null;
  if (hd.p - l0.p < P.PRIOR_MOVE_MULT * height) return null;

  const upper = horizontal(hd.i, hd.p);
  // 넥라인은 골1 부터만 뜻이 있다 — 그 앞(왼쪽 어깨로 오르는 구간)은 검사하지 않는다.
  if (!contained(c, n1.i, d, upper, neck, P.CONTAIN_TOL_ATR * atr[d], sgn)) return null;

  const top = sgn === 1;
  return fromV(
    {
      pattern: top ? "head-shoulders" : "inv-head-shoulders",
      s,
      d,
      upper,
      lower: neck,
      height,
      lines: [
        { role: "neck", i1: n1.i, p1: n1.p, i2: n2.i, p2: n2.p },
        { role: "upper", i1: hd.i, p1: hd.p, i2: d, p2: hd.p },
      ],
      points: [
        { i: ls.i, p: ls.p, kind: "high", label: "왼쪽 어깨" },
        { i: n1.i, p: n1.p, kind: "low", label: "골1" },
        { i: hd.i, p: hd.p, kind: "high", label: "머리" },
        { i: n2.i, p: n2.p, kind: "low", label: "골2" },
        { i: rs.i, p: rs.p, kind: "high", label: "오른쪽 어깨" },
      ],
    },
    sgn,
  );
}

export const detectDoubleBottom = (pv, n, c, atr) => doubleBottom(pv, n, c, atr, 1);
export const detectDoubleTop = (pv, n, c, atr) => doubleBottom(pv, n, c, atr, -1);
export const detectHeadShoulders = (pv, n, c, atr) => headShoulders(pv, n, c, atr, 1);
export const detectInvHeadShoulders = (pv, n, c, atr) => headShoulders(pv, n, c, atr, -1);
