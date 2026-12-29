/**
 * 패턴 라이브러리의 설명 문구와 표시용 라벨 (REQ-0122).
 *
 * 계약(`patterns.ts`)에는 타입과 이름만 있다. 여기에는 화면이 읽어 주는 글 — 모양·통설·탐지 규칙의
 * 일반 설명 — 을 둔다. 규칙의 구체 숫자는 적지 않는다: 스냅샷의 `params` 가 정본이고 화면이 표로 보여 준다.
 */

import type { PatternCase, PatternDirection, PatternKey, PatternSummary, PatternTf } from "@/lib/patterns";
import type { Tone } from "@/lib/verdict";

export interface PatternDoc {
  /** 어떻게 생겼나 */
  shape: string;
  /** 교과서(통설)가 말하는 것 */
  lore: string;
  /** 엔진이 이 모양을 어떻게 가려내나 — 숫자 없이 */
  rule: string;
}

export const PATTERN_DOCS: Record<PatternKey, PatternDoc> = {
  "sym-triangle": {
    shape: "고점은 낮아지고 저점은 높아져, 위·아래 두 선이 한 점(꼭짓점)을 향해 모인다.",
    lore: "방향을 정해 두지 않는다. 힘이 모였다가 어느 쪽이든 뚫린 방향으로 움직인다고 본다.",
    rule: "전환점 고점들을 잇는 선은 내려가고 저점들을 잇는 선은 올라가며, 두 선의 간격이 좁아질 때.",
  },
  "asc-triangle": {
    shape: "고점은 같은 가격대에 막히고 저점만 높아진다. 위는 수평, 아래는 올라가는 선.",
    lore: "매수가 점점 높은 값에 들어온다고 읽어 상방 돌파를 기대한다.",
    rule: "고점을 잇는 선은 수평에 가깝고 저점을 잇는 선은 올라가며, 두 선이 모일 때.",
  },
  "desc-triangle": {
    shape: "저점은 같은 가격대에서 받치고 고점만 낮아진다. 아래는 수평, 위는 내려가는 선.",
    lore: "매도가 점점 낮은 값에 나온다고 읽어 하방 이탈을 기대한다.",
    rule: "저점을 잇는 선은 수평에 가깝고 고점을 잇는 선은 내려가며, 두 선이 모일 때.",
  },
  "rising-wedge": {
    shape: "고점·저점이 모두 높아지지만 저점 쪽이 더 가파르게 올라 폭이 좁아진다.",
    lore: "오르는 힘이 줄어든다고 읽어 하방 이탈을 기대한다.",
    rule: "두 선이 모두 올라가고, 아래 선이 더 가팔라 간격이 좁아질 때.",
  },
  "falling-wedge": {
    shape: "고점·저점이 모두 낮아지지만 고점 쪽이 더 가파르게 내려 폭이 좁아진다.",
    lore: "내리는 힘이 줄어든다고 읽어 상방 돌파를 기대한다.",
    rule: "두 선이 모두 내려가고, 위 선이 더 가팔라 간격이 좁아질 때.",
  },
  "bull-flag": {
    shape: "가파른 상승(깃대) 뒤에, 나란한 두 선 사이로 조금씩 밀리는 짧은 조정(깃발).",
    lore: "쉬어 가는 구간으로 보아 깃대 방향, 곧 상방으로 이어진다고 기대한다.",
    rule: "앞에 가파른 상승이 있고, 그 뒤 전환점을 잇는 두 선이 거의 나란히 아래로 기울 때.",
  },
  "bear-flag": {
    shape: "가파른 하락(깃대) 뒤에, 나란한 두 선 사이로 조금씩 되오르는 짧은 반등(깃발).",
    lore: "쉬어 가는 구간으로 보아 깃대 방향, 곧 하방으로 이어진다고 기대한다.",
    rule: "앞에 가파른 하락이 있고, 그 뒤 전환점을 잇는 두 선이 거의 나란히 위로 기울 때.",
  },
  rectangle: {
    shape: "고점도 저점도 같은 가격대에 머문다. 수평인 두 선 사이를 오간다.",
    lore: "방향을 정해 두지 않는다. 박스를 벗어난 쪽으로 박스 높이만큼 간다고 본다.",
    rule: "고점을 잇는 선과 저점을 잇는 선이 모두 수평에 가깝고 간격이 유지될 때.",
  },
  "double-bottom": {
    shape: "비슷한 가격의 저점 둘과 그 사이의 반등 고점. W 모양.",
    lore: "같은 자리에서 두 번 받쳤다고 읽어, 사이 고점(넥라인)을 넘으면 상방을 기대한다.",
    rule: "두 저점의 가격이 허용 오차 안에서 같고, 그 사이에 충분한 반등 고점이 있을 때. 넥라인은 그 고점.",
  },
  "double-top": {
    shape: "비슷한 가격의 고점 둘과 그 사이의 눌림 저점. M 모양.",
    lore: "같은 자리에서 두 번 막혔다고 읽어, 사이 저점(넥라인)을 깨면 하방을 기대한다.",
    rule: "두 고점의 가격이 허용 오차 안에서 같고, 그 사이에 충분한 눌림 저점이 있을 때. 넥라인은 그 저점.",
  },
  "inv-head-shoulders": {
    shape: "저점 셋 가운데 가운데(머리)가 가장 깊고 양쪽(어깨)은 비슷한 높이. 사이 고점 둘을 이은 선이 넥라인.",
    lore: "하락이 끝나는 자리의 전환형으로 보아, 넥라인을 넘으면 상방을 기대한다.",
    rule: "연속한 세 저점에서 가운데가 가장 낮고 두 어깨가 허용 오차 안에서 비슷할 때. 넥라인은 사이 고점 둘을 잇는 선.",
  },
  "head-shoulders": {
    shape: "고점 셋 가운데 가운데(머리)가 가장 높고 양쪽(어깨)은 비슷한 높이. 사이 저점 둘을 이은 선이 넥라인.",
    lore: "상승이 끝나는 자리의 전환형으로 보아, 넥라인을 깨면 하방을 기대한다.",
    rule: "연속한 세 고점에서 가운데가 가장 높고 두 어깨가 허용 오차 안에서 비슷할 때. 넥라인은 사이 저점 둘을 잇는 선.",
  },
};

