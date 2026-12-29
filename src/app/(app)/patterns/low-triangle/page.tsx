import Link from "next/link";

import { CaseList } from "@/app/(app)/patterns/low-triangle/case-list";
import { PatternChart } from "@/components/pattern-chart";
import { StatTile } from "@/components/stat-tile";
import raw from "@/data/low-triangle.json";
import { DASH, date, dateTime, num, pct, signedPct } from "@/lib/format";
import { TF_LABEL, type LowTriangleData, type PatternTimeframe } from "@/lib/low-triangle";

const DATA = raw as unknown as LowTriangleData;
const iso = (ms: number) => new Date(ms).toISOString();
const ratio = (a: number, b: number) => (b > 0 ? pct(a / b, 0) : DASH);

function SummaryRow({ t }: { t: PatternTimeframe }) {
  return (
    <tr className="border-b border-border/60">
      <td className="py-1.5 font-medium">{TF_LABEL[t.tf] ?? t.tf}</td>
      <td className="tnum py-1.5 text-right">{t.resolved}</td>
      <td className="tnum py-1.5 text-right">
        {t.upFirst} <span className="text-dim">({ratio(t.upFirst, t.resolved)})</span>
      </td>
      <td className="tnum py-1.5 text-right text-dim">{pct(t.rwUp, 0)}</td>
      <td className="tnum py-1.5 text-right">
        {t.upTarget} / {t.upFallback}
      </td>
      <td className="tnum py-1.5 text-right">
        {t.downNewLow} / {t.downRecover}
      </td>
      <td className="tnum py-1.5 text-right">
        {t.newLow}/{t.newLowKnown} <span className="text-dim">({ratio(t.newLow, t.newLowKnown)})</span>
      </td>
      <td className="tnum py-1.5 text-right">{signedPct(t.fwd["1"].median)}</td>
      <td className="tnum py-1.5 text-right text-dim">{t.medianLen === null ? DASH : `${num(t.medianLen, 0)}봉`}</td>
    </tr>
  );
}

/**
 * 패턴 분석 — 급락 저점 삼각수렴의 과거 사례와 이후 경로 (REQ-0120).
 *
 * 스냅샷이다. 숫자는 `re_sys/low-triangle.mjs` 가 만든 JSON 그대로이고 여기서 다시 계산하지 않는다.
 * 매매 신호가 아니라 "이 모양이 과거에 어느 쪽으로 풀렸나"를 확인하는 자리다.
 */
