"use client";

import Link from "next/link";
import { Fragment, useState } from "react";

import { PatternCaseChart } from "@/components/pattern-case-chart";
import { DASH, dateTime, num, pct, pnlClass, signedPct } from "@/lib/format";
import { CASE_AFTER_LABEL, CASE_FIRST_CLASS, CASE_FIRST_LABEL, verdictTone } from "@/lib/pattern-docs";
import {
  CONTEXT_LABEL,
  PATTERN_LABEL,
  PATTERN_TF_LABEL,
  VERDICT_LABEL,
  type PatternCase,
  type PatternSummary,
} from "@/lib/patterns";
import { TONE_CLASS } from "@/lib/verdict";

const iso = (ms: number) => new Date(ms).toISOString();
const ratio = (a: number, b: number) => (b > 0 ? pct(a / b, 0) : DASH);

const CHART_BUTTON = "rounded border border-border px-2 py-0.5 text-xs text-dim hover:border-accent hover:text-accent";

/** 한 번에 그리는 줄 수 — 시간대마다 사례가 수백 건이 될 수 있어 나머지는 눌러서 편다. */
const PAGE = 30;

/** 크기 — 사례를 찾은 전환점 민감도. 옛 스냅샷에는 없다. */
const sizeLabel = (k: number | undefined) => (typeof k === "number" ? `K ${k}` : DASH);

/**
 * 사례 표 — 「차트」를 누르면 그 줄 아래에 추세선 차트를 편다 (REQ-0122).
 * 한 번에 하나만 편다. 여러 차트를 동시에 그리면 스크롤이 버벅인다.
 */
