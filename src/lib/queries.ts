import { cookies } from "next/headers";
import { cache } from "react";

import type { AiReviewRow } from "@/lib/ai-review";
import { toAnnotation, type AnnotationRow } from "@/lib/annotations";
import { isAllowedEmail } from "@/lib/auth/allowlist";
import {
  isJournalEvent,
  type BalanceSnapshot,
  type Book,
  type CashFlow,
  type ExchangeAccount,
  type Goal,
  type JournalNote,
  type MerZoneHit,
  type Principle,
  type RBase,
  type ResearchHeadline,
  type ResearchNote,
  type ResearchSnapshot,
  type SyncRun,
  type Trade,
  type TradeAnnotation,
  type TradeFill,
  type TradeLeg,
  type TradePrincipleCheck,
} from "@/lib/domain";
import { parseBasis } from "@/lib/journal-basis";
import type { RPath } from "@/lib/r-multiple";
import { createClient } from "@/lib/supabase/server";

/** 어떤 북을 보고 있는지는 쿠키로 기억한다 — URL을 오염시키지 않기 위해. */
export const ACTIVE_BOOK_COOKIE = "active_book";

/**
 * 로그인한 사용자 — 요청 한 번에 한 번만 확인한다.
 *
 * `auth.getUser()` 는 토큰을 Supabase 인증 서버에 물어보는 **네트워크 호출**이다.
 * 화면 하나가 표를 예닐곱 개 읽으면 그만큼 왕복이 쌓여, 실제로 대시보드 한 장에
 * 아홉 번까지 나갔다. React `cache` 로 묶어 렌더 한 번에 한 번으로 줄인다.
 * 요청 사이에는 공유되지 않으므로 세션이 끊긴 다음 요청은 그대로 막힌다.
 */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("인증이 필요합니다.");
  // 미들웨어가 이미 막지만 여기서도 확인한다 — 서버 액션은 미들웨어를 거치지 않는
  // 경로로도 불릴 수 있고, 데이터에 닿기 직전이 마지막 방어선이다.
  if (!isAllowedEmail(user.email)) throw new Error("이 앱을 쓸 수 있는 계정이 아닙니다.");
  return { supabase, user };
});

/**
 * 내 거래소 계정 — 사용자당 거래소별 하나다.
 *
 * 키 원문은 이 경로로 절대 나오지 않는다. Vault 가 들고 있고 복호화는
 * 서버(service_role) 전용 함수뿐이다.
 */
export async function getExchangeAccount(): Promise<ExchangeAccount | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("exchange_accounts")
    .select("id, user_id, exchange, label, created_at, updated_at")
    .eq("exchange", "okx")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ExchangeAccount | null) ?? null;
}