export default function PatternsPage() {
  const withCharts = DATA.timeframes.filter((t) => t.events.some((e) => e.candles));
  const tableOnly = DATA.timeframes.filter((t) => !t.events.some((e) => e.candles));
  // 지금 진행 중인 구조 — 4시간을 먼저 본다(사용자가 보는 차트와 같은 시간대), 없으면 일봉.
  const current =
    DATA.timeframes.find((t) => t.tf === "4H")?.events.find((e) => e.first === "open") ??
    DATA.timeframes.flatMap((t) => t.events).find((e) => e.first === "open" && e.candles);
  const dataEnd = Math.max(...DATA.timeframes.map((t) => t.to));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">패턴 분석 — 급락 저점 삼각수렴</h1>
        <p className="mt-1 text-sm text-dim">
          BTC 무기한(OKX) · 데이터 {date(iso(DATA.timeframes[0].from))} ~ {dateTime(iso(dataEnd))} · 스냅샷{" "}
          {dateTime(iso(DATA.generatedAt))}
        </p>
        <p className="mt-1 text-sm">
          <Link href="/patterns" className="text-accent hover:underline">
            ← 패턴 라이브러리로
          </Link>
        </p>
      </div>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">결론</h2>
        <p className="mt-2 text-sm leading-relaxed">
          급락 뒤 저점을 높이며 상단에 다시 붙는 이 모양은 과거에 <strong>방향 우위를 보여주지 않았다.</strong> 위로
          먼저 뚫린 비율이 60~70%로 보이지만, 탐지 시점에 가격이 이미 상단 가까이 있어 추세 없는 걸음으로도 그만큼
          나온다(표의 「무작위 기대」). 뚫린 뒤에는 목표 도달보다 되밀림이 더 많았다.
        </p>
      </section>

      {current ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-medium">지금 구조 — 미결</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <StatTile
              label="하락"
              value={`−${pct(current.dropPct, 0)}`}
              sub={`${num(current.H0, 0)} → ${num(current.L, 0)}`}
            />
            <StatTile label="상단 (반등 고점)" value={num(current.H1, 0)} sub={`낙폭의 ${pct(current.reb, 0)} 되돌림`} />
            <StatTile label="높아진 저점" value={num(current.L2, 0)} sub="아래 종가면 하방 이탈" />
            <StatTile label="급락 저점" value={num(current.L, 0)} sub={dateTime(iso(current.tL))} />
            <StatTile
              label="무작위 기대 상방"
              value={pct(current.rwUp, 0)}
              sub={`탐지 종가 ${num(current.cT, 0)}`}
            />
            <StatTile
              label="목표 (+1배)"
              value={num(current.H1 + (current.H1 - current.L), 0)}
              sub={`절반 ${num(current.H1 + 0.5 * (current.H1 - current.L), 0)}`}
            />
          </div>
          <div className="mt-3">
            <PatternChart event={current} height={420} />
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">시간대별 집계</h2>
        <div className="scroll-x mt-3">
          <table className="w-full min-w-[52rem] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-dim">
                <th className="py-1 text-left font-medium">시간대</th>
                <th className="py-1 text-right font-medium">결판 사례</th>
                <th className="py-1 text-right font-medium">상방 먼저</th>
                <th className="py-1 text-right font-medium">무작위 기대</th>
                <th className="py-1 text-right font-medium">상방 뒤 목표 / 되밀림</th>
                <th className="py-1 text-right font-medium">하방 뒤 신저점 / 회복</th>
                <th className="py-1 text-right font-medium">급락 저점 재이탈</th>
                <th className="py-1 text-right font-medium">길이만큼 뒤 (중앙)</th>
                <th className="py-1 text-right font-medium">패턴 길이</th>
              </tr>
            </thead>
            <tbody>
              {DATA.timeframes.map((t) => (
                <SummaryRow key={t.tf} t={t} />
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-dim">
          <li>결판 — 탐지 뒤 「상단 위 종가」와 「높아진 저점 아래 종가」 가운데 먼저 난 쪽.</li>
          <li>무작위 기대 — (탐지 종가 − 높아진 저점) ÷ (상단 − 높아진 저점). 상방 비율이 이보다 높아야 우위다.</li>
          <li>목표 — 상단에서 패턴 높이(상단 − 급락 저점)만큼 더 오른 값. 되밀림 — 높아진 저점 아래 종가.</li>
          <li>급락 저점 재이탈 — 탐지 뒤 패턴 길이의 3배 안에 급락 저점을 깬 사례 수.</li>
          <li>시간대끼리 같은 사건을 겹쳐 잡는다 — 네 줄을 더해 하나의 표본으로 읽지 말 것.</li>
        </ul>
      </section>

      {withCharts.map((t) => (
        <section key={t.tf} className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-medium">
            {TF_LABEL[t.tf] ?? t.tf} 사례 <span className="text-dim">{t.total}건 · 「차트」를 누르면 펼쳐진다</span>
          </h2>
          <div className="mt-3">
            <CaseList events={t.events} />
          </div>
        </section>
      ))}

      {tableOnly.map((t) => (
        <details key={t.tf} className="rounded-xl border border-border bg-surface p-4">
          <summary className="cursor-pointer text-sm font-medium">
            {TF_LABEL[t.tf] ?? t.tf} 사례 <span className="text-dim">{t.total}건 · 표만</span>
          </summary>
          <div className="mt-3">
            <CaseList events={t.events} />
          </div>
        </details>
      ))}

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-medium">탐지 규칙과 한계</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
          <li>
            급락 — 직전 60봉 최저가이면서, 30·60·120·300봉 가운데 한 창에서 하락폭이 평소 변동성의 {DATA.zMin}배
            이상(Z ≥ {DATA.zMin}).
          </li>
          <li>반등 고점 — 저점 뒤 최고가. 낙폭의 10~50% 되돌림.</li>
          <li>높아진 저점 — 반등폭의 40% 이상 눌렸지만 급락 저점은 지킨 자리.</li>
          <li>탐지 — 저점에서 15봉 이상 지나 종가가 반등폭의 80% 위로 돌아온 첫 봉.</li>
          <li className="text-dim">
            추세선을 손으로 그은 것이 아니라 고점·저점 수치로 정의한 근사다. 상단선이 수평인지 내려오는지는 가르지
            않는다.
          </li>
          <li className="text-dim">일봉·4시간 표본은 작다. 한두 사례가 비율을 크게 움직인다.</li>
          <li className="text-dim">
            갱신 — <code>node re_sys/fetch.mjs && node re_sys/low-triangle.mjs</code> 를 돌리고 배포해야 바뀐다.
          </li>
        </ul>
      </section>
    </div>
  );
}