export function PatternCaseList({ cases }: { cases: PatternCase[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // 최근 사례가 위로 — 지금과 가까운 장부터 본다.
  const rows = [...cases].sort((a, b) => b.tDetect - a.tDetect);
  const shown = rows.slice(0, limit);

  return (
    <div>
      <div className="scroll-x">
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-dim">
              <th className="py-1 text-left font-medium">탐지 시각</th>
              <th className="py-1 text-left font-medium">맥락</th>
              <th className="py-1 text-right font-medium">크기</th>
              <th className="py-1 text-right font-medium">길이</th>
              <th className="py-1 text-right font-medium">경계 안 위치</th>
              <th className="py-1 text-right font-medium">먼저 난 쪽</th>
              <th className="py-1 text-right font-medium">돌파 뒤</th>
              <th className="py-1 text-right font-medium">길이만큼 뒤</th>
              <th className="py-1 text-right font-medium">길이 2배 뒤</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const isOpen = open === c.id;
              return (
                <Fragment key={c.id}>
                  <tr className="border-b border-border/60">
                    <td className="tnum py-1.5">{dateTime(iso(c.tDetect))}</td>
                    <td className="py-1.5 text-dim">{CONTEXT_LABEL[c.context]}</td>
                    <td className="tnum py-1.5 text-right text-dim">{sizeLabel(c.k)}</td>
                    <td className="tnum py-1.5 text-right text-dim">{c.bars}봉</td>
                    <td className="tnum py-1.5 text-right text-dim">{pct(c.rwUp, 0)}</td>
                    <td className={`tnum py-1.5 text-right font-medium ${CASE_FIRST_CLASS[c.first]}`}>
                      {CASE_FIRST_LABEL[c.first]}
                      {c.barsToBreak !== null ? <span className="font-normal text-dim"> {c.barsToBreak}봉</span> : null}
                    </td>
                    <td className="py-1.5 text-right">{c.after ? CASE_AFTER_LABEL[c.after] : DASH}</td>
                    <td className={`tnum py-1.5 text-right ${pnlClass(c.fwd1)}`}>{signedPct(c.fwd1)}</td>
                    <td className={`tnum py-1.5 text-right ${pnlClass(c.fwd2)}`}>{signedPct(c.fwd2)}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : c.id)}
                        aria-expanded={isOpen}
                        className={CHART_BUTTON}
                      >
                        {isOpen ? "닫기" : "차트"}
                      </button>
                    </td>
                  </tr>
                  {isOpen ? (
                    <tr className="border-b border-border/60">
                      <td colSpan={10} className="py-3">
                        <PatternCaseChart key={c.id} c={c} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > limit ? (
        <button type="button" onClick={() => setLimit(rows.length)} className={`mt-3 ${CHART_BUTTON}`}>
          나머지 {rows.length - limit}건 보기
        </button>
      ) : null}
    </div>
  );
}

/** 진행 중인 사례 하나와, 견줄 과거 집계(같은 패턴·시간대·맥락 — 없으면 맥락을 합친 줄, 그것도 없으면 null) */
export interface OpenCaseItem {
  c: PatternCase;
  s: PatternSummary | null;
}

/**
 * 지금 진행 중 — 아직 결판이 안 난 패턴과 그 묶음의 과거 성적을 한 줄에 놓는다.
 * 경계 값은 탐지 봉 기준이다(선이 기울어 있으면 시간이 갈수록 달라진다 — 차트의 점선을 볼 것).
 */
export function OpenCaseList({ items }: { items: OpenCaseItem[] }) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="scroll-x">
      <table className="w-full min-w-[64rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-dim">
            <th className="py-1 text-left font-medium">패턴</th>
            <th className="py-1 text-left font-medium">시간대</th>
            <th className="py-1 text-left font-medium">맥락</th>
            <th className="py-1 text-right font-medium">크기</th>
            <th className="py-1 pl-3 text-left font-medium">탐지 시각</th>
            <th className="py-1 text-right font-medium">위 경계</th>
            <th className="py-1 text-right font-medium">아래 경계</th>
            <th className="py-1 text-right font-medium">경계 안 위치</th>
            <th className="py-1 text-right font-medium">과거 결판</th>
            <th className="py-1 text-right font-medium">과거 상방 (기대)</th>
            <th className="py-1 text-right font-medium">판정</th>
            <th className="py-1" />
          </tr>
        </thead>
        <tbody>
          {items.map(({ c, s }) => {
            const isOpen = open === c.id;
            return (
              <Fragment key={c.id}>
                <tr className="border-b border-border/60">
                  <td className="py-1.5 font-medium">
                    <Link href={`/patterns/${c.pattern}`} className="hover:text-accent hover:underline">
                      {PATTERN_LABEL[c.pattern]}
                    </Link>
                  </td>
                  <td className="py-1.5">{PATTERN_TF_LABEL[c.tf]}</td>
                  <td className="py-1.5 text-dim">{CONTEXT_LABEL[c.context]}</td>
                  <td className="tnum py-1.5 text-right text-dim">{sizeLabel(c.k)}</td>
                  <td className="tnum py-1.5 pl-3">{dateTime(iso(c.tDetect))}</td>
                  <td className="tnum py-1.5 text-right">{num(c.upperAtDetect, 0)}</td>
                  <td className="tnum py-1.5 text-right">{num(c.lowerAtDetect, 0)}</td>
                  <td className="tnum py-1.5 text-right">{pct(c.rwUp, 0)}</td>
                  <td className="tnum py-1.5 text-right">
                    {s ? (
                      <>
                        {s.resolved}건 <span className="text-dim">({CONTEXT_LABEL[s.context]})</span>
                      </>
                    ) : (
                      DASH
                    )}
                  </td>
                  <td className="tnum py-1.5 text-right">
                    {s ? (
                      <>
                        {ratio(s.up, s.resolved)} <span className="text-dim">({pct(s.nullUp, 0)})</span>
                      </>
                    ) : (
                      DASH
                    )}
                  </td>
                  <td className={`py-1.5 text-right text-xs font-medium ${s ? TONE_CLASS[verdictTone(s.verdict)] : "text-dim"}`}>
                    {s ? VERDICT_LABEL[s.verdict] : DASH}
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : c.id)}
                      aria-expanded={isOpen}
                      className={CHART_BUTTON}
                    >
                      {isOpen ? "닫기" : "차트"}
                    </button>
                  </td>
                </tr>
                {isOpen ? (
                  <tr className="border-b border-border/60">
                    <td colSpan={12} className="py-3">
                      <PatternCaseChart key={c.id} c={c} />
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
