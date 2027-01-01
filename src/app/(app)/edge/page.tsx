import Link from "next/link";

import { EmptyBook } from "@/components/empty-book";
import { DASH, date, num, pct, pnlClass, signed } from "@/lib/format";
import { getActiveBook, listBooks, listRPaths, listTrades } from "@/lib/queries";
import { buildREdgeReport } from "@/lib/r-edge-report";
import { tradeR } from "@/lib/r-multiple";

const rText = (v: number | null, decimals = 2) => (v === null ? DASH : `${signed(v, decimals)}R`);
const lossText = (v: number | null) => (v === null ? DASH : `−${num(v, 2)}R`);
const SCOPE = "rounded-lg border border-border bg-surface px-2 py-1 text-xs";

/**
 * 트레이딩 엣지 — 책의 「매매 내역」 표 모양 그대로 본다(REQ-0124).
 *
 * 거래 · 종목 · 결과(R) 세 칸과 합계, 그 아래 승률·평균 수익·평균 손실, 공식에 내 숫자를 넣은 엣지.
 * 계산은 R 엣지 탭과 같은 것을 쓴다(REQ-0089) — 여기는 필터·그림 없이 한 장으로 읽는 자리다.
 * `?scope=all` 이면 모든 북의 거래를 합쳐 보고, 북별 엣지를 한 줄씩 덧붙인다(REQ-0125).
 */
