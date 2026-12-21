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

// Reserved for in-class checks. Practice and independent transfer stay separate.
export const probes = {
  resistance: q(
    "resistance",
    "6 V에서 6 Ω인 전열선을 12 Ω으로 바꿨어요. 저항이 2배가 되면 전류는 처음의 몇 배일까요?",
    "절반",
    "2배",
    bank.resistance[0].why,
    bank.resistance[0].trap,
  ),
  voltage: q(
    "voltage",
    "같은 저항에 걸리는 전압을 8 V에서 4 V로 낮췄어요. 전류는 처음의 몇 배일까요?",
    "절반",
    "2배",
    bank.voltage[0].why,
    bank.voltage[0].trap,
  ),
  apply: q(
    "apply",
    "전압이 8 V이고 저항이 4 Ω일 때 전류를 구하는 계산과 단위가 맞는 것은?",
    "8 ÷ 4 = 2 A",
    "8 ÷ 4 = 2 mA",
    bank.apply[0].why,
    bank.apply[0].trap,
  ),
  current: q(
    "current",
    "8초 동안 4 C이 흐릅니다. 1초당 전하량으로 나타낸 전류는?",
    "0.5 A",
    "2 A",
    bank.current[0].why,
    bank.current[0].trap,
  ),
  data: q(
    "data",
    "3 V, 6 Ω과 6 V, 12 Ω에서 전류가 같았어요. 첫 기록과 비교해 전압의 영향만 확인하려면 어떤 조건을 더 측정해야 할까요?",
    "6 V, 6 Ω",
    "9 V, 12 Ω",
    "저항이 같아야 한다",
    "두 조건을 모두 바꿔야 한다",
  ),
};
