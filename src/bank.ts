import type { Id } from "./content.ts";
export type Question = {
  id: Id;
  text: string;
  answer: string;
  wrong: string;
  why: string;
  trap: string;
};
function q(
  id: Id,
  text: string,
  answer: string,
  wrong: string,
  why: string,
  trap: string,
): Question {
  return { id, text, answer, wrong, why, trap };
}
export const bank: Record<Id, Question[]> = {
  current: [
    [6, 3],
    [12, 4],
    [10, 2],
    [24, 6],
  ].map(([c, t]) =>
    q(
      "current",
      `도선에 ${t}초 동안 ${c} C의 전하가 흐릅니다. 전류는?`,
      c / t + " A",
      c + " A",
      "1초당 전하량을 구한다",
      "전체 전하량이 전류다",
    ),
  ),
  voltage: [
    ["전압이 3배가 되면", "3배", "1/3배"],
    ["전압이 절반이 되면", "절반", "2배"],
    ["전압이 4배가 되면", "4배", "1/4배"],
    ["전압이 9 V에서 3 V로 낮아지면", "1/3배", "3배"],
  ].map(([s, a, b]) =>
    q(
      "voltage",
      `저항이 일정한 전열선에서 ${s} 전류는?`,
      a,
      b,
      "전류는 전압에 정비례한다",
      "전류는 전압에 반비례한다",
    ),
  ),
  resistance: [
    ["2배", "절반"],
    ["3배", "1/3배"],
    ["절반", "2배"],
    ["4배", "1/4배"],
  ].map(([s, a]) =>
    q(
      "resistance",
      `같은 전압에서 저항이 ${s}인 부품으로 바꾸면 전류는?`,
      a,
      s,
      "저항이 커질수록 전류가 작아진다",
      "저항이 커질수록 전류도 커진다",
    ),
  ),
  data: [2, 3, 4, 5].map((v, i) => {
    const x = i % 2 === 0;
    return q(
      "data",
      `A(${v} V, 5 Ω), B(${v * 2} V, 5 Ω), C(${v} V, 10 Ω)에서 ${x ? "전압" : "저항"}의 영향만 비교하려면?`,
      x ? "A와 B" : "A와 C",
      "B와 C",
      (x ? "저항" : "전압") + "이 같아야 한다",
      "두 조건을 모두 바꿔야 한다",
    );
  }),
  apply: [
    [12, 4],
    [10, 5],
    [9, 2],
    [6, 12],
  ].map(([v, r]) =>
    q(
      "apply",
      `${v} V 전원에 ${r} Ω 저항 하나를 연결했습니다. 전류는?`,
      v / r + " A",
      v * r + " A",
      "전압을 저항으로 나눈다",
      "전압과 저항을 곱한다",
    ),
  ),
};
