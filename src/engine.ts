import type { Id } from "./content.ts";
export const amps = (v: number, r: number) => v / r;
export type Point = { v: number; r: number };
export type Poe = {
  choice: string;
  reason: string;
  rows: Point[];
  explain: string;
  assessment?: "exit-v1";
};
export type Config = { required: Id[]; min: number; max: number };
export type Mark =
  | "정성적 근거"
  | "근거 있음"
  | "근거 부족"
  | "계산 실수"
  | "개념 오류 의심"
  | "판독 불가";
export type Evidence = {
  model?: string;
  quote?: string;
  priorClaim?: string;
  verification?: "선택 검증" | "설명 검증" | "모델 검토" | "교사 확인";
  revision?: number;
  stage?: "예측" | "설명";
  calculation?: import("./calculation.ts").Calculation;
  note?: string;
  id: Id;
  prompt: string;
  response: string;
  correct: boolean | null;
  mark: Mark;
};
export const rubricRevision = 7;
export const statuses = [
  "이해 근거 확보",
  "추가 확인 필요",
  "오개념 의심",
  "보충 지도 필요",
  "판독 불가",
] as const;
export function status(log: Evidence[], id: Id, min: number, closed = false) {
  let hits = 0,
    errors = 0,
    unread = false;
  for (const e of log.filter((e) => e.id === id)) {
    unread = e.mark === "판독 불가";
    if (e.mark === "개념 오류 의심") {
      hits = 0;
      errors++;
    }
    if (e.mark === "근거 있음") {
      hits++;
      errors = 0;
    }
  }
  return hits >= min
    ? statuses[0]
    : errors >= 2
      ? statuses[3]
      : closed
        ? statuses[1]
        : errors
          ? statuses[2]
          : unread
            ? statuses[4]
            : statuses[1];
}
