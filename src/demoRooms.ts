import { bank } from "./bank.ts";
import { predictions } from "./content.ts";
import { mock } from "./mock.ts";
import {
  assign,
  blank,
  next,
  submit,
  type Room,
  type Student,
} from "./classroom.ts";

export const DEMO_ACTIVE_ROOM = "시연 · 수업 중 (2-3반)";
export const DEMO_CLOSED_ROOM = "시연 · 종료·과제 (2-4반)";
export const COMPETITION_DEMO_NAMES = [
  DEMO_ACTIVE_ROOM,
  DEMO_CLOSED_ROOM,
] as const;

export function isCompetitionDemoRoom(name: string) {
  return (COMPETITION_DEMO_NAMES as readonly string[]).includes(name);
}

const baseRows = [
  { v: 3, r: 6 },
  { v: 6, r: 6 },
];

function fillPoe(
  s: Student,
  choice: string,
  reason: string,
  explain: string,
  rows = baseRows,
) {
  s.choice = choice;
  s.reason = reason;
  s.rows = rows.map((p) => ({ ...p }));
  s.actions = rows.map((p) => ({ ...p }));
  s.explain = explain;
  submit(s);
}

/**
 * 공모전 시연용 A: 수업 진행 중인 학급 (phase = 3, 12명)
 * - 모든 진단 상태와 집계는 실제 POE/후속 응답 이력에서 엔진이 산출합니다.
 * - 학생 01은 실시간 POE 시연용 미제출 학생입니다.
 */
export function makeCompetitionActiveRoom(): Room {
  const students = Array.from({ length: 12 }, blank);
  const config = {
    required: ["voltage", "resistance", "data"] as ("voltage" | "resistance" | "data")[],
    min: 1,
    max: 3,
  };

  // 학생 01: 실시간 POE 활동이 가능한 미제출 학생 (step = 0)

  // 학생 02: 정답을 선택했지만 초기 설명 근거가 부족한 학생 (후속 진행 중)
  fillPoe(
    students[1],
    predictions[0],
    "왠지 두 배로 늘어날 것 같아요",
    "실험해 보니 전류가 커졌어요",
  );

  // 학생 03: 공식을 이해했지만 계산을 실수한 학생 (I=V/R, 6/3=3)
  fillPoe(
    students[2],
    predictions[0],
    "저항이 같을 때 전압이 2배면 전류도 2배가 된다",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 전류 I=V/R, 6/3=3",
  );

  // 학생 04: 저항과 전류의 관계를 혼동하는 학생 #1 (공통 오개념 R)
  fillPoe(
    students[3],
    predictions[0],
    "전압이 높아지면 전류도 더 잘 흐를 것 같아요",
    "전압이 2배가 되면 전류도 2배가 된다. 저항이 커지면 전류도 같이 커진다.",
  );

  // 학생 05: 동일한 저항 오개념을 가진 학생 #2 (공통 오개념 R)
  fillPoe(
    students[4],
    predictions[0],
    "전압을 올리면 전류가 세진다",
    "3V에서 0.5A, 6V에서 1A로 커졌다. 저항이 커지면 전류가 증가한다.",
  );

  // 학생 06: 동일한 저항 오개념을 가진 학생 #3 + 후속에서도 반복 관찰 (실시간 시연 학생 수정 후에도 2명 이상 유지)
  fillPoe(
    students[5],
    predictions[1],
    "원래 저항이 크면 전류도 크게 나올 줄 알았어요",
    "저항이 커지면 전류도 커진다",
  );
  const q6 = next(students[5], config);
  if (q6) students[5].log.push(mock.check(q6, q6.wrong, q6.trap));

  // 학생 07: 후속 문항을 통해 개념을 수정한 학생 (개념 수정)
  fillPoe(
    students[6],
    predictions[0],
    "저항이 같으면 전압이 2배일 때 전류도 2배",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );
  const q7 = next(students[6], config);
  if (q7) students[6].log.push(mock.check(q7, q7.answer, q7.why));

  // 학생 08: 후속 확인을 통해 처음으로 이해 근거가 확보된 학생 (후속 확인 도달)
  fillPoe(
    students[7],
    predictions[0],
    "그냥 커질 것 같아서 골랐어요",
    "실험 숫자는 봤는데 말로 설명하기 어려워요",
  );
  for (let k = 0; k < 3; k++) {
    const q = next(students[7], config);
    if (q) students[7].log.push(mock.check(q, q.answer, q.why));
  }

  // 학생 09: 초기 설명부터 타당한 이해 근거를 제시한 학생 (초기 이해 확인)
  fillPoe(
    students[8],
    predictions[0],
    "저항이 일정하면 전류는 전압에 정비례한다",
    "3V에서 0.5A, 6V에서 1A였다. 저항이 같을 때 전압이 2배면 전류도 2배가 된다. 전압이 같을 때 저항과 전류는 반비례한다.",
    [...baseRows, { v: 6, r: 12 }],
  );

  // 학생 10: 교사 확인이 필요한 모순된 응답 학생 (정답·이유 선택은 맞으나 직접 서술이 불확실/모순 -> 교사 확인)
  fillPoe(
    students[9],
    predictions[0],
    "저항이 같을 때 전압이 2배면 전류도 2배",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다.",
  );
  const q10 = next(students[9], config);
  if (q10) {
    const freeText =
      "답은 절반으로 골랐는데 사실 저항이 커지면 전류도 커지는지 줄어드는지 헷갈려요";
    students[9].log.push({
      ...mock.check(q10, q10.answer, q10.why),
      response: `${q10.answer} · ${q10.why} · ${freeText}`,
      mark: "근거 부족",
      verification: "교사 확인",
      note: "답과 선택 이유는 맞습니다. 직접 쓴 설명과의 일치 여부를 확인해 주세요.",
    });
  }

  // 학생 11: 후속 문항 진행 중인 학생 (필수 2/3, 1문항 완료 후 진행 중)
  fillPoe(
    students[10],
    predictions[0],
    "전압이 2배가 되면 전류도 2배가 된다",
    "전압이 커지면 전류가 커진다",
  );
  const q11 = next(students[10], config);
  if (q11) students[10].log.push(mock.check(q11, q11.answer, q11.why));

  // 학생 12: 예측만 제출하고 관찰 진행 중인 학생 (step = 1)
  students[11].choice = predictions[0];
  students[11].reason = "전압이 높아지면 전류도 늘어날 것 같아요";
  students[11].step = 1;

  return {
    name: DEMO_ACTIVE_ROOM,
    phase: 3,
    students,
    feedback: "",
    assigned: false,
    config,
  };
}

