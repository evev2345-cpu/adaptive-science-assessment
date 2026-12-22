import test from "node:test";
import assert from "node:assert/strict";
import {
  DEMO_ACTIVE_ROOM,
  DEMO_CLOSED_ROOM,
  isCompetitionDemoRoom,
  makeCompetitionActiveRoom,
  makeCompetitionClosedRoom,
} from "../src/demoRooms.ts";
import { next, submit } from "../src/classroom.ts";
import { predictions } from "../src/content.ts";
import { mock } from "../src/mock.ts";
import { buildTeacherOverview } from "../src/teacherOverview.ts";
import { briefing } from "../src/briefing.ts";

test("공모전 시연 학급 A(수업 중) · 모든 필수 사례가 실제 엔진에서 산출되고 학생 01 교정 후에도 공통 오개념 2명 이상 유지", () => {
  const room = makeCompetitionActiveRoom();
  assert.equal(room.name, DEMO_ACTIVE_ROOM);
  assert.equal(room.phase, 3);
  assert.equal(room.students.length, 12);
  assert.equal(isCompetitionDemoRoom(room.name), true);
  assert.equal(isCompetitionDemoRoom("2학년 1반"), false);

  const ov = buildTeacherOverview(room);
  const br = briefing(room, ov);

  // 학생 01: 실시간 시연용 미제출
  assert.equal(ov.studentProfiles[0].submitted, false);
  // 학생 02: 정답 선택 + 초기 근거 부족
  assert.equal(room.students[1].choice, predictions[0]);
  assert.equal(ov.studentProfiles[1].displayBadge, "후속 진행 중");
  // 학생 03: 계산 실수
  assert.equal(ov.studentProfiles[2].hasCalcError, true);
  // 학생 04, 05, 06: 공통 저항 오개념 (06은 반복 관찰)
  assert.equal(ov.studentProfiles[3].bucket, "오개념 확인 필요");
  assert.equal(ov.studentProfiles[4].bucket, "오개념 확인 필요");
  assert.equal(ov.studentProfiles[5].bucket, "오개념 확인 필요");
  assert.equal(
    ov.studentProfiles[5].tracks.find((t) => t.id === "resistance")?.subReason,
    "반복 관찰",
  );
  // 학생 07: 개념 수정, 학생 08: 후속 확인 도달, 학생 09: 초기 이해 확인
  assert.equal(ov.studentProfiles[6].bucket, "개념 수정");
  assert.equal(ov.studentProfiles[7].bucket, "후속 확인 도달");
  assert.equal(ov.studentProfiles[8].bucket, "초기 이해 확인");
  // 학생 10: 교사 확인 필요
  assert.equal(ov.studentProfiles[9].hasCheck, true);
  // 학생 11: 후속 진행 중
  assert.equal(ov.studentProfiles[10].displayBadge, "후속 진행 중");

  // 브리핑: 저항 공통 오개념 3명
  assert.equal(br.lead, "R");
  assert.equal(br.groups.R.length, 3);

  // 실시간 시연: 학생 01이 오개념 제출 -> 후속 문항으로 개념 수정
  const s1 = room.students[0];
  s1.choice = predictions[0];
  s1.reason = "전압이 2배면 전류도 2배가 될 것 같아요";
  s1.rows = [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
  ];
  s1.actions = [...s1.rows];
  s1.explain =
    "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.";
  submit(s1);
  const q1 = next(s1, room.config);
  assert.ok(q1 && q1.id === "resistance");
  s1.log.push(mock.check(q1, q1.answer, q1.why));

  const ovAfter = buildTeacherOverview(room);
  const brAfter = briefing(room, ovAfter);
  assert.equal(ovAfter.studentProfiles[0].bucket, "개념 수정");
  assert.equal(brAfter.lead, "R");
  assert.ok(brAfter.groups.R.length >= 2);
});

test("공모전 시연 학급 B(종료·과제) · 7상태와 힌트 연습 성공 후 독립 재확인 실패·미제출 사례가 실제 엔진에서 산출", () => {
  const room = makeCompetitionClosedRoom();
  assert.equal(room.name, DEMO_CLOSED_ROOM);
  assert.equal(room.phase, 4);
  assert.equal(room.assigned, true);

  const ov = buildTeacherOverview(room);
  const br = briefing(room, ov);

  assert.equal(ov.studentProfiles[0].bucket, "독립 적용 확인");
  assert.equal(ov.studentProfiles[1].bucket, "개념 수정");
  assert.equal(ov.studentProfiles[2].bucket, "오개념 재발");
  assert.equal(ov.studentProfiles[3].bucket, "오개념 확인 필요");
  assert.equal(
    ov.studentProfiles[3].tracks.find((t) => t.id === "resistance")?.subReason,
    "반복 관찰",
  );
  assert.equal(ov.studentProfiles[4].bucket, "오개념 확인 필요");
  assert.equal(
    ov.studentProfiles[4].tracks.find((t) => t.id === "resistance")?.subReason,
    "교정 근거 미확인",
  );
  assert.equal(ov.studentProfiles[5].bucket, "오개념 확인 필요");
  assert.equal(
    ov.studentProfiles[5].tracks.find((t) => t.id === "resistance")?.subReason,
    "최초 의심",
  );
  assert.equal(ov.studentProfiles[6].displayBadge, "판단 보류");
  assert.equal(ov.studentProfiles[7].bucket, "초기 이해 확인");
  assert.equal(ov.studentProfiles[8].bucket, "후속 확인 도달");
  assert.equal(ov.studentProfiles[9].submitted, false);

  // 힌트 연습 성공 + 독립 재확인 실패(재관찰 vs 근거 부족)가 정확히 구분됨
  assert.equal(room.students[3].practice?.mark, "근거 있음");
  assert.equal(room.students[3].retest?.mark, "개념 오류 의심");
  assert.equal(room.students[4].practice?.mark, "근거 있음");
  assert.equal(room.students[4].retest?.mark, "근거 부족");

  // 실제 과제 수행 순서 일관성: 독립 재확인(retest)이 있는 학생(01·03·04·05)은 모두 practice 및 reviewed=true를 거침
  for (const idx of [0, 2, 3, 4]) {
    assert.ok(room.students[idx].practice, `학생 ${idx + 1} practice 누락`);
    assert.equal(room.students[idx].reviewed, true, `학생 ${idx + 1} reviewed 누락`);
    assert.ok(room.students[idx].retest, `학생 ${idx + 1} retest 누락`);
  }
  for (const s of room.students) {
    if (s.retest) {
      assert.ok(s.practice, "practice 없이 retest만 존재할 수 없음");
      assert.equal(s.reviewed, true, "reviewed=true 없이 retest만 존재할 수 없음");
    }
  }

  assert.equal(br.lead, "R");
  assert.equal(br.groups.R.length, 3);
  assert.equal(br.unresolved, 1);
});
