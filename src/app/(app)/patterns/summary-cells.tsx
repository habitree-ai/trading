import { DASH, num, pct, signedPct } from "@/lib/format";
import { verdictTone } from "@/lib/pattern-docs";
import { VERDICT_LABEL, type PatternSummary } from "@/lib/patterns";
import { TONE_CLASS } from "@/lib/verdict";

const ratio = (a: number, b: number) => (b > 0 ? pct(a / b, 0) : DASH);

/** 집계 표의 숫자 칸 머리 — 앞의 이름 칸(패턴·시간대·맥락)은 화면마다 다르다. `SummaryCells` 와 순서가 같아야 한다. */
export const SUMMARY_HEADS: string[] = [
  "사례",
  "결판",
  "상방 먼저",
  "귀무 기대",
  "z",
  "판정",
  "통설 적중",
  "상방 뒤 목표 / 실패",
  "하방 뒤 목표 / 실패",
  "길이만큼 뒤 (중앙)",
  "기준선",
  "돌파까지",
];

export function VerdictBadge({ verdict }: { verdict: PatternSummary["verdict"] }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded border border-border px-1.5 py-0.5 text-xs font-medium ${TONE_CLASS[verdictTone(verdict)]}`}
    >
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

/**
 * 돌파 뒤 목표 / 실패 — 건수 옆에 도달률과 귀무 도달률을 작게 붙인다 (REQ-0123).
 * 도달률 = 목표 ÷ (목표 + 실패). 옛 스냅샷에는 귀무 값이 없어 그 부분만 빠진다.
 */
function AfterCell({ target, failed, nullRate }: { target: number; failed: number; nullRate: number | null | undefined }) {
  const hasNull = typeof nullRate === "number" && Number.isFinite(nullRate);
  return (
    <td className="tnum whitespace-nowrap py-1.5 pl-3 text-right">
      {target} / {failed}{" "}
      <span className="text-xs text-dim">
        ({ratio(target, target + failed)}
        {hasNull ? ` · 귀무 ${pct(nullRate, 0)}` : ""})
      </span>
    </td>
  );
}

/** 집계 한 줄의 숫자 칸 — 엔진이 낸 값 그대로. 비율 표시용 나눗셈만 한다. */
export function SummaryCells({ s }: { s: PatternSummary }) {
  return (
    <>
      <td className="tnum py-1.5 text-right text-dim">{s.total}</td>
      <td className="tnum py-1.5 text-right">{s.resolved}</td>
      <td className="tnum py-1.5 text-right">
        {s.up} <span className="text-dim">({ratio(s.up, s.resolved)})</span>
      </td>
      <td className="tnum py-1.5 text-right text-dim">{pct(s.nullUp, 0)}</td>
      <td className="tnum py-1.5 text-right">{s.zUp === null ? DASH : num(s.zUp, 2)}</td>
      <td className="py-1.5 pl-2 text-right">
        <VerdictBadge verdict={s.verdict} />
      </td>
      <td className="tnum py-1.5 text-right">
        {s.expectedHit === null ? (
          DASH
        ) : (
          <>
            {s.expectedHit}/{s.resolved} <span className="text-dim">({ratio(s.expectedHit, s.resolved)})</span>
          </>
        )}
      </td>
      <AfterCell target={s.upTarget} failed={s.upFailed} nullRate={s.nullUpTarget} />
      <AfterCell target={s.downTarget} failed={s.downFailed} nullRate={s.nullDownTarget} />
      <td className="tnum py-1.5 text-right">{signedPct(s.fwd1Median)}</td>
      <td className="tnum py-1.5 text-right text-dim">{signedPct(s.baseFwd1Median)}</td>
      <td className="tnum py-1.5 text-right text-dim">
        {typeof s.medianBarsToBreak === "number" ? `${num(s.medianBarsToBreak, 0)}봉` : DASH}
      </td>
    </>
  );
}

/** 집계 표 아래의 읽는 법 — 허브와 상세가 같은 문구를 쓴다. */
export function SummaryNotes() {
  return (
    <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-dim">
      <li>결판 — 탐지 뒤 위 경계 위 종가와 아래 경계 아래 종가 가운데 먼저 난 쪽. 시한을 넘긴 사례·진행 중인 사례는 뺀다.</li>
      <li>
        귀무 기대 — 같은 시간대의 실제 봉을 순서만 섞어 추세·패턴 정보를 지운 시계열에 같은 탐지기를 돌렸을 때의 상방
        비율. 모양 자체가 만드는 치우침(기운 경계는 한쪽이 가격에 다가온다)이 들어 있어, 상방 비율은 이 값과 견준다.
        모의 결판이 100건에 못 미치면 비워 둔다.
      </li>
      <li>z — 상방 비율이 귀무 기대에서 얼마나 떨어져 있는지. |z| ≥ 2 이고 결판 30건 이상일 때만 우위로 본다.</li>
      <li>
        목표 — 돌파 방향으로 패턴 높이만큼 도달. 실패 — 반대 경계 너머 종가. 괄호 안은 도달률(목표 ÷ (목표 + 실패))과,
        섞은 봉에서 같은 탐지기가 낸 귀무 도달률이다. 돌파 뒤 따라가는 힘이 우연보다 나았는지를 보는 참고 값이고 판정에는
        쓰지 않는다.
      </li>
      <li>돌파까지 — 결판 사례에서 탐지 봉부터 돌파 봉까지 걸린 봉 수의 중앙값.</li>
      <li>기준선 — 같은 시간대에서 같은 길이만큼 아무 때나 들고 있었을 때의 중앙 수익률.</li>
      <li>시간대끼리 같은 사건을 겹쳐 잡는다 — 여러 줄을 더해 하나의 표본으로 읽지 말 것.</li>
    </ul>
  );
}