export default async function EdgePage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  const all = scope === "all";
  const books = await listBooks();
  const book = await getActiveBook(books);
  if (!book) return <EmptyBook />;

  const scopedBooks = all ? books : [book];
  const tradesByBook = await Promise.all(scopedBooks.map((b) => listTrades(b.id)));
  const trades = tradesByBook.flat();
  const paths = await listRPaths(trades.map((t) => t.id));
  const reportOf = (ts: (typeof tradesByBook)[number]) =>
    buildREdgeReport(ts.map((t) => ({ trade: t, r: tradeR(t, [], paths[t.id]) })));

  const { stats, unmeasured, points } = reportOf(trades);
  const bookName = new Map(books.map((b) => [b.id, b.name]));
  const bookOfTrade = new Map(trades.map((t) => [t.id, bookName.get(t.book_id) ?? DASH]));
  // 북별 줄 — 시작일 순(오래된 북이 위). 합계는 그 북 내역의 누적 R 끝값이다.
  const perBook = scopedBooks
    .map((b, i) => {
      const r = reportOf(tradesByBook[i]);
      return { book: b, stats: r.stats, total: r.points.at(-1)?.cum ?? null };
    })
    .sort((a, b) => a.book.start_date.localeCompare(b.book.start_date));
  const total = points.at(-1)?.cum ?? null;
  const p = stats.winRate;
  const w = stats.avgWinR ?? 0;
  const l = stats.avgLossR ?? 0;
  const cols = all ? 5 : 4;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-lg font-semibold">트레이딩 엣지</h1>
        <p className="mt-1 text-sm text-dim">
          {all ? `전체 북 ${books.length}개` : book.name} · 청산 거래의 손익을 R(진입 때 건 위험)로 적은 매매 내역
        </p>
        <div className="mt-3 flex gap-2">
          <Link
            href="/edge"
            className={`${SCOPE} ${all ? "text-dim" : "border-accent text-accent"}`}
            aria-current={all ? undefined : "true"}
          >
            활성 북 · {book.name}
          </Link>
          <Link
            href="/edge?scope=all"
            className={`${SCOPE} ${all ? "border-accent text-accent" : "text-dim"}`}
            aria-current={all ? "true" : undefined}
          >
            전체 북
          </Link>
        </div>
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

      {all ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-medium">북별 엣지</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-dim">
                  <th className="py-2 text-left font-normal">북</th>
                  <th className="py-2 text-right font-normal">거래</th>
                  <th className="py-2 text-right font-normal">승률</th>
                  <th className="py-2 text-right font-normal">평균 수익</th>
                  <th className="py-2 text-right font-normal">평균 손실</th>
                  <th className="py-2 text-right font-normal">엣지</th>
                  <th className="py-2 text-right font-normal">합계</th>
                </tr>
              </thead>
              <tbody>
                {perBook.map(({ book: b, stats: s, total: sum }) => (
                  <tr key={b.id} className="border-b border-border/60">
                    <td className="whitespace-nowrap py-1.5 pr-2">{b.name}</td>
                    <td className="tnum py-1.5 text-right">{num(s.n, 0)}</td>
                    <td className="tnum py-1.5 text-right">{pct(s.winRate, 0)}</td>
                    <td className="tnum py-1.5 text-right">{rText(s.avgWinR)}</td>
                    <td className="tnum py-1.5 text-right">{lossText(s.avgLossR)}</td>
                    <td className={`tnum py-1.5 text-right font-medium ${pnlClass(s.edge)}`}>{rText(s.edge)}</td>
                    <td className={`tnum py-1.5 text-right ${pnlClass(sum)}`}>{rText(sum)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border font-medium">
                  <td className="py-2">전체</td>
                  <td className="tnum py-2 text-right">{num(stats.n, 0)}</td>
                  <td className="tnum py-2 text-right">{pct(p, 0)}</td>
                  <td className="tnum py-2 text-right">{rText(stats.avgWinR)}</td>
                  <td className="tnum py-2 text-right">{lossText(stats.avgLossR)}</td>
                  <td className={`tnum py-2 text-right ${pnlClass(stats.edge)}`}>{rText(stats.edge)}</td>
                  <td className={`tnum py-2 text-right ${pnlClass(total)}`}>{rText(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-surface p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-dim">
              <th className="py-2 text-left font-normal">거래</th>
              {all ? <th className="py-2 text-left font-normal">북</th> : null}
              <th className="py-2 text-left font-normal">종목</th>
              <th className="py-2 text-right font-normal">청산일</th>
              <th className="py-2 text-right font-normal">결과</th>
            </tr>
          </thead>
          <tbody>
            {points.length === 0 ? (
              <tr>
                <td colSpan={cols} className="py-6 text-center text-dim">
                  내역 없음
                </td>
              </tr>
            ) : (
              [...points].reverse().map((pt) => (
                <tr key={pt.id} className="border-b border-border/60">
                  <td className="tnum py-1.5">
                    <Link href={`/trades/${pt.id}`} className="hover:text-accent">
                      {pt.seq}번
                    </Link>
                  </td>
                  {all ? <td className="py-1.5 text-dim">{bookOfTrade.get(pt.id)}</td> : null}
                  <td className="py-1.5">{pt.symbol}</td>
                  <td className="tnum py-1.5 text-right text-dim">{date(new Date(pt.t).toISOString())}</td>
                  <td className={`tnum py-1.5 text-right font-medium ${pnlClass(pt.r)}`}>{rText(pt.r)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-border">
              <td className="py-2 font-medium">합계</td>
              <td className="py-2 text-dim" colSpan={cols - 3}>
                {num(stats.n, 0)}건
              </td>
              <td />
              <td className={`tnum py-2 text-right text-base font-semibold ${pnlClass(total)}`}>{rText(total)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="tnum mt-3 text-sm">
          승률 {pct(p, 0)}, 평균 수익 {rText(stats.avgWinR)}, 평균 손실 {lossText(stats.avgLossR)}
        </p>
      </section>

      <p className="text-xs text-dim">
        R = 순손익 ÷ (최초 손절폭 × 진입 수량). 본전은 패로 센다.
        {unmeasured.count > 0
          ? ` R 을 잴 수 없는 청산 거래 ${unmeasured.count}건(최초 손절이 없거나 손절이 이익 쪽에 있는 경우 등)은 뺐다.`
          : ""}{" "}
        <Link href="/kelly?tab=r" className="text-accent">
          {all ? "활성 북의 기간·종목별, 95% 구간과 그림 →" : "기간·종목별, 95% 구간과 그림 →"}
        </Link>
      </p>
    </div>
  );
}
