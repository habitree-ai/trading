"use client";

import { Fragment, useState } from "react";

import { PatternChart } from "@/components/pattern-chart";
import { DASH, dateTime, num, pct, pnlClass, signedPct } from "@/lib/format";
import { AFTER_LABEL, FIRST_LABEL, type PatternEvent } from "@/lib/low-triangle";

const iso = (ms: number) => new Date(ms).toISOString();

const FIRST_CLASS: Record<PatternEvent["first"], string> = {
  up: "text-profit",
  down: "text-loss",
  open: "text-dim",
};

/**
 * 사례 표 — 캔들이 실린 사례(일봉·4시간)는 줄을 눌러 차트를 펼친다.
 * 한 번에 하나만 편다. 스무 개 차트를 동시에 그리면 스크롤이 버벅인다.
 */
export function CaseList({ events }: { events: PatternEvent[] }) {
  const [open, setOpen] = useState<number | null>(null);
  // 최근 사례가 위로 — 지금과 가까운 장부터 본다.
  const rows = [...events].sort((a, b) => b.tL - a.tL);

  return (
    <div className="scroll-x">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-dim">
            <th className="py-1 text-left font-medium">저점 시각</th>
            <th className="py-1 text-right font-medium">하락 (고점 → 저점)</th>
            <th className="py-1 text-right font-medium">상단</th>
            <th className="py-1 text-right font-medium">높아진 저점</th>
            <th className="py-1 text-right font-medium">반등/낙폭</th>
            <th className="py-1 text-right font-medium">길이</th>
            <th className="py-1 text-right font-medium">먼저 난 쪽</th>
            <th className="py-1 text-right font-medium">그 뒤</th>
            <th className="py-1 text-right font-medium">저점 재이탈</th>
            <th className="py-1 text-right font-medium">길이만큼 뒤</th>
            <th className="py-1" />
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const isOpen = open === e.tL;
            return (
              <Fragment key={e.tL}>
                <tr className="border-b border-border/60">
                  <td className="tnum py-1.5">{dateTime(iso(e.tL))}</td>
                  <td className="tnum py-1.5 text-right">
                    {num(e.H0, 0)} → {num(e.L, 0)}{" "}
                    <span className="text-loss">−{pct(e.dropPct, 0)}</span>
                  </td>
                  <td className="tnum py-1.5 text-right">{num(e.H1, 0)}</td>
                  <td className="tnum py-1.5 text-right">{num(e.L2, 0)}</td>
                  <td className="tnum py-1.5 text-right text-dim">{pct(e.reb, 0)}</td>
                  <td className="tnum py-1.5 text-right text-dim">{e.len}봉</td>
                  <td className={`tnum py-1.5 text-right font-medium ${FIRST_CLASS[e.first]}`}>
                    {FIRST_LABEL[e.first]}
                    {e.resBars !== null ? <span className="font-normal text-dim"> {e.resBars}봉</span> : null}
                  </td>
                  <td className="py-1.5 text-right">{e.after ? AFTER_LABEL[e.after] : DASH}</td>
                  <td className="py-1.5 text-right">
                    {e.newLow === null ? DASH : e.newLow ? <span className="text-loss">깸</span> : "지킴"}
                  </td>
                  <td className={`tnum py-1.5 text-right ${pnlClass(e.fwd["1"])}`}>
                    {e.fwd["1"] === null ? DASH : signedPct(e.fwd["1"])}
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    {e.candles ? (
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : e.tL)}
                        aria-expanded={isOpen}
                        className="rounded border border-border px-2 py-0.5 text-xs text-dim hover:border-accent hover:text-accent"
                      >
                        {isOpen ? "닫기" : "차트"}
                      </button>
                    ) : null}
                  </td>
                </tr>
                {isOpen ? (
                  <tr className="border-b border-border/60">
                    <td colSpan={11} className="py-3">
                      <PatternChart event={e} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