/**
 * 공모전 시연용 B: 수업 종료 및 보충 과제 학급 (phase = 4, assigned = true, 10명)
 * - required 마지막 항목을 resistance로 두어 도달 후 복습(학생 03)도 assign() 규칙으로 자연스럽게 저항 재확인을 배정받습니다.
 */
export function makeCompetitionClosedRoom(): Room {
  const students = Array.from({ length: 10 }, blank);
  const config = {
    required: ["voltage", "data", "resistance"] as ("voltage" | "data" | "resistance")[],
    min: 1,
    max: 3,
  };

  // 학생 01: 초기 저항 오개념 -> 보충 과제(힌트 연습 성공 + 독립 재확인 성공) -> 독립 적용 확인
  fillPoe(
    students[0],
    predictions[0],
    "저항이 같을 때 전압이 2배면 전류도 2배",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );

  // 학생 02: 초기 저항 오개념 -> 수업 중 후속 문항으로 교정 -> 개념 수정
  fillPoe(
    students[1],
    predictions[0],
    "저항이 같을 때 전압이 2배면 전류도 2배",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );
  const q2 = next(students[1], config);
  if (q2) students[1].log.push(mock.check(q2, q2.answer, q2.why));

  // 학생 03: 초기 저항 오개념 -> 수업 중 후속 문항으로 교정 -> 종료 후 독립 재확인에서 다시 오개념 -> 오개념 재발
  fillPoe(
    students[2],
    predictions[0],
    "전압이 커지면 전류가 커진다",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );
  const q3 = next(students[2], config);
  if (q3) students[2].log.push(mock.check(q3, q3.answer, q3.why));

  // 학생 04: 초기 저항 오개념 -> 힌트 연습 성공, 독립 재확인에서 오개념 재관찰 -> 오개념 확인 필요 (반복 관찰)
  fillPoe(
    students[3],
    predictions[0],
    "전압이 커지면 전류도 커진다",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );

  // 학생 05: 초기 저항 오개념 -> 힌트 연습 성공, 독립 재확인에서 근거 부족 -> 오개념 확인 필요 (교정 근거 미확인)
  fillPoe(
    students[4],
    predictions[0],
    "전압이 커지면 전류도 커진다",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류가 증가한다.",
  );

  // 학생 06: 초기 저항 오개념 -> 보충 과제 미제출 -> 오개념 확인 필요 (최초 의심)
  fillPoe(
    students[5],
    predictions[0],
    "전압이 커지면 전류도 커진다",
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
  );

  // 학생 07: 오개념 없이 근거 부족으로 수업 종료 -> 판단 보류
  fillPoe(
    students[6],
    predictions[0],
    "잘 모르겠지만 커질 것 같아요",
    "전압을 바꿨더니 숫자가 바뀌었다",
  );

  // 학생 08: 처음부터 필수 3개 개념 모두 타당한 근거 제시 -> 초기 이해 확인
  fillPoe(
    students[7],
    predictions[0],
    "저항이 일정하면 전류는 전압에 정비례한다",
    "3V에서 0.5A, 6V에서 1A였다. 저항이 같을 때 전압이 2배면 전류도 2배가 된다. 저항과 전류는 반비례한다.",
    [...baseRows, { v: 6, r: 12 }],
  );

  // 학생 09: 초기 근거 부족 -> 수업 중 후속 문항으로 3개 개념 모두 도달 -> 후속 확인 도달
  fillPoe(
    students[8],
    predictions[0],
    "감으로 골랐어요",
    "어떻게 써야 할지 잘 모르겠어요",
  );
  for (let k = 0; k < 3; k++) {
    const q = next(students[8], config);
    if (q) students[8].log.push(mock.check(q, q.answer, q.why));
  }

  // 학생 10: 수업 미제출 학생 (step = 0)

  const room: Room = {
    name: DEMO_CLOSED_ROOM,
    phase: 4,
    students,
    feedback: "",
    assigned: false,
    config,
  };

  // 실제 과제 배부 규칙 실행 (전체 배부)
  assign(room, false);

  const practiceQ = bank.resistance[2];
  const retestQ = bank.resistance[3];

  // 학생 01: 힌트 연습 성공 -> 해설 확인(reviewed) -> 독립 재확인 성공 -> 독립 적용 확인
  students[0].practice = mock.check(practiceQ, practiceQ.answer, practiceQ.why);
  students[0].reviewed = true;
  students[0].retest = mock.check(retestQ, retestQ.answer, retestQ.why);

  // 학생 03: 수업 중 교정 -> 보충 복습 연습(practice) 및 해설 확인(reviewed) -> 독립 재확인에서 다시 오개념 -> 오개념 재발
  students[2].practice = mock.check(practiceQ, practiceQ.answer, practiceQ.why);
  students[2].reviewed = true;
  students[2].retest = mock.check(retestQ, retestQ.wrong, retestQ.trap);

  // 학생 04: 힌트 연습 성공 -> 해설 확인(reviewed) -> 독립 재확인에서 다시 오개념 -> 힌트 연습 성공 후 재확인 실패(오개념 재관찰)
  students[3].practice = mock.check(practiceQ, practiceQ.answer, practiceQ.why);
  students[3].reviewed = true;
  students[3].retest = mock.check(retestQ, retestQ.wrong, retestQ.trap);

  // 학생 05: 힌트 연습 성공 -> 해설 확인(reviewed) -> 독립 재확인 근거 부족 -> 교정 근거 미확인
  students[4].practice = mock.check(practiceQ, practiceQ.answer, practiceQ.why);
  students[4].reviewed = true;
  students[4].retest = mock.check(retestQ, "모르겠다", "모르겠다");

  return room;
}

export function makeCompetitionDemoRooms(): Room[] {
  return [makeCompetitionActiveRoom(), makeCompetitionClosedRoom()];
}
