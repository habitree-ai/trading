import { describe, expect, it } from 'vitest';

import { AREAS, areaOf, isLinkActive, tabsOf } from '@/lib/nav';

/** 링크 주소에서 쿼리를 뗀 경로 — `usePathname()` 이 돌려주는 값과 같은 모양. */
const pathOf = (href: string) => new URL(href, 'http://localhost').pathname;

describe('영역 안의 링크는 눌러도 그 영역에 머문다', () => {
  for (const area of AREAS) {
    for (const link of area.links) {
      it(`${area.label} › ${link.label}`, () => {
        expect(areaOf(pathOf(link.href))).toBe(area.key);
      });
    }
  }
});

describe('현재 포지션 화면 (REQ-0107)', () => {
  const manual = AREAS.find((a) => a.key === 'manual')!;
  const link = manual.links.find((l) => l.label === '현재 포지션')!;

  it('수동매매 사이드바에서 그 화면을 열면 「현재 포지션」 줄이 켜진다', () => {
    expect(isLinkActive(pathOf(link.href), link.href, manual)).toBe(true);
  });

  it('수동매매 영역을 누르면 현재 포지션이 먼저 열리고, 메뉴 맨 위도 현재 포지션이다 (REQ-0111)', () => {
    expect(manual.home).toBe('/position');
    expect(manual.links[0].href).toBe('/position');
  });

  it('과거데이터 분석은 그대로 차트·자료 영역이다', () => {
    expect(areaOf('/kelly')).toBe('lab');
  });
});

describe('묶인 화면 (REQ-0121)', () => {
  const manual = AREAS.find((a) => a.key === 'manual')!;
  const lab = AREAS.find((a) => a.key === 'lab')!;

  it('묶음의 모든 탭은 그 영역에 머물고, 사이드바는 묶음 줄 하나만 켠다', () => {
    for (const area of AREAS) {
      for (const link of area.links) {
        for (const tab of link.tabs ?? []) {
          expect(areaOf(tab.href)).toBe(area.key);
          expect(isLinkActive(tab.href, link.href, area)).toBe(true);
          expect(area.links.filter((l) => isLinkActive(tab.href, l.href, area))).toHaveLength(1);
        }
      }
    }
  });

  it('묶음의 첫 탭 주소가 그 줄의 주소다', () => {
    for (const area of AREAS) {
      for (const link of area.links) {
        if (link.tabs) expect(link.tabs[0].href).toBe(link.href);
      }
    }
  });

  it('오답노트를 열면 복기 탭 다섯 개가 나오고, 묶이지 않은 화면에는 탭이 없다', () => {
    expect(tabsOf('/mistakes', manual)?.map((t) => t.href)).toEqual([
      '/review', '/ai-review', '/mistakes', '/principles', '/goals',
    ]);
    expect(tabsOf('/position', manual)).toBeNull();
    expect(tabsOf('/diagnosis', lab)?.map((t) => t.label)).toEqual(['과거데이터 분석', '매매 진단', '자료실']);
  });

  it('기록 추가는 메뉴에 없지만 열면 거래 목록 줄이 켜진다', () => {
    expect(manual.links.some((l) => l.href === '/trades/new')).toBe(false);
    expect(isLinkActive('/trades/new', '/trades', manual)).toBe(true);
  });
});
