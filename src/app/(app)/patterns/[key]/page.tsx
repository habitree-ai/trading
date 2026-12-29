import Link from "next/link";
import { notFound } from "next/navigation";

import { PatternCaseList } from "@/app/(app)/patterns/pattern-cases";
import { SUMMARY_HEADS, SummaryCells, SummaryNotes } from "@/app/(app)/patterns/summary-cells";
import { PatternDiagram } from "@/components/pattern-diagram";
import raw from "@/data/patterns.json";
import { dateTime } from "@/lib/format";
import { COMMON_RULES, PATTERN_DOCS, PATTERN_TFS, expectedClass, expectedLabel } from "@/lib/pattern-docs";
import {
  CONTEXT_LABEL,
  PATTERN_EXPECTED,
  PATTERN_LABEL,
  PATTERN_ORDER,
  PATTERN_TF_LABEL,
  type PatternKey,
  type PatternsData,
  type PatternSummary,
} from "@/lib/patterns";

const DATA = raw as unknown as PatternsData;
const iso = (ms: number) => new Date(ms).toISOString();

const CONTEXTS: PatternSummary["context"][] = ["all", "after-drop", "after-rally", "neutral"];
/*
 * 시간대마다 클라이언트로 내려보내는 사례 수의 상한 — 사례 하나에 선·전환점이 실려 있어
 * 수백 건이면 props 가 수백 KB 가 된다. 최근 것부터 자른다.
 */
const MAX_CASES = 200;

function isPatternKey(key: string): key is PatternKey {
  return (PATTERN_ORDER as string[]).includes(key);
}

/**
 * 패턴 상세 — 도식·설명·탐지 규칙·집계(시간대 × 맥락)·사례 차트 (REQ-0122).
 * 숫자는 스냅샷 그대로다. 규칙의 구체 상수는 스냅샷의 `params` 를 그대로 나열한다.
 */
export default async function PatternDetailPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!isPatternKey(key)) notFound();

  const doc = PATTERN_DOCS[key];
  const expected = PATTERN_EXPECTED[key];
  const summaries = PATTERN_TFS.flatMap((tf) =>
    CONTEXTS.flatMap((ctx) => DATA.summaries.filter((s) => s.pattern === key && s.tf === tf && s.context === ctx)),
  );
  const cases = DATA.cases.filter((c) => c.pattern === key);
  const paramRows = Object.entries(DATA.params);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          {PATTERN_LABEL[key]}{" "}
          <span className="text-sm font-normal text-dim">
            통설 <span className={`font-medium ${expectedClass(expected)}`}>{expectedLabel(expected)}</span>
          </span>
        </h1>
        <p className="mt-1 text-sm">
          <Link href="/patterns" className="text-accent hover:underline">
            ← 패턴 라이브러리로
          </Link>
          {DATA.generatedAt > 0 ? <span className="text-dim"> · 스냅샷 {dateTime(iso(DATA.generatedAt))}</span> : null}
        </p>
      </div>

      <section className="grid gap-4 rounded-xl border border-border bg-surface p-4 md:grid-cols-[minmax(0,22rem)_1fr]">
        <PatternDiagram pattern={key} />
        <dl className="flex flex-col gap-3 text-sm leading-relaxed">
          <div>
            <dt className="text-xs text-dim">모양</dt>
            <dd className="mt-0.5">{doc.shape}</dd>
          </div>
          <div>
            <dt className="text-xs text-dim">통설</dt>
            <dd className="mt-0.5">{doc.lore}</dd>
          </div>
          <div>
            <dt className="text-xs text-dim">이 화면이 잡는 기준</dt>
            <dd className="mt-0.5">{doc.rule}</dd>
          </div>
          <p className="text-xs text-dim">
            도식은 이상형이다. 실제 사례는 아래 「차트」에서 엔진이 그은 선 그대로 본다. 통설은 교과서의 주장이고,
            맞았는지는 집계 표의 「통설 적중」과 「판정」이 말한다.
          </p>
        </dl>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">
          집계 <span className="text-dim">시간대 × 맥락</span>
        </h2>
        {summaries.length > 0 ? (
          <>
            <div className="scroll-x mt-3">
              <table className="w-full min-w-[88rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-dim">
                    <th className="py-1 text-left font-medium">시간대</th>
                    <th className="py-1 text-left font-medium">맥락</th>
                    {SUMMARY_HEADS.map((h) => (
                      <th key={h} className="py-1 text-right font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((s) => (
                    <tr key={`${s.tf}-${s.context}`} className="border-b border-border/60">
                      <td className="py-1.5 font-medium">{s.context === "all" ? PATTERN_TF_LABEL[s.tf] : null}</td>
                      <td className={`py-1.5 ${s.context === "all" ? "" : "text-dim"}`}>{CONTEXT_LABEL[s.context]}</td>
                      <SummaryCells s={s} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <SummaryNotes />
          </>
        ) : (
          <p className="mt-3 text-sm text-dim">스냅샷이 없거나 이 패턴의 집계가 없습니다.</p>
        )}
      </section>

      {PATTERN_TFS.map((tf) => {
        const all = cases.filter((c) => c.tf === tf).sort((a, b) => b.tDetect - a.tDetect);
        const rows = all.slice(0, MAX_CASES);
        return (
          <section key={tf} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-medium">
              {PATTERN_TF_LABEL[tf]} 사례{" "}
              <span className="text-dim">{all.length}건 · 최근순 · 「차트」를 누르면 펼쳐진다</span>
            </h2>
            <p className="mt-1 text-xs text-dim">K = 전환점 민감도(ATR 배수). 작을수록 작은 구조.</p>
            <div className="mt-3">
              {rows.length > 0 ? (
                <PatternCaseList cases={rows} />
              ) : (
                <p className="text-sm text-dim">이 시간대에서 잡힌 사례가 없습니다.</p>
              )}
            </div>
            {all.length > rows.length ? (
              <p className="mt-3 text-xs text-dim">
                최근 {MAX_CASES}건만 표시 — 전체 {all.length}건은 위 집계 표에 들어 있다.
              </p>
            ) : null}
          </section>
        );
      })}

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">탐지 규칙과 한계</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
          {COMMON_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li className="text-dim">
            맥락 — 패턴이 시작되기 전의 흐름(하락 뒤·상승 뒤·횡보 중). 같은 모양도 어디서 나왔느냐로 갈라 본다.
          </li>
          <li className="text-dim">
            갱신 — <code>node re_sys/fetch.mjs → node re_sys/patterns/null.mjs → node re_sys/patterns/run.mjs</code> 를 돌리고 배포해야 바뀐다. 자동으로 갱신되지 않는다.
          </li>
        </ul>
        <h3 className="mt-4 text-xs font-medium text-dim">규칙 상수 (엔진이 쓴 값 그대로 · 모든 패턴 공통)</h3>
        {paramRows.length > 0 ? (
          <div className="scroll-x mt-2">
            <table className="w-full max-w-md text-sm">
              <tbody>
                {paramRows.map(([name, value]) => (
                  <tr key={name} className="border-b border-border/60">
                    <td className="py-1 font-mono text-xs text-dim">{name}</td>
                    <td className="tnum py-1 text-right">{String(value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-dim">스냅샷이 없어 상수를 보여 줄 수 없습니다.</p>
        )}
      </section>
    </div>
  );
}
