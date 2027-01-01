import { StatTile } from "@/components/stat-tile";
import { SIDE_LABEL, type Trade } from "@/lib/domain";
import { DASH, num, pnlClass, price, qtyText, signed } from "@/lib/format";
import { stopOutcome } from "@/lib/position-flow-text";
import type { Stage } from "@/lib/position-r";

/**
 * 현재 포지션 화면 맨 위 — 스크롤 없이 첫 화면에서 계좌와 들고 있는 것이 읽히는 자리(REQ-0111).
 *
 * 숫자는 새로 셈하지 않는다. 계좌 칸은 마지막 잔고 스냅샷·청산 거래의 실현손익을, 포지션 카드는
 * 아래 단계 표의 「현재」 열을 그대로 옮긴다 — 같은 화면 안에서 두 숫자가 어긋날 일이 없게.
 */

const rText = (v: number | null) => (v === null ? DASH : `${signed(v, 2)}R`);

export interface AccountSummary {
  /** 거래소 자산(미실현 포함) — 마지막 잔고 스냅샷, 없으면 null */
  equity: number | null;
  unrealized: number | null;
  /** 스냅샷 시각 표시 문자열 */
  snapshotAt: string | null;
  /** 오늘(표시 시간대) 청산된 거래의 실현손익 합(수수료 포함)과 건수 */
  todayNet: number;
  todayCount: number;
  /** 기준 1R(USDT), 없으면 null */
  rBase: number | null;
  /** 연패 규칙 상태 문구 — 평소엔 null */
  streakNote: string | null;
  baseCurrency: string;
}

export function AccountStrip({ a }: { a: AccountSummary }) {
  const ccy = a.baseCurrency;
  return (
    // 2×2 고정 — 넓은 화면에서는 포지션 카드 옆 칸에 들어간다.
    <div className="grid grid-cols-2 content-start gap-2 sm:gap-3">
      <StatTile
        label="거래소 자산"
        value={a.equity === null ? DASH : `${num(a.equity, 2)} ${ccy}`}
        sub={a.snapshotAt === null ? "잔고 스냅샷 없음" : `${a.snapshotAt} 기준`}
      />
      <StatTile
        label="미실현"
        value={a.unrealized === null ? DASH : `${signed(a.unrealized, 2)} ${ccy}`}
        valueClass={pnlClass(a.unrealized)}
        sub={a.snapshotAt === null ? "보유 포지션 평가손익" : `${a.snapshotAt} 동기화 기준 · 카드는 현재가`}
      />
      <StatTile
        label="오늘 확정 손익"
        value={`${signed(a.todayNet, 2)} ${ccy}`}
        valueClass={pnlClass(a.todayNet)}
        sub={`오늘 청산 ${a.todayCount}건 · 수수료 포함`}
      />
      <StatTile
        label="1R · 연패 단계"
        value={a.rBase === null ? DASH : `${num(a.rBase, 2)} ${ccy}`}
        sub={a.streakNote ?? "정상 — 축소·휴식 없음"}
        valueClass={a.streakNote ? "text-loss" : ""}
      />
    </div>
  );
}

const OUTCOME_CLASS = {
  bad: "bg-loss/15 text-loss",
  good: "bg-profit/15 text-profit",
  flat: "bg-surface-2 text-dim",
} as const;

/** 포지션 하나의 지금 상태 — 단계 표의 「현재」 열(`now`)을 카드 한 장으로. */
export function PositionCard({
  trade,
  now,
  rBase,
  livePrice,
  baseCurrency,
}: {
  trade: Trade;
  now: Stage;
  rBase: number;
  livePrice: number | null;
  baseCurrency: string;
}) {
  const outcome = stopOutcome(now);
  const uR = now.unrealizedR;
  const uAmt = uR === null ? null : uR * rBase;
  const cells: { k: string; v: React.ReactNode }[] = [
    { k: "수량", v: `${qtyText(now.qty)}개` },
    { k: "평단", v: now.qty > 0 ? price(now.avgPx) : DASH },
    { k: "현재가", v: livePrice === null ? "조회 실패" : price(livePrice) },
    {
      k: "손절",
      v: <span className="text-loss">{now.stopPx === null ? "없음" : price(now.stopPx)}</span>,
    },
    {
      k: "CR · 남은 위험",
      v: <span className={(now.cr ?? 0) > 1 ? "text-loss" : ""}>{now.cr === null ? DASH : num(now.cr, 2)}</span>,
    },
    { k: "E · 크기", v: now.e === null ? DASH : num(now.e, 2) },
  ];

  return (
    <a
      href={`#flow-${trade.id}`}
      className="block rounded-xl border border-border bg-surface p-3 transition-colors hover:border-dim sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-base font-semibold">{trade.symbol}</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${trade.side === "long" ? "bg-profit/15 text-profit" : "bg-loss/15 text-loss"}`}
          >
            {SIDE_LABEL[trade.side]}
          </span>
          <span className="text-xs text-dim">#{trade.seq}</span>
        </div>
        {outcome ? (
          <span className={`rounded-md px-2 py-0.5 text-xs font-medium tnum ${OUTCOME_CLASS[outcome.tone]}`}>
            {outcome.text}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className={`tnum text-2xl font-semibold ${pnlClass(uAmt)}`}>
          {uAmt === null ? DASH : `${signed(uAmt, 2)} ${baseCurrency}`}
        </span>
        <span className={`tnum text-sm ${pnlClass(uR)}`}>{rText(uR)}</span>
        <span className="text-xs text-dim">미실현</span>
      </div>

      <dl className="tnum mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
        {cells.map((c) => (
          <div key={c.k} className="min-w-0">
            <dt className="truncate text-[11px] text-dim">{c.k}</dt>
            <dd className="truncate font-medium">{c.v}</dd>
          </div>
        ))}
      </dl>
    </a>
  );
}
