import Link from "next/link";

import { OpenCaseList, type OpenCaseItem } from "@/app/(app)/patterns/pattern-cases";
import { SUMMARY_HEADS, SummaryCells, SummaryNotes, VerdictBadge } from "@/app/(app)/patterns/summary-cells";
import { PatternDiagram } from "@/components/pattern-diagram";
import raw from "@/data/patterns.json";
import { DASH, date, dateTime, pct } from "@/lib/format";
import { PATTERN_TFS, expectedClass, expectedLabel, summaryKey } from "@/lib/pattern-docs";
import {
  PATTERN_EXPECTED,
  PATTERN_LABEL,
  PATTERN_ORDER,
  PATTERN_TF_LABEL,
  type PatternsData,
  type PatternSummary,
} from "@/lib/patterns";

const DATA = raw as unknown as PatternsData;
const iso = (ms: number) => new Date(ms).toISOString();
const ratio = (a: number, b: number) => (b > 0 ? pct(a / b, 0) : DASH);

const SUMMARY = new Map<string, PatternSummary>(DATA.summaries.map((s) => [summaryKey(s.pattern, s.tf, s.context), s]));

function CardStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="tnum mt-0.5 text-sm font-medium">
        {value}
        {sub ? <span className="block text-xs font-normal text-dim">{sub}</span> : null}
      </dd>
    </div>
  );
}

/**
 * 패턴 분석 허브 — 고전 패턴 12종의 과거 사례와 가능성 (REQ-0122).
 *
 * 스냅샷이다. 숫자는 `re_sys/patterns/run.mjs` 가 만든 JSON 그대로이고 여기서 다시 계산하지 않는다.
 * 매매 신호가 아니라 "이 모양이 과거에 어느 쪽으로 풀렸나, 그것이 우연보다 나았나"를 확인하는 자리다.
 */
