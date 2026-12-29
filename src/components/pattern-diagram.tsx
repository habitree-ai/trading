import { PATTERN_EXPECTED, PATTERN_LABEL, type PatternDirection, type PatternKey } from "@/lib/patterns";

/**
 * 패턴 도식 — 교본에 실리는 이상형 그림 (REQ-0122).
 *
 * 실제 데이터가 아니라 모양을 알아보기 위한 그림이다. 가격 지그재그 + 추세선/넥라인 + 통설의 돌파 화살표.
 * 좌표는 120×72 고정이고 y 는 아래로 자란다(SVG). 색은 테마 토큰(CSS 변수)이라 라이트·다크 모두에서 보인다.
 */

type Pt = [number, number];

interface Shape {
  /** 가격 경로 */
  price: Pt[];
  lines: { role: "upper" | "lower" | "neck" | "pole"; a: Pt; b: Pt }[];
  arrows: { from: Pt; to: Pt; dir: PatternDirection }[];
}

const W = 120;
const H = 72;

/** 위아래를 뒤집는다 — 하락형은 상승형의 거울상이다. 위·아래 선의 역할과 화살표 방향도 같이 바뀐다. */
function flip(s: Shape): Shape {
  const f = ([x, y]: Pt): Pt => [x, H - y];
  return {
    price: s.price.map(f),
    lines: s.lines.map((l) => ({
      role: l.role === "upper" ? "lower" : l.role === "lower" ? "upper" : l.role,
      a: f(l.a),
      b: f(l.b),
    })),
    arrows: s.arrows.map((a) => ({ from: f(a.from), to: f(a.to), dir: a.dir === "up" ? "down" : "up" })),
  };
}

/** 방향을 정해 두지 않는 패턴 — 오른쪽 끝에서 위·아래 두 갈래 */
const BOTH_WAYS: Shape["arrows"] = [
  { from: [102, 32], to: [113, 17], dir: "up" },
  { from: [102, 40], to: [113, 55], dir: "down" },
];

const ASC_TRIANGLE: Shape = {
  price: [
    [4, 50],
    [20, 18],
    [32, 52.3],
    [48, 18],
    [60, 40.3],
    [74, 18],
    [84, 30],
    [94, 18],
    [100, 12],
  ],
  lines: [
    { role: "upper", a: [14, 18], b: [98, 18] },
    { role: "lower", a: [14, 60], b: [98, 24] },
  ],
  arrows: [{ from: [103, 13], to: [114, 3], dir: "up" }],
};

const RISING_WEDGE: Shape = {
  price: [
    [4, 68],
    [14, 62],
    [26, 30.6],
    [40, 47.8],
    [54, 22.6],
    [66, 33.5],
    [78, 15.7],
    [88, 21.5],
    [94, 11.1],
    [101, 30],
  ],
  lines: [
    { role: "upper", a: [14, 34], b: [100, 9.4] },
    { role: "lower", a: [14, 62], b: [100, 14.9] },
  ],
  arrows: [{ from: [103, 33], to: [114, 52], dir: "down" }],
};

const BULL_FLAG: Shape = {
  price: [
    [8, 66],
    [38, 14],
    [48, 30.6],
    [58, 19.2],
    [68, 35.8],
    [78, 24.4],
    [86, 40.5],
    [96, 21],
  ],
  lines: [
    { role: "pole", a: [8, 66], b: [38, 14] },
    { role: "upper", a: [38, 14], b: [98, 29.6] },
    { role: "lower", a: [44, 29.6], b: [98, 43.6] },
  ],
  arrows: [{ from: [99, 18], to: [111, 4], dir: "up" }],
};

const DOUBLE_BOTTOM: Shape = {
  price: [
    [6, 10],
    [32, 56],
    [51, 28],
    [70, 56],
    [88, 28],
    [96, 17],
  ],
  lines: [
    { role: "neck", a: [26, 28], b: [108, 28] },
    { role: "lower", a: [24, 56], b: [78, 56] },
  ],
  arrows: [{ from: [99, 14], to: [111, 3], dir: "up" }],
};

const INV_HEAD_SHOULDERS: Shape = {
  price: [
    [4, 12],
    [20, 44],
    [33, 26],
    [51, 62],
    [69, 26],
    [82, 44],
    [94, 26],
    [101, 15],
  ],
  lines: [{ role: "neck", a: [26, 26], b: [108, 26] }],
  arrows: [{ from: [103, 13], to: [114, 3], dir: "up" }],
};

