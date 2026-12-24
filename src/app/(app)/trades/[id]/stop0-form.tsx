"use client";

import { useState, useTransition } from "react";

import { updateStopPx0 } from "@/app/(app)/trades/actions";

/**
 * 최초 손절 직접 입력(REQ-0117). 손절을 동기화 전에 옮기면 처음 값이 남지 않아 최초 손절이 비거나
 * 이익 쪽이 된다 — 그때 기억하는 값을 넣는다. 저장하면 계획 손절로 바뀌고 E·R 을 다시 계산한다.
 */
export function Stop0Form({ tradeId, current, missing }: { tradeId: string; current: number | null; missing: boolean }) {
  const [value, setValue] = useState(current === null ? "" : String(current));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await updateStopPx0(tradeId, value);
      setMessage(result.error ? { ok: false, text: result.error } : { ok: true, text: "저장했습니다 — 계획 손절로 바뀝니다" });
    });

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      <span className={missing ? "font-medium text-loss" : "text-dim"}>
        {missing ? "최초 손절 입력 필요 — 처음 건 손절가를 넣어 주세요" : "최초 손절 고치기"}
      </span>
      <input
        aria-label="최초 손절 가격"
        value={value}
        inputMode="decimal"
        onChange={(e) => setValue(e.target.value)}
        className="tnum w-28 rounded border border-border bg-bg px-1.5 py-0.5 outline-none focus:border-accent"
      />
      <button type="button" disabled={pending} onClick={save} className="text-accent disabled:opacity-50">
        {pending ? "저장 중…" : "저장"}
      </button>
      {message ? <span className={message.ok ? "text-dim" : "text-loss"}>{message.text}</span> : null}
    </div>
  );
}