export default function PatternsHubPage() {
  const hasSnapshot = DATA.generatedAt > 0;
  const ranges = PATTERN_TFS.filter((tf) => DATA.ranges[tf]?.bars > 0);

  // 지금 진행 중 — 견줄 과거 집계는 같은 맥락 줄을 먼저, 없으면 맥락을 합친 줄.
  const openItems: OpenCaseItem[] = DATA.cases
    .filter((c) => c.first === "open")
    .sort((a, b) => b.tDetect - a.tDetect)
    .map((c) => ({
      c,
      s: SUMMARY.get(summaryKey(c.pattern, c.tf, c.context)) ?? SUMMARY.get(summaryKey(c.pattern, c.tf, "all")) ?? null,
    }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">패턴 분석 — 차트 패턴 12종</h1>
        <p className="mt-1 text-sm text-dim">
          BTC 무기한(OKX)
          {ranges.map((tf) => (
            <span key={tf}>
              {" "}
              · {PATTERN_TF_LABEL[tf]} {date(iso(DATA.ranges[tf].from))} ~ {date(iso(DATA.ranges[tf].to))}
            </span>
          ))}
          {hasSnapshot ? <> · 스냅샷 {dateTime(iso(DATA.generatedAt))}</> : null}
        </p>
      </div>

      {hasSnapshot ? null : (
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <strong>아직 스냅샷이 없습니다.</strong>{" "}
          <span className="text-dim">
            패턴 엔진(<code>node re_sys/fetch.mjs → node re_sys/patterns/null.mjs → node re_sys/patterns/run.mjs</code>)을
            돌리고 배포하면 집계와 사례가 채워진다. 아래 도식과
            설명은 지금도 볼 수 있다.
          </span>
        </section>
      )}

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">읽는 법</h2>
        <p className="mt-2 text-sm leading-relaxed">
          「위로 먼저 뚫린 비율」은 그 자체로는 아무것도 말해 주지 않는다. 탐지 시점에 가격이 위 경계 가까이 있거나
          경계가 기울어 있으면 추세가 전혀 없어도 한쪽이 먼저 닿는다 — 그래서 상방 비율은 실제 봉을 순서만 섞은
          시계열에서 같은 탐지기가 낸 <strong>귀무 기대</strong>와 견주고, 수익률은
          같은 길이만큼 아무 때나 들고 있었을 때의 <strong>기준선</strong>과 견준다. 판정은 결과를 보기 전에 고정한
          규칙이다: 결판 30건 미만이면 「표본 부족」, 30건 이상이고 상방 비율이 귀무 기대에서 |z| ≥ 2 만큼 벗어났을
          때만 「우위」, 그 밖은 「우위 확인 안 됨」. 사례를 늘리려고 문턱을 낮추지 않고 탐지 범위를 넓혔다 — 시간대마다
          구조 크기 세 가지(전환점 민감도 K)를 보고, 삼각·쐐기·박스는 전환점 4~7개짜리까지 잡는다. 넓혀서 생기는
          치우침은 귀무에도 똑같이 들어가므로 판정은 공정하다.
        </p>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">
          지금 진행 중 <span className="text-dim">{openItems.length}건 · 일봉·4시간·1시간 · 「차트」를 누르면 펼쳐진다</span>
        </h2>
        <div className="mt-3">
          {openItems.length > 0 ? (
            <OpenCaseList items={openItems} />
          ) : (
            <p className="text-sm text-dim">
              {hasSnapshot ? "지금 결판을 기다리는 패턴이 없습니다." : "스냅샷이 없어 진행 중인 패턴을 알 수 없습니다."}
            </p>
          )}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium">
          패턴 12종 <span className="text-dim">숫자는 4시간 · 전체 맥락 · 카드를 누르면 규칙·집계·사례</span>
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {PATTERN_ORDER.map((key) => {
            const s = SUMMARY.get(summaryKey(key, "4H", "all"));
            const expected = PATTERN_EXPECTED[key];
            return (
              <Link
                key={key}
                href={`/patterns/${key}`}
                className="flex flex-col rounded-xl border border-border bg-surface p-4 hover:border-accent"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{PATTERN_LABEL[key]}</div>
                    <div className="mt-0.5 text-xs text-dim">
                      통설 <span className={`font-medium ${expectedClass(expected)}`}>{expectedLabel(expected)}</span>
                    </div>
                  </div>
                  {s ? <VerdictBadge verdict={s.verdict} /> : null}
                </div>
                <PatternDiagram pattern={key} className="my-3" />
                {s ? (
                  <dl className="mt-auto grid grid-cols-3 gap-2">
                    <CardStat label="사례" value={`${s.total}`} sub={`결판 ${s.resolved}`} />
                    <CardStat label="상방 먼저" value={ratio(s.up, s.resolved)} sub={`귀무 ${pct(s.nullUp, 0)}`} />
                    <CardStat
                      label="통설 적중"
                      value={s.expectedHit === null ? DASH : ratio(s.expectedHit, s.resolved)}
                      sub={s.expectedHit === null ? undefined : `${s.expectedHit}/${s.resolved}`}
                    />
                  </dl>
                ) : (
                  <p className="mt-auto text-xs text-dim">4시간 집계 없음</p>
                )}
                <p className="tnum mt-3 border-t border-border/60 pt-2 text-xs text-dim">
                  사례{" "}
                  {PATTERN_TFS.map((tf) => `${PATTERN_TF_LABEL[tf]} ${SUMMARY.get(summaryKey(key, tf, "all"))?.total ?? 0}`).join(
                    " · ",
                  )}
                </p>
              </Link>
            );
          })}
          <Link
            href="/patterns/low-triangle"
            className="flex flex-col rounded-xl border border-dashed border-border bg-surface p-4 hover:border-accent"
          >
            <div className="text-sm font-semibold">급락 저점 수렴</div>
            <div className="mt-0.5 text-xs text-dim">별도 분석 · 추세선이 아닌 고점·저점 수치로 정의</div>
            <p className="mt-3 text-sm leading-relaxed text-dim">
              급락 뒤 저점을 높이며 상단에 다시 붙는 모양만 따로 본 이전 분석. 시간대별 사례와 이후 경로.
            </p>
            <span className="mt-auto pt-3 text-xs text-accent">분석 보기 →</span>
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">
          전체 비교 <span className="text-dim">패턴 × 시간대 · 전체 맥락</span>
        </h2>
        {DATA.summaries.length > 0 ? (
          <>
            <div className="scroll-x mt-3">
              <table className="w-full min-w-[88rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-dim">
                    <th className="py-1 text-left font-medium">패턴</th>
                    <th className="py-1 text-left font-medium">시간대</th>
                    {SUMMARY_HEADS.map((h) => (
                      <th key={h} className="py-1 text-right font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PATTERN_ORDER.flatMap((key) => {
                    const rows = PATTERN_TFS.flatMap((tf) => {
                      const s = SUMMARY.get(summaryKey(key, tf, "all"));
                      return s ? [s] : [];
                    });
                    return rows.map((s, i) => (
                      <tr key={`${key}-${s.tf}`} className="border-b border-border/60">
                        <td className="py-1.5 font-medium">
                          {i === 0 ? (
                            <Link href={`/patterns/${key}`} className="hover:text-accent hover:underline">
                              {PATTERN_LABEL[key]}
                            </Link>
                          ) : null}
                        </td>
                        <td className="py-1.5 text-dim">{PATTERN_TF_LABEL[s.tf]}</td>
                        <SummaryCells s={s} />
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
            <SummaryNotes />
          </>
        ) : (
          <p className="mt-3 text-sm text-dim">스냅샷이 없어 집계가 없습니다.</p>
        )}
      </section>
    </div>
  );
}
