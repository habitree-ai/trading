/**
 * 깃발 — 급한 추세(깃대) 뒤의 짧은 역방향 평행 채널 (REQ-0122).
 *
 * 상승 깃발(전환점 4개): 저점 P0 → 고점 H1 (깃대) → 저점 L1 → 낮아진 고점 H2.
 *   위 선 = H1·H2 를 잇는 선(내려간다), 아래 선 = L1 을 지나는 평행선.
 *   H2 가 확정된 봉에서 탐지한다. 하락 깃발은 가격 부호를 뒤집어 같은 규칙으로 잡는다.
 * 목표 계산의 높이는 깃대 크기다.
 */
import { at, contained, fromV, lineThrough, toV } from "./lines.mjs";
import { P } from "./params.mjs";

function detect(pv, n, c, atr, sgn) {
  if (n < 3) return null;
  const [p0, h1, l1, h2] = pv.slice(n - 3, n + 1).map((x) => toV(x, sgn));
  if (h2.kind !== "high") return null;
  const d = h2.ci;
  const s = p0.i;
  const bars = d - s;
  if (bars < P.MIN_BARS || bars > P.MAX_BARS) return null;
  const A = atr[d];

  const pole = h1.p - p0.p;
  const poleBars = h1.i - p0.i;
  if (pole < P.POLE_MIN_ATR * A) return null;
  if (pole / poleBars < P.POLE_MIN_SLOPE * A) return null;
  if (h2.p >= h1.p) return null;
  if (l1.p < h1.p - P.FLAG_MAX_RETRACE * pole) return null;
  if (d - h1.i > P.FLAG_MAX_LEN_RATIO * poleBars) return null;

  const upper = lineThrough(h1, h2);
  const lower = { i0: l1.i, p0: l1.p, slope: upper.slope };

  if (!contained(c, h1.i, d, upper, lower, P.CONTAIN_TOL_ATR * A, sgn)) return null;

  const bull = sgn === 1;
  return fromV(
    {
      pattern: bull ? "bull-flag" : "bear-flag",
      s,
      d,
      upper,
      lower,
      height: pole,
      lines: [
        { role: "pole", i1: p0.i, p1: p0.p, i2: h1.i, p2: h1.p },
        { role: "upper", i1: h1.i, p1: h1.p, i2: h2.i, p2: h2.p },
        { role: "lower", i1: l1.i, p1: l1.p, i2: h2.i, p2: at(lower, h2.i) },
      ],
      points: [
        { i: p0.i, p: p0.p, kind: "low", label: "깃대 시작" },
        { i: h1.i, p: h1.p, kind: "high", label: "깃대 끝" },
        { i: l1.i, p: l1.p, kind: "low", label: bull ? "저점" : "고점" },
        { i: h2.i, p: h2.p, kind: "high", label: bull ? "고점" : "저점" },
      ],
    },
    sgn,
  );
}

export const detectBullFlag = (pv, n, c, atr) => detect(pv, n, c, atr, 1);
export const detectBearFlag = (pv, n, c, atr) => detect(pv, n, c, atr, -1);
