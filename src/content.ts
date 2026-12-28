export const unit = {
  grade: "중학교 2학년",
  curriculum: "2022 개정",
  chapter: "전기와 자기",
  standard: "[9과14-02]",
  title: "전류·전압·저항 사이의 관계",
};
export const concepts = {
  current: {
    label: "전류의 의미",
    rule: "전류는 단위 시간에 이동하는 전하량입니다.",
    error: "전류와 전체 전하량을 혼동함",
    pattern: /단위시간.*전하량|1초.*전하량/,
  },
  voltage: {
    label: "전압과 전류",
    rule: "저항이 일정하면 전류는 전압에 정비례합니다.",
    error: "전압이 커지면 전류가 감소한다고 생각함",
    pattern:
      /전압.{0,8}전류.{0,6}(정비례|비례)|전류.{0,6}전압.{0,5}(정비례|비례)|전압.{0,5}(두배|2배|증가|높|커).{0,9}전류.{0,4}(두배|2배|증가|커)/,
  },
  resistance: {
    label: "저항과 전류",
    rule: "전압이 일정하면 전류는 저항에 반비례합니다.",
    error: "저항이 커지면 전류도 증가한다고 생각함",
    pattern:
      /저항.{0,8}전류.{0,6}반비례|전류.{0,6}저항.{0,5}반비례|저항.{0,5}(증가|높|커|두배).{0,9}전류.{0,4}(감소|작|줄|절반)/,
  },
  data: {
    label: "실험 자료 해석",
    rule: "다른 조건이 같은 두 측정값을 비교합니다.",
    error: "통제하지 않은 조건으로 결론을 내림",
    pattern: /변인통제|한가지조건만/,
  },
  apply: {
    label: "새 상황에 적용",
    rule: "전류(A)는 전압(V)을 저항(Ω)으로 나눈 값입니다.",
    error: "전압과 저항을 곱해 전류를 구함",
    pattern: /i=v[/÷]r|전압을?저항으로나|전압[/÷]저항/,
  },
};
export type Id = keyof typeof concepts;
export const ids = Object.keys(concepts) as Id[];
export const predictions = [
  "두 배가 된다",
  "절반이 된다",
  "변하지 않는다",
  "잘 모르겠다",
];
export const promptP =
  "저항을 6 Ω으로 고정하고 전압을 3 V에서 6 V로 높이면 전류는 어떻게 변할까요?";

export const explainTitle = "같은 전압에서 저항이 두 배가 되면 전류는 어떻게 달라질까요?";
export const explainTask =
  "전압을 6 V로 유지하고 저항을 6 Ω에서 12 Ω으로 바꿀 때의 전류와 이유를 쓰세요. 이어서 저항을 일정하게 두고 전압만 바꾼 실험에서 측정한 값 두 쌍과, 그 값에서 알 수 있는 관계를 설명하세요.";
export const promptE = "예측과 관찰 결과를 비교해 보세요. 측정한 전압과 전류를 단위와 함께 쓰고, 두 값의 관계를 설명하세요. 저항만 높이면 전류는 어떻게 될까요?";
export const responsePrompt = (assessment?: "exit-v1") =>
  assessment === "exit-v1" ? explainTitle + " " + explainTask : promptE;
