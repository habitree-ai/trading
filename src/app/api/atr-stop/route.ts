import { NextResponse } from "next/server";

import { ATR_STOP_BARS, ATR_STOP_LOOKBACK, closedAtr, type AtrStopResponse } from "@/lib/atr-stop";
import { BAR_MS, fetchCandles, floorToBar, toInstId } from "@/lib/okx";
import { lastPrice } from "@/lib/okx-live";
import { createClient } from "@/lib/supabase/server";

/** 현재가 + 봉 단위별 ATR — 현재 포지션 화면의 ATR 손절 기준이 읽는다(REQ-0119). OKX 공개 시세만 쓴다. */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });

  const symbol = new URL(request.url).searchParams.get("symbol")?.trim();
  if (!symbol || !/^[A-Za-z0-9-]{1,30}$/.test(symbol)) {
    return NextResponse.json({ error: "symbol이 올바르지 않습니다." }, { status: 400 });
  }

  try {
    const instId = toInstId(symbol);
    const at = Date.now();
    // 시작을 봉 눈금에 맞춘다 — 닫힌 페이지의 주소가 같은 봉 안에서는 같아야 캐시가 맞는다.
    const [price, atrs] = await Promise.all([
      lastPrice(instId),
      Promise.all(
        ATR_STOP_BARS.map(async (bar) =>
          closedAtr(await fetchCandles(instId, bar, floorToBar(at, bar) - BAR_MS[bar] * ATR_STOP_LOOKBACK, at), bar, at),
        ),
      ),
    ]);
    const atr = Object.fromEntries(ATR_STOP_BARS.map((bar, i) => [bar, atrs[i]])) as AtrStopResponse["atr"];
    const body: AtrStopResponse = { instId, at, price, atr };
    return NextResponse.json(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "알 수 없는 오류";
    return NextResponse.json({ error: `시세를 가져오지 못했습니다: ${message}` }, { status: 502 });
  }
}