const SHAPES: Record<PatternKey, Shape> = {
  "sym-triangle": {
    price: [
      [4, 42],
      [18, 13.1],
      [32, 55.6],
      [48, 21.1],
      [62, 48.3],
      [76, 28.6],
      [86, 42.4],
      [94, 34],
    ],
    lines: [
      { role: "upper", a: [14, 12], b: [98, 34.5] },
      { role: "lower", a: [14, 60], b: [98, 39.5] },
    ],
    arrows: BOTH_WAYS,
  },
  "asc-triangle": ASC_TRIANGLE,
  "desc-triangle": flip(ASC_TRIANGLE),
  "rising-wedge": RISING_WEDGE,
  "falling-wedge": flip(RISING_WEDGE),
  "bull-flag": BULL_FLAG,
  "bear-flag": flip(BULL_FLAG),
  rectangle: {
    price: [
      [4, 36],
      [16, 20],
      [28, 52],
      [42, 20],
      [56, 52],
      [70, 20],
      [84, 52],
      [96, 30],
    ],
    lines: [
      { role: "upper", a: [10, 20], b: [100, 20] },
      { role: "lower", a: [10, 52], b: [100, 52] },
    ],
    arrows: BOTH_WAYS,
  },
  "double-bottom": DOUBLE_BOTTOM,
  "double-top": flip(DOUBLE_BOTTOM),
  "inv-head-shoulders": INV_HEAD_SHOULDERS,
  "head-shoulders": flip(INV_HEAD_SHOULDERS),
};

/** 선 역할별 색 — 사례 차트(pattern-case-chart)와 같은 뜻: 위 주황, 아래 파랑, 넥라인 보라, 깃대 회색 */
const ROLE_STROKE: Record<Shape["lines"][number]["role"], string> = {
  upper: "var(--beta)",
  lower: "var(--accent)",
  neck: "var(--alpha)",
  pole: "var(--text-dim)",
};

/** 화살촉 — 선 끝에서 진행 방향으로 벌린 삼각형 */
function arrowHead(from: Pt, to: Pt, size = 5): string {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const bx = to[0] - ux * size;
  const by = to[1] - uy * size;
  const half = size * 0.5;
  const pts: Pt[] = [to, [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]];
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

export function PatternDiagram({ pattern, className = "" }: { pattern: PatternKey; className?: string }) {
  const shape = SHAPES[pattern];
  const expected = PATTERN_EXPECTED[pattern];
  // 통설에 방향이 없으면 두 화살표 모두 흐리게 — 색으로 한쪽을 편들지 않는다.
  const arrowColor = (dir: PatternDirection) =>
    expected === null ? "var(--text-dim)" : dir === "up" ? "var(--profit)" : "var(--loss)";

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${PATTERN_LABEL[pattern]} 도식`}
      className={`block h-auto w-full text-text ${className}`}
      fill="none"
    >
      {shape.lines.map((l, i) =>
        l.role === "pole" ? (
          // 깃대는 가격 경로와 겹친다 — 굵고 옅게 깔아 「여기가 깃대」임만 알린다.
          <line
            key={i}
            x1={l.a[0]}
            y1={l.a[1]}
            x2={l.b[0]}
            y2={l.b[1]}
            style={{ stroke: ROLE_STROKE.pole }}
            strokeWidth={5}
            strokeOpacity={0.3}
            strokeLinecap="round"
          />
        ) : (
          <line
            key={i}
            x1={l.a[0]}
            y1={l.a[1]}
            x2={l.b[0]}
            y2={l.b[1]}
            style={{ stroke: ROLE_STROKE[l.role] }}
            strokeWidth={1.4}
            strokeDasharray={l.role === "neck" ? "4 2.5" : undefined}
            strokeLinecap="round"
          />
        ),
      )}
      <polyline
        points={shape.price.map(([x, y]) => `${x},${y}`).join(" ")}
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {shape.arrows.map((a, i) => (
        <g key={i} strokeOpacity={expected === null ? 0.8 : 1} fillOpacity={expected === null ? 0.8 : 1}>
          <line
            x1={a.from[0]}
            y1={a.from[1]}
            x2={a.to[0]}
            y2={a.to[1]}
            style={{ stroke: arrowColor(a.dir) }}
            strokeWidth={1.6}
            strokeDasharray="3 2"
          />
          <polygon points={arrowHead(a.from, a.to)} style={{ fill: arrowColor(a.dir) }} />
        </g>
      ))}
    </svg>
  );
}
