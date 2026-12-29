/**
 * 전환점 — ATR 배수 되돌림 지그재그 (REQ-0122).
 *
 * 전환점은 극값 봉(i)과 확정 봉(ci)을 따로 든다. 극값에서 반대로 k·ATR 이상 되돌린 봉이 ci 다.
 * ci 까지의 봉만으로 결정되므로, 패턴 탐지는 "마지막 전환점의 ci" 에서만 일어난다(미래 참조 없음).
 */

/** 와일더 ATR. atr[i] 는 i 봉까지의 정보만 쓴다. 앞쪽은 그때까지의 TR 평균. */
export function atrSeries(c, len) {
  const out = new Array(c.length).fill(0);
  let sum = 0;
  for (let i = 0; i < c.length; i++) {
    const tr = i === 0
      ? c[i].h - c[i].l
      : Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c));
    if (i < len) {
      sum += tr;
      out[i] = sum / (i + 1);
    } else {
      out[i] = (out[i - 1] * (len - 1) + tr) / len;
    }
  }
  return out;
}

/**
 * @returns {{i:number, p:number, kind:"high"|"low", ci:number}[]} 고점·저점이 번갈아 나온다. ci 는 오름차순.
 */
export function zigzag(c, atr, k) {
  const pv = [];
  const N = c.length;
  if (N < 2) return pv;

  // 첫 방향 — 지금까지의 최고·최저 가운데 먼저 k·ATR 되돌려진 쪽이 첫 전환점.
  let hi = 0;
  let lo = 0;
  let dir = 0; // +1: 고점 후보를 쫓는 중(상승 다리), −1: 저점 후보
  let cand = -1;
  let i = 1;
  for (; i < N && dir === 0; i++) {
    if (c[i].h > c[hi].h) hi = i;
    if (c[i].l < c[lo].l) lo = i;
    const th = k * atr[i];
    if (lo < i && c[i].h - c[lo].l >= th) {
      pv.push({ i: lo, p: c[lo].l, kind: "low", ci: i });
      dir = 1;
      cand = extreme(c, lo + 1, i, "high");
    } else if (hi < i && c[hi].h - c[i].l >= th) {
      pv.push({ i: hi, p: c[hi].h, kind: "high", ci: i });
      dir = -1;
      cand = extreme(c, hi + 1, i, "low");
    }
  }

  for (; i < N; i++) {
    const th = k * atr[i];
    if (dir === 1) {
      // 같은 봉에서 고점 경신과 되돌림이 함께 나오면 순서를 알 수 없다 — 경신만 받는다.
      if (c[i].h > c[cand].h) cand = i;
      else if (c[cand].h - c[i].l >= th) {
        pv.push({ i: cand, p: c[cand].h, kind: "high", ci: i });
        dir = -1;
        cand = extreme(c, cand + 1, i, "low");
      }
    } else {
      if (c[i].l < c[cand].l) cand = i;
      else if (c[i].h - c[cand].l >= th) {
        pv.push({ i: cand, p: c[cand].l, kind: "low", ci: i });
        dir = 1;
        cand = extreme(c, cand + 1, i, "high");
      }
    }
  }
  return pv;
}

/** [from, to] 구간의 최고가(최저가) 봉. */
function extreme(c, from, to, kind) {
  let best = from;
  for (let j = from + 1; j <= to; j++) {
    if (kind === "high" ? c[j].h > c[best].h : c[j].l < c[best].l) best = j;
  }
  return best;
}