/** 모든 패턴에 공통인 탐지 절차 — 상세 화면의 「탐지 규칙」 머리에 둔다. */
export const COMMON_RULES: string[] = [
  "전환점 — 가격이 변동성에 견줘 충분히 되돌린 뒤에야 고점·저점으로 확정한다. 확정되기 전의 점은 쓰지 않는다.",
  "구조 크기 — 되돌림의 문턱(전환점 민감도 K, ATR 배수)을 세 가지로 두어 시간대마다 작은·중간·큰 구조를 따로 본다. 같은 패턴이 여러 크기에서 겹쳐 잡히면 먼저 탐지된 것만 남긴다.",
  "선 — 확정된 고점끼리, 저점끼리 이어 두 선을 긋고 기울기(오름·내림·수평)와 수렴 여부로 모양을 가른다. 삼각·쐐기·박스는 전환점 4~7개(선마다 2점 이상 접촉)로 잡고, 같은 자리에서 여러 개수가 성립하면 전환점을 가장 많이 쓴 것을 쓴다.",
  "탐지 — 모양이 갖춰진 봉에서, 그 봉까지의 정보만으로 판정한다. 뒤의 봉은 보지 않는다.",
  "결판 — 탐지 뒤 위 경계 위 종가와 아래 경계 아래 종가 가운데 먼저 난 쪽. 시한 안에 안 나면 「시한 넘김」.",
  "돌파 뒤 — 돌파한 방향으로 패턴 높이만큼 가면 「목표 도달」, 반대 경계 너머로 종가가 나면 「실패」.",
];

export const PATTERN_TFS: PatternTf[] = ["1D", "4H", "1H"];

/** 통설 방향 라벨 — null 은 방향을 정해 두지 않는 패턴 */
export function expectedLabel(d: PatternDirection | null): string {
  return d === "up" ? "상방" : d === "down" ? "하방" : "중립";
}

export function expectedClass(d: PatternDirection | null): string {
  return d === "up" ? "text-profit" : d === "down" ? "text-loss" : "text-dim";
}

/** 판정 → 색 톤. 우위는 방향과 무관하게 「확인됨」이라 good, 표본 부족은 주의. */
export function verdictTone(v: PatternSummary["verdict"]): Tone {
  return v === "edge-up" || v === "edge-down" ? "good" : v === "small-sample" ? "warn" : "neutral";
}

export const CASE_FIRST_LABEL: Record<PatternCase["first"], string> = {
  up: "상방",
  down: "하방",
  expired: "시한 넘김",
  open: "진행 중",
};

export const CASE_FIRST_CLASS: Record<PatternCase["first"], string> = {
  up: "text-profit",
  down: "text-loss",
  expired: "text-dim",
  open: "text-beta",
};

export const CASE_AFTER_LABEL: Record<NonNullable<PatternCase["after"]>, string> = {
  target: "목표 도달",
  failed: "실패",
  open: "미결",
};

/** 집계 줄을 찾는 열쇠 */
export function summaryKey(pattern: PatternKey, tf: PatternTf, context: PatternSummary["context"]): string {
  return `${pattern}|${tf}|${context}`;
}
