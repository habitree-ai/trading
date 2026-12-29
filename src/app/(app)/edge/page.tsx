import Link from "next/link";

import { EmptyBook } from "@/components/empty-book";
import { DASH, date, num, pct, pnlClass, signed } from "@/lib/format";
import { getActiveBook, listTrades } from "@/lib/queries";
import { buildREdgeReport } from "@/lib/r-edge-report";
import { tradeR } from "@/lib/r-multiple";

const rText = (v: number | null, decimals = 2) => (v === null ? DASH : `${signed(v, decimals)}R`);

/**
 * 트레이딩 엣지 — 책의 「매매 내역」 표 모양 그대로 본다(REQ-0124).
 *
 * 거래 · 종목 · 결과(R) 세 칸과 합계, 그 아래 승률·평균 수익·평균 손실, 공식에 내 숫자를 넣은 엣지.
 * 계산은 R 엣지 탭과 같은 것을 쓴다(REQ-0089) — 여기는 필터·그림 없이 한 장으로 읽는 자리다.
 */
export default async function EdgePage() {
  const book = await getActiveBook();
  if (!book) return <EmptyBook />;

  const trades = await listTrades(book.id);
  const report = buildREdgeReport(trades.map((t) => ({ trade: t, r: tradeR(t) })));
  const { stats, unmeasured, points } = report;
  const idBySeq = new Map(trades.map((t) => [t.seq, t.id]));
  const total = points.at(-1)?.cum ?? null;
  const p = stats.winRate;
  const w = stats.avgWinR ?? 0;
  const l = stats.avgLossR ?? 0;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-lg font-semibold">트레이딩 엣지</h1>
        <p className="mt-1 text-sm text-dim">
          {book.name} · 청산 거래의 손익을 R(진입 때 건 위험)로 적은 매매 내역
        </p>
      </header>

      <section className="rounded-xl border border-border bg-surface p-4">
        <p className="text-xs text-dim">트레이딩 엣지 = (승률 × 평균 수익 R) − {"{"}(1 − 승률) × 평균 손실 R{"}"}</p>
        {p === null ? (
          <p className="mt-3 text-sm text-dim">R 로 잴 수 있는 청산 거래가 아직 없습니다.</p>
        ) : (
          <>
            <p className="tnum mt-3 text-sm">
              ({num(p, 2)} × {num(w, 2)}R) − ({num(1 - p, 2)} × {num(l, 2)}R) ={" "}
              <span className={`text-2xl font-semibold ${pnlClass(stats.edge)}`}>{rText(stats.edge)}</span>
            </p>
            <p className="mt-2 text-xs text-dim">
              같은 방식으로 한 번 거래할 때마다 평균 {rText(stats.edge)} — 위험 1 을 걸 때 기대하는 결과.
            </p>
          </>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-dim">
              <th className="py-2 text-left font-normal">거래</th>
              <th className="py-2 text-left font-normal">종목</th>
              <th className="py-2 text-right font-normal">청산일</th>
              <th className="py-2 text-right font-normal">결과</th>
            </tr>
          </thead>
          <tbody>
            {points.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-dim">
                  내역 없음
                </td>
              </tr>
            ) : (
              [...points].reverse().map((pt) => {
                const id = idBySeq.get(pt.seq);
                return (
                  <tr key={`${pt.seq}-${pt.t}`} className="border-b border-border/60">
                    <td className="tnum py-1.5">
                      {id ? (
                        <Link href={`/trades/${id}`} className="hover:text-accent">
                          {pt.seq}번
                        </Link>
                      ) : (
                        `${pt.seq}번`
                      )}
                    </td>
                    <td className="py-1.5">{pt.symbol}</td>
                    <td className="tnum py-1.5 text-right text-dim">{date(new Date(pt.t).toISOString())}</td>
                    <td className={`tnum py-1.5 text-right font-medium ${pnlClass(pt.r)}`}>{rText(pt.r)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-border">
              <td className="py-2 font-medium">합계</td>
              <td className="py-2 text-dim">{num(stats.n, 0)}건</td>
              <td />
              <td className={`tnum py-2 text-right text-base font-semibold ${pnlClass(total)}`}>{rText(total)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="tnum mt-3 text-sm">
          승률 {pct(p, 0)}, 평균 수익 {rText(stats.avgWinR)}, 평균 손실{" "}
          {stats.avgLossR === null ? DASH : `−${num(stats.avgLossR, 2)}R`}
        </p>
      </section>

      <p className="text-xs text-dim">
        R = 순손익 ÷ (최초 손절폭 × 진입 수량). 본전은 패로 센다.
        {unmeasured.count > 0
          ? ` 최초 손절이 없어 R 을 잴 수 없는 청산 거래 ${unmeasured.count}건은 뺐다.`
          : ""}{" "}
        <Link href="/kelly?tab=r" className="text-accent">
          기간·종목별, 95% 구간과 그림 →
        </Link>
      </p>
    </div>
  );
}
