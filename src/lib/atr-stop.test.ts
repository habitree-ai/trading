import { describe, expect, it } from 'vitest';

import { ATR_STOP_LEVELS, atrStopRows, atrStopVerdict, closedAtr } from '@/lib/atr-stop';
import type { Candle } from '@/lib/okx';

const M15 = 15 * 60_000;
const candle = (i: number, h: number, l: number, c: number): Candle => ({ t: i * M15, o: c, h, l, c, v: 1 });

describe('closedAtr — 닫힌 봉만', () => {
  // TR: 2, 3, 1 → ATR(3) = 2. 네 번째 봉(TR 3)이 닫히면 (2×2+3)/3 = 7/3
  const cs = [candle(0, 10, 8, 9), candle(1, 12, 10, 11), candle(2, 11.5, 10.5, 11), candle(3, 14, 12, 13)];

  it('진행 중인 마지막 봉은 뺀다', () => {
    expect(closedAtr(cs, '15m', 3 * M15 + 1, 3)).toBeCloseTo(2, 10);
  });

  it('마지막 봉이 닫히면 넣는다', () => {
    expect(closedAtr(cs, '15m', 4 * M15, 3)).toBeCloseTo(7 / 3, 10);
  });

  it('재료가 모자라면 null', () => {
    expect(closedAtr(cs.slice(0, 2), '15m', 10 * M15, 3)).toBeNull();
    expect(closedAtr([], '15m', 10 * M15, 3)).toBeNull();
  });
});

describe('atrStopRows — 기준가 ∓ k×ATR', () => {
  it('배수마다 롱은 아래, 숏은 위', () => {
    const rows = atrStopRows(100, 2, 0.0005);
    expect(rows.map((r) => r.k)).toEqual(ATR_STOP_LEVELS.map((l) => l.k));
    expect(rows.map((r) => r.long)).toEqual([97, 96, 94]);
    expect(rows.map((r) => r.short)).toEqual([103, 104, 106]);
    expect(rows[1].distPct).toBeCloseTo(0.04, 10);
  });

  it('수수료÷R = 왕복 수수료 ÷ 손절폭', () => {
    // 왕복 2×0.05%×100 = 0.1, 2×ATR 손절폭 4 → 2.5%
    expect(atrStopRows(100, 2, 0.0005)[1].feeShare).toBeCloseTo(0.025, 10);
    expect(atrStopRows(100, 2, null)[1].feeShare).toBeNull();
  });

  it('기준가·ATR 이 없으면 빈 배열', () => {
    expect(atrStopRows(0, 2, 0)).toEqual([]);
    expect(atrStopRows(100, 0, 0)).toEqual([]);
  });
});

describe('atrStopVerdict — 지금 손절이 몇 ×ATR 인가', () => {
  it('1.5× 미만은 잡음 안쪽', () => {
    const v = atrStopVerdict('long', 100, 98, 2);
    expect(v?.multiple).toBeCloseTo(1, 10);
    expect(v?.tone).toBe('bad');
  });

  it('1.5×~3× 는 기준 범위', () => {
    expect(atrStopVerdict('long', 100, 97, 2)?.tone).toBe('ok');
    expect(atrStopVerdict('short', 100, 106, 2)?.tone).toBe('ok');
  });

  it('3× 초과는 넓음', () => {
    expect(atrStopVerdict('short', 100, 107, 2)?.tone).toBe('wide');
  });

  it('이익 쪽으로 옮긴 손절은 좁다고 하지 않는다', () => {
    const v = atrStopVerdict('long', 100, 101, 2);
    expect(v?.multiple).toBeCloseTo(-0.5, 10);
    expect(v?.tone).toBe('ok');
  });

  it('재료가 없으면 null', () => {
    expect(atrStopVerdict('long', 100, 98, 0)).toBeNull();
  });
});
