import type { Student, Room } from "./classroom.ts";
import { learningState } from "./classroom.ts";
import { ids, predictions, type Id } from "./content.ts";
import { type Point, type Evidence, statuses, amps } from "./engine.ts";
import { observations } from "./observations.ts";
import { relation } from "./relations.ts";

export const guiding: Record<Id, string> = {
  current: "같은 시간 동안 도선의 한 지점을 통과한 전하량을 비교해 보세요.",
  voltage:
    "저항을 6 Ω으로 고정하고 전압이 3 V와 6 V일 때 전류가 몇 배가 되는지 비교해 보세요.",
  resistance:
    "전압을 6 V로 고정하고 저항이 6 Ω과 12 Ω일 때 전류를 비교해 보세요.",
  data: "측정표에서 한 조건만 다른 두 줄을 골라 어떤 값을 고정했는지 표시해 보세요.",
  apply:
    "전압과 저항을 단위와 함께 식에 넣고, 계산한 전류의 단위를 확인해 보세요.",
};
export const pointText = (p: Point) =>
  `${p.v} V · ${p.r} Ω → ${Number(amps(p.v, p.r).toFixed(3))} A`;
export function groups(rows: Point[], axis: "v" | "r") {
  const fixed = axis === "v" ? "r" : "v";
  return [...new Set(rows.map((p) => p[fixed]))]
    .map((value) => {
      const points = [
        ...new Map(
          rows.filter((p) => p[fixed] === value).map((p) => [p[axis], p]),
        ).values(),
      ].sort((a, b) => a[axis] - b[axis]);
      return {
        label: axis === "v" ? `저항 ${value} Ω 고정` : `전압 ${value} V 고정`,
        axis,
        points,
      };
    })
    .filter((g) => g.points.length >= 2);
}
export function change(s: Student) {
  if (s.step !== 3) return;
  const obs = observations(s);
  const claim = relation({ ...s, reason: "" }, "voltage", obs);
  const known = s.choice !== predictions[3] && predictions.includes(s.choice);
  const right = s.choice === predictions[0];
  const initial = s.log.find((e) => e.id === "voltage");
  if (
    !claim?.response ||
    (initial?.mark !== claim.mark && claim.mark !== "정성적 근거")
  )
    return "관찰 뒤 설명에서 전압과 전류의 관계를 더 확인해야 해요.";
  if (claim.mark === "근거 있음") {
    if (!known)
      return "예측을 보류한 뒤 설명에서 전압과 전류의 관계를 밝혔어요.";
    return right
      ? "예측과 관찰 뒤 설명에서 전류의 변화가 일치해요."
      : "처음 예측과 달리 관찰 뒤에는 전압과 전류의 관계를 바르게 설명했어요.";
  }
  if (claim.mark === "개념 오류 의심")
    return right
      ? "예측은 맞았지만 설명에서 전류가 변하는 방향이나 비율을 다시 살펴봐야 해요."
      : "관찰 뒤에도 전압과 전류의 관계를 다시 확인해 봐요.";
  return "설명에서 전압과 전류의 관계를 언급했어요. 고정한 조건과 변화 비율을 함께 살펴봐요.";
}
export function advice(room: Room, s: Student, id: Id) {
  const last =
    s.target === id && s.retest ? s.retest : s.log.findLast((e) => e.id === id);
  if (last?.mark === "계산 실수")
    return "식에 넣은 값과 나눗셈 결과, 단위를 차례로 확인해 보세요.";
  if (learningState(room, s, id, true) === statuses[0])
    return {
      current: "같은 전하량이 더 짧은 시간에 이동한다면 전류는 어떻게 될까요?",
      voltage: "같은 저항에서 전압을 절반으로 낮춘 경우도 설명해 보세요.",
      resistance: "같은 전압에서 저항을 절반으로 줄이면 어떻게 될까요?",
      data: "두 기록을 비교할 때 무엇을 일정하게 유지했는지 친구에게 설명해 보세요.",
      apply: "전류와 저항을 알고 있을 때 전압을 구하는 방법도 생각해 보세요.",
    }[id];
  if (last?.mark === "정성적 근거")
    return "무엇을 일정하게 두었는지, 전류가 몇 배로 달라지는지 함께 설명해 보세요.";
  if (last?.mark === "판독 불가")
    return "답에서 뜻을 확인하기 어려웠어요. 생각한 이유를 짧은 문장으로 다시 말해 보세요.";
  if (id === "resistance" && !groups(s.rows, "r").length)
    return (
      "기록에 전압이 같고 저항만 다른 두 값이 없어요. " + guiding.resistance
    );
  return guiding[id];
}
export function verdict(e: Evidence) {
  if (e.correct === null) return "정오 판단 보류";
  if (e.response.split(" · ")[0] === "모르겠다") return "모르겠다고 응답";
  return e.correct ? "정답" : "오답";
}

export function excerpt(s: Student, id: Id) {
  const latest =
    s.target === id && s.retest ? s.retest : s.log.findLast((e) => e.id === id);
  if (!latest) return;
  if (latest === s.retest || s.log.indexOf(latest) >= ids.length)
    return latest.quote && latest.response.includes(latest.quote)
      ? latest.quote
      : latest.response;
  const source =
    latest.stage === "설명"
      ? s.explain
      : latest.stage === "예측"
        ? s.reason
        : "";
  return latest.response && source.includes(latest.response)
    ? latest.response
    : undefined;
}