export async function listBooks(): Promise<Book[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

/** 활성 북 — 쿠키에 지정된 북, 없으면 가장 최근 북. 북이 하나도 없으면 null. */
export async function getActiveBook(books?: Book[]): Promise<Book | null> {
  const all = books ?? (await listBooks());
  if (all.length === 0) return null;

  const preferred = (await cookies()).get(ACTIVE_BOOK_COOKIE)?.value;
  return all.find((b) => b.id === preferred) ?? all[0];
}

export async function listTrades(bookId: string): Promise<Trade[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trades")
    .select("*")
    .eq("book_id", bookId)
    .order("entry_at", { ascending: true })
    .order("seq", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

export async function getTrade(id: string): Promise<Trade | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("trades").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function listFills(tradeId: string): Promise<TradeFill[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_fills")
    .select("*")
    .eq("trade_id", tradeId)
    .order("filled_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

/** 보유 포지션 스냅샷(동기화 때 수량·평단·시세·손절) — 시각순. 포지션 흐름의 손절 이동 단계 재료(REQ-0090). */
export async function listPositionSnapshots(tradeId: string) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("position_snapshots")
    .select("at, qty, avg_px, mark_px, stop_px")
    .eq("trade_id", tradeId)
    .order("at", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

/** 이 거래의 추가 진입 다리 — 다리 번호순(REQ-0102). */
export async function listTradeLegs(tradeId: string): Promise<TradeLeg[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_legs")
    .select("*")
    .eq("trade_id", tradeId)
    .order("leg_no", { ascending: true });
  if (error) throw new Error(error.message);
  return data as TradeLeg[];
}

/** 로그인한 사용자의 다리 전부 — 기록 시각순. MER 탭의 실제 다리 목록·누적 곡선 재료(REQ-0102). */
export async function listLegsByUser(): Promise<TradeLeg[]> {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("trade_legs")
    .select("*")
    .eq("user_id", user.id)
    .order("at", { ascending: true })
    .order("leg_no", { ascending: true });
  if (error) throw new Error(error.message);
  return data as TradeLeg[];
}

/** MER 시뮬 관측값 — 시뮬 버전 하나만(규칙이 바뀌면 버전이 올라간다). REQ-0102 */
export async function listZoneHits(simVersion = 1): Promise<MerZoneHit[]> {
  const { supabase } = await requireUser();
  // 거래 1건이 5행이라 200건이면 1,000행 — 한 번 조회 상한(1,000행)에 걸려 나머지가 안 보였다. 나눠 읽는다.
  const PAGE = 1000;
  const out: MerZoneHit[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("mer_zone_hits")
      .select("*")
      .eq("sim_version", simVersion)
      .order("entry_at", { ascending: true })
      .order("zone_r", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data as MerZoneHit[]));
    if (data.length < PAGE) return out;
  }
}

/** 이 북에서 전에 적었던 기준·근거·감정·복기 — 폼이 골라 넣을 선택지. */
export interface FieldSuggestions {
  setup: string[];
  rationale: string[];
  emotion: string[];
  review: string[];
}

/**
 * 자주 쓴 순, 같으면 최근 순.
 *
 * 따로 저장하는 표가 없다. 거래에 적어 저장하는 순간 다음 거래의 선택지가 된다 — 그래서
 * "자동 저장"이고, 지우고 싶으면 그 값을 쓴 거래를 고치면 된다. 복기 분석(review/page.tsx)이
 * 같은 문자열을 묶어 세므로, 새로 타이핑하는 대신 골라 넣는 편이 통계에도 좋다.
 */
export async function listFieldSuggestions(bookId: string): Promise<FieldSuggestions> {
  const { supabase } = await requireUser();
  const [{ data, error }, notes] = await Promise.all([
    supabase
      .from("trades")
      .select("setup, rationale, emotion, review")
      .eq("book_id", bookId)
      .order("updated_at", { ascending: false })
      .limit(300),
    // 일반 기록의 감정도 같은 어휘다 — 두 종류가 같은 칩을 봐야 "불안"이 한 줄로 묶인다.
    supabase
      .from("journal_notes")
      .select("emotion")
      .eq("book_id", bookId)
      .order("updated_at", { ascending: false })
      .limit(300),
  ]);
  if (error) throw new Error(error.message);
  if (notes.error) throw new Error(notes.error.message);

  const rank = (
    key: keyof FieldSuggestions,
    rows: readonly Partial<Record<keyof FieldSuggestions, string | null>>[] = data,
  ): string[] => {
    const seen = new Map<string, { count: number; first: number }>();
    rows.forEach((row, i) => {
      const value = (row[key] ?? "").trim();
      if (!value) return;
      const entry = seen.get(value);
      if (entry) entry.count += 1;
      else seen.set(value, { count: 1, first: i });
    });
    return [...seen.entries()]
      .sort((a, b) => b[1].count - a[1].count || a[1].first - b[1].first)
      .map(([value]) => value)
      .slice(0, 30);
  };

  return {
    setup: rank("setup"),
    rationale: rank("rationale"),
    emotion: rank("emotion", [...data, ...notes.data]),
    review: rank("review"),
  };
}

/**
 * 여러 거래의 체결을 한 번에 — 거래 id 로 묶어 돌려준다.
 *
 * 목록·대시보드가 **들고 있는 거래**의 체결만 읽는 용도다. 부분청산이 얼마나 됐는지는
 * 체결에만 있어서, 이게 없으면 살아 있는 거래의 청산 단계가 청산가 한 점으로 뭉개진다.
 * 북 전량을 싣지 않는 결정(c68dc4b)은 그대로다 — 열린 거래는 손에 꼽는다.
 */
export async function listFillsByTrade(
  tradeIds: readonly string[],
): Promise<Record<string, TradeFill[]>> {
  if (tradeIds.length === 0) return {};
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_fills")
    .select("*")
    .in("trade_id", [...tradeIds])
    .order("filled_at", { ascending: true });
  if (error) throw new Error(error.message);
  const out: Record<string, TradeFill[]> = {};
  for (const fill of data) (out[fill.trade_id] ??= []).push(fill);
  return out;
}

/**
 * 거래별 경로(체결 전부 + 동기화 스냅샷) — R 분모를 보유 중 최대 위험으로 재는 재료(REQ-0131).
 *
 * **스냅샷이 있는 거래만** 돌려준다 — 체결은 그 거래들 것만 읽는다(북 전량을 싣지 않는 결정 c68dc4b 유지).
 * id 는 100개씩 끊고(주소 길이), 결과는 1,000행씩 넘긴다(Supabase 는 한 번에 1,000행까지만 준다).
 */
export async function listRPaths(tradeIds: readonly string[]): Promise<Record<string, RPath>> {
  if (tradeIds.length === 0) return {};
  const { supabase } = await requireUser();
  const CHUNK = 100;
  const PAGE = 1000;
  const chunks: string[][] = [];
  for (let i = 0; i < tradeIds.length; i += CHUNK) chunks.push(tradeIds.slice(i, i + CHUNK));

  const snapshots: Record<string, RPath["snapshots"][number][]> = {};
  for (const ids of chunks) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("position_snapshots")
        .select("trade_id, at, qty, avg_px, stop_px")
        .in("trade_id", ids)
        .order("at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const s of data) (snapshots[s.trade_id] ??= []).push(s);
      if (data.length < PAGE) break;
    }
  }

  const withSnaps = Object.keys(snapshots);
  const fills: Record<string, RPath["fills"][number][]> = {};
  for (let i = 0; i < withSnaps.length; i += CHUNK) {
    const ids = withSnaps.slice(i, i + CHUNK);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("trade_fills")
        .select("trade_id, role, filled_at, price, amount")
        .in("trade_id", ids)
        .order("filled_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const f of data) (fills[f.trade_id] ??= []).push(f);
      if (data.length < PAGE) break;
    }
  }

  return Object.fromEntries(withSnaps.map((id) => [id, { fills: fills[id] ?? [], snapshots: snapshots[id] }]));
}

/**
 * 거래 1건에 남긴 차트 메모 — 오래된 것부터.
 *
 * 형태가 깨진 행은 그 건만 버린다. 좌표 하나 때문에 차트에서 메모가 통째로 사라지면
 * 무엇을 잃었는지조차 알 수 없다.
 */
export async function listAnnotations(tradeId: string): Promise<TradeAnnotation[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_annotations")
    .select("*")
    .eq("trade_id", tradeId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  return (data as AnnotationRow[])
    .map(toAnnotation)
    .filter((a): a is TradeAnnotation => a !== null);
}

/** 일반 기록 1건에 남긴 차트 메모 — `listAnnotations` 의 소유자만 다른 짝. */
export async function listNoteAnnotations(noteId: string): Promise<TradeAnnotation[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_annotations")
    .select("*")
    .eq("note_id", noteId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  return (data as AnnotationRow[])
    .map(toAnnotation)
    .filter((a): a is TradeAnnotation => a !== null);
}

/**
 * 여러 거래·일반 기록의 차트 메모를 한 번에 — 소유자 id 로 묶어 돌려준다.
 *
 * 기록 목록이 "차트에 무엇을 적어 뒀는지"를 행마다 보여 주는 용도다. 한 행씩 읽으면
 * 목록 길이만큼 왕복이 난다.
 */
export async function listAnnotationsByOwner(
  tradeIds: readonly string[],
  noteIds: readonly string[],
): Promise<Record<string, TradeAnnotation[]>> {
  if (tradeIds.length === 0 && noteIds.length === 0) return {};
  const { supabase } = await requireUser();
  const filters = [
    tradeIds.length > 0 ? `trade_id.in.(${tradeIds.join(",")})` : null,
    noteIds.length > 0 ? `note_id.in.(${noteIds.join(",")})` : null,
  ].filter((f): f is string => f !== null);
  const { data, error } = await supabase
    .from("trade_annotations")
    .select("*")
    .or(filters.join(","))
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const out: Record<string, TradeAnnotation[]> = {};
  for (const row of data as AnnotationRow[]) {
    const annotation = toAnnotation(row);
    if (annotation === null) continue;
    const owner = annotation.trade_id ?? annotation.note_id;
    if (owner) (out[owner] ??= []).push(annotation);
  }
  return out;
}

/** journal_notes 행 — event 는 text, basis 는 jsonb 라 도메인 모양으로 한 번 거른다. */
type JournalNoteRow = Omit<JournalNote, "event" | "basis"> & { event: string | null; basis: unknown };

function toJournalNote(row: JournalNoteRow): JournalNote {
  return {
    ...row,
    event: isJournalEvent(row.event) ? row.event : null,
    basis: parseBasis(row.basis),
  };
}

/** 북의 기록 — 일반 기록과 포지션 추가 기록을 합쳐 최신순. */
export async function listJournalNotes(bookId: string, limit = 100): Promise<JournalNote[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("journal_notes")
    .select("*")
    .eq("book_id", bookId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as JournalNoteRow[]).map(toJournalNote);
}

/**
 * 거래에 붙은 추가 기록 — 오래된 것부터. 포지션 탭이 진입 기록 뒤에 시간순으로 잇는다.
 *
 * 고를 수 있는 포지션 전부의 것을 한 번에 읽어 거래 id 로 묶는다 — 포지션을 바꿀 때마다
 * 왕복하지 않게.
 */
export async function listTradeJournalNotes(
  tradeIds: readonly string[],
): Promise<Record<string, JournalNote[]>> {
  if (tradeIds.length === 0) return {};
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("journal_notes")
    .select("*")
    .in("trade_id", [...tradeIds])
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const out: Record<string, JournalNote[]> = {};
  for (const row of data as JournalNoteRow[]) {
    const note = toJournalNote(row);
    if (note.trade_id) (out[note.trade_id] ??= []).push(note);
  }
  return out;
}

/** 북에 잡힌 입금·출금·이체 — 오래된 것부터. 자금 곡선이 시간순으로 이어 붙인다. */
export async function listCashFlows(bookId: string): Promise<CashFlow[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("cash_flows")
    .select("*")
    .eq("book_id", bookId)
    .order("at", { ascending: true });
  if (error) throw new Error(error.message);
  return data as CashFlow[];
}

/**
 * 거래소에서 마지막으로 읽어 온 계좌 잔고.
 *
 * 계산 자금과 대조하는 데 쓴다 — 둘이 벌어지면 어딘가 놓친 거래나 입출금이 있다.
 */
/** 기준 R 이력 — 최근 것이 먼저. 첫 행이 지금 적용 중인 값이다. */
export async function listRBaseHistory(): Promise<RBase[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("r_base_history")
    .select("*")
    .order("effective_from", { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

export async function getLatestBalance(bookId: string): Promise<BalanceSnapshot | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("balance_snapshots")
    .select("*")
    .eq("book_id", bookId)
    .order("at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data[0] as BalanceSnapshot | undefined) ?? null;
}

/**
 * 북의 잔액 스냅샷 전부 — 시각순.
 *
 * 자금 곡선이 거래소 잔액 선을 그리는 데 쓴다. 시작일 전 것은 정의가 달라 여기서
 * 거르지 않고 곡선 쪽(`dailySnapshots`)이 한국 시간 날짜로 거른다.
 */
export async function listBalanceSnapshots(bookId: string): Promise<BalanceSnapshot[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("balance_snapshots")
    .select("*")
    .eq("book_id", bookId)
    .order("at", { ascending: true });
  if (error) throw new Error(error.message);
  return data as BalanceSnapshot[];
}

/**
 * 마지막으로 성공한 동기화.
 *
 * OKX는 3개월치만 준다 — 얼마나 밀렸는지 눈에 보여야 유실을 알아챌 수 있다.
 */
export async function getLastSync(bookId: string): Promise<SyncRun | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("sync_runs")
    .select("*")
    .eq("book_id", bookId)
    .is("error", null)
    .not("finished_at", "is", null)
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data[0] as SyncRun | undefined) ?? null;
}

/** AI 분석 회차 — 최신 회차가 먼저. 쓰기는 `scripts/ai-review.mjs` 만 한다(REQ-0088). */
export async function listAiReviews(bookId: string): Promise<AiReviewRow[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("ai_reviews")
    .select("*")
    .eq("book_id", bookId)
    .order("round", { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

export async function listGoals(bookId: string): Promise<Goal[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("goals").select("*").eq("book_id", bookId);
  if (error) throw new Error(error.message);
  return data;
}

/**
 * 목표를 한꺼번에 저장한다 — 표의 `unique (book_id, tier, period, metric)` 이 키라
 * 같은 칸은 덮어쓰고 없는 칸은 만든다. 계획 β/목표 α 는 늘 묶음으로 바뀐다.
 */
export async function upsertGoals(
  bookId: string,
  rows: readonly Pick<Goal, "tier" | "period" | "metric" | "target_value">[],
): Promise<void> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("goals")
    .upsert(
      rows.map((r) => ({ ...r, book_id: bookId, user_id: user.id })),
      { onConflict: "book_id,tier,period,metric" },
    );
  if (error) throw new Error(error.message);
}

/**
 * 북의 매매 원칙 — 묶음·순서대로.
 *
 * `activeOnly`는 거래 화면용이다. 접어 둔 원칙까지 체크 목록에 내밀면 지금 지키지도
 * 않는 규칙을 매번 판단하게 된다. 원칙 탭은 접힌 것도 보여야 하므로 전부 받는다.
 */
export async function listPrinciples(
  bookId: string,
  activeOnly = false,
): Promise<Principle[]> {
  const { supabase } = await requireUser();
  let query = supabase.from("principles").select("*").eq("book_id", bookId);
  if (activeOnly) query = query.eq("active", true);

  const { data, error } = await query
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data as Principle[];
}

/**
 * 북 전체의 원칙 판단 — 복기에서 "어떤 원칙을 어겼을 때 얼마를 잃었나"를 집계한다.
 *
 * 원칙을 거쳐 북을 좁힌다. 거래로 좁히면 거래 목록을 먼저 받아 id를 넘겨야 하는데,
 * 그 목록이 길어지면 쿼리스트링이 통째로 커진다.
 */
export async function listPrincipleChecksByBook(
  bookId: string,
): Promise<TradePrincipleCheck[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trade_principle_checks")
    .select("*, principles!inner(book_id)")
    .eq("principles.book_id", bookId);
  if (error) throw new Error(error.message);

  return (data as (TradePrincipleCheck & { principles?: unknown })[]).map((row) => {
    // 조인용으로 딸려 온 `principles` 키는 버리고 판단 행만 남긴다.
    const check = { ...row };
    delete check.principles;
    return check as TradePrincipleCheck;
  });
}

/** DB의 jsonb 컬럼을 도메인 모양으로 되돌린다 — 쓰는 쪽이 collect뿐이라 형태를 신뢰한다. */
type ResearchSnapshotRow = Omit<ResearchSnapshot, "headlines" | "sources"> & {
  headlines: unknown;
  sources: unknown;
};

function toSnapshot(row: ResearchSnapshotRow): ResearchSnapshot {
  return {
    ...row,
    headlines: Array.isArray(row.headlines) ? (row.headlines as ResearchHeadline[]) : [],
    sources:
      typeof row.sources === "object" && row.sources !== null
        ? (row.sources as Record<string, string>)
        : {},
  };
}

/** 심볼의 최신 스냅샷 — 리서치 화면의 KPI가 이 한 장을 읽는다. */
export async function getLatestSnapshot(symbol: string): Promise<ResearchSnapshot | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("research_snapshots")
    .select("*")
    .eq("symbol", symbol)
    .order("collected_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);

  const row = data[0] as ResearchSnapshotRow | undefined;
  return row ? toSnapshot(row) : null;
}

/** 심볼의 스냅샷 이력 — 최신순. 추이를 훑는 용도라 최근 것만 받는다. */
export async function listSnapshots(symbol: string, limit = 30): Promise<ResearchSnapshot[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("research_snapshots")
    .select("*")
    .eq("symbol", symbol)
    .order("collected_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as ResearchSnapshotRow[]).map(toSnapshot);
}

/** 심볼의 리서치 노트 — 중요한 것부터. 묶음 나누기는 화면이 한다. */
export async function listResearchNotes(symbol: string): Promise<ResearchNote[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("research_notes")
    .select("*")
    .eq("symbol", symbol)
    .order("importance", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data as ResearchNote[];
}

/** 리서치가 있는 심볼들 — 심볼 전환 칩이 쓴다. 아무것도 없어도 BTC는 보인다. */
export async function listResearchSymbols(): Promise<string[]> {
  const { supabase } = await requireUser();
  const [snaps, notes] = await Promise.all([
    supabase.from("research_snapshots").select("symbol"),
    supabase.from("research_notes").select("symbol"),
  ]);
  if (snaps.error) throw new Error(snaps.error.message);
  if (notes.error) throw new Error(notes.error.message);

  const symbols = new Set<string>(["BTC"]);
  for (const row of [...snaps.data, ...notes.data]) symbols.add(row.symbol);
  return [...symbols].sort();
}

/** 북 내 다음 순번 — 시트의 `순번`을 이어받는다. */
export async function nextSeq(bookId: string): Promise<number> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("trades")
    .select("seq")
    .eq("book_id", bookId)
    .order("seq", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data[0]?.seq ?? 0) + 1;
}
