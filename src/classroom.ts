import { mock } from "./mock.ts";
import { ids, predictions, type Id } from "./content.ts";
import { bank, probes } from "./bank.ts";
import {
  status,
  statuses,
  type Config,
  type Evidence,
  type Poe,
  type Point,
} from "./engine.ts";
export const phases = ["예측", "관찰", "교사 정리", "형성평가", "종료"];
export type Student = Poe & {
  step: number;
  actions: Point[];
  log: Evidence[];
  prior?: Evidence[][];
  reviewed?: boolean;
  practice?: Evidence;
  practiceCircuitOpened?: boolean;
  retest?: Evidence;
  target?: Id;
  targetReason?: string;
};
export type Room = {
  model?: string;
  name: string;
  phase: number;
  config: Config;
  students: Student[];
  feedback: string;
  assigned: boolean;
};
export function blank(): Student {
  return {
    step: 0,
    actions: [],
    choice: "",
    reason: "",
    rows: [],
    explain: "",
    log: [],
  };
}
export function submit(s: Student) {
  s.log = mock.diagnose(s);
  s.step = 3;
}
// Select from the original evidence. Closing a lesson masks unfinished
// diagnoses for display, but must not change instructional priorities.
function needs(s: Student, c: Config) {
  const used = s.log.slice(ids.length);
  return c.required
    .map((id) => {
      const state = status(s.log, id, c.min);
      const last = s.log.findLast((e) => e.id === id);
      const attempts = used.filter((e) => e.id === id).length;
      const priority =
        state === statuses[3]
          ? 0
          : state === statuses[2]
            ? 1
            : last?.mark === "계산 실수"
              ? 2
              : 3;
      const reason = priority === 2 ? "계산 실수" : state;
      return { id, state, priority, attempts, reason };
    })
    .filter((x) => x.state !== statuses[0])
    .sort((a, b) => a.priority - b.priority || a.attempts - b.attempts);
}
export function next(s: Student, c: Config) {
  if (s.step !== 3 || s.log.slice(ids.length).length >= c.max) return;
  const target = needs(s, c).find((x) => x.attempts < 2);
  if (!target) return;
  const { id, priority, attempts } = target;
  const probe = probes[id];
  const useProbe =
    (priority < 2 &&
      (id === "voltage" || id === "resistance" || id === "data")) ||
    (priority === 2 && (id === "apply" || id === "current")) ||
    (id === "data" &&
      s.rows.some((p) => s.rows.some((b) => p.v !== b.v && p.r !== b.r)) &&
      !s.rows.some((p) => s.rows.some((b) => p.v === b.v && p.r !== b.r)));
  const used = s.log.slice(ids.length).map((e) => e.prompt);
  if (useProbe && !used.includes(probe.text)) return probe;
  return [bank[id][attempts], bank[id][0]].find((q) => !used.includes(q.text));
}
export function lessonCloseCounts(room: Room) {
  const counts = { notStarted: 0, unfinished: 0, submitted: 0, followUpRemaining: 0 };
  for (const student of room.students) {
    if (student.step === 3) {
      counts.submitted++;
      if (next(student, room.config)) counts.followUpRemaining++;
    } else if (student.step > 0 || student.choice || student.reason.trim() ||
               student.rows.length || student.actions.length || student.explain.trim()) {
      counts.unfinished++;
    } else {
      counts.notStarted++;
    }
  }
  return counts;
}
export function assignmentGroup(room: Room, s: Student) {
  if (s.step !== 3) return "수업 미제출";
  return needs(s, room.config).length ? "보충 대상" : "도달 후 복습";
}
export function assign(room: Room, supportOnly = false) {
  if (room.phase !== 4 || room.assigned) return;
  const recipients = room.students.filter(
    (s) => !supportOnly || assignmentGroup(room, s) === "보충 대상",
  );
  if (!recipients.length) return;
  room.assigned = true;
  for (const s of recipients) {
    const target = needs(s, room.config)[0];
    s.target = target?.id ?? room.config.required.at(-1);
    s.targetReason =
      s.step !== 3
        ? "수업 미제출 · 기본 연습"
        : (target?.reason ?? "필수 항목 충족 · 복습");
  }
}
export function learningState(room: Room, s: Student, id: Id, after = false) {
  const check =
    after && s.target === id && s.retest?.id === id ? s.retest : undefined;
  if (!check) return status(s.log, id, room.config.min, room.phase === 4);
  const updated = status([...s.log, check], id, room.config.min);
  // An inconclusive independent check cannot confirm a previous success.
  return updated === statuses[0] && check.mark !== "근거 있음"
    ? statuses[1]
    : updated;
}
export function summary(room: Room, after = false) {
  const submitted = room.students.filter((s) => s.step === 3);
  const state = (s: Student, id: Id) => learningState(room, s, id, after);
  const stats = room.config.required.map((id) => ({
    id,
    counts: statuses.map(
      (label) => submitted.filter((s) => state(s, id) === label).length,
    ),
    suspects: submitted.filter((s) =>
      [statuses[2], statuses[3]].some((x) => state(s, id) === x),
    ).length,
  }));
  return {
    stats,
    submitted: submitted.length,
    participating: room.students.filter(
      (s) => s.choice || s.actions.length || s.reason,
    ).length,
    achieved: submitted.filter((s) =>
      room.config.required.every((id) => state(s, id) === statuses[0]),
    ).length,
    pending: stats.reduce((a, b) => a + b.counts[1] + b.counts[4], 0),
  };
}
export function makeRoom(name: string, demo: boolean): Room {
  const students = Array.from({ length: demo ? 12 : 6 }, blank);
  if (demo)
    students.slice(1, 10).forEach((s, i) => {
      s.choice = predictions[i === 3 ? 1 : 0];
      s.reason =
        i === 0
          ? "그냥 찍었어요"
          : i === 3
            ? "예상과 달랐다"
            : "저항이 일정하면 전류는 전압에 정비례한다.";
      s.rows = [
        { v: 3, r: 6 },
        { v: 6, r: 6 },
      ];
      s.actions = [...s.rows];
      s.explain = [
        "잘 모르겠다",
        "전류 I=V/R, 6/3=3",
        "저항이 커지면 전류도 커진다",
        "3V에서 0.5A, 6V에서 1A였다",
        "저항이 커지면 전류가 증가한다",
        "전류는 저항에 반비례한다",
        "저항과 전류는 반비례한다. 3V에서 0.5A, 6V에서 1A",
        "저항과 전류는 반비례한다. 3V에서 0.5A, 6V에서 1A",
        "전류는 저항에 반비례한다",
      ][i];
      submit(s);
      if (i === 0) {
        const q = next(s, { required: ["voltage"], min: 1, max: 3 })!;
        s.log.push(mock.check(q, q.answer, q.why));
      }
    });
  if (demo) students[10].choice = predictions[0];
  return {
    name,
    phase: demo ? 3 : 0,
    students,
    feedback: "",
    assigned: false,
    config: { required: ["voltage", "resistance", "data"], min: 1, max: 3 },
  };
}

// phase is the last stage opened by the teacher. step is the student's
// first unsubmitted stage. Neither submission nor opening a stage skips work.
export function stageProgress(room: Room) {
  const submittedThrough = [1, 2, 2, 3, 3][room.phase];
  const count = room.students.filter((s) => s.step >= submittedThrough).length;
  return { count, remaining: room.students.length - count };
}
export function openNext(room: Room) {
  if (room.phase >= 0 && room.phase < 3) room.phase++;
}
export function ready(s: Student, room: Room) {
  if (room.phase === 4 || s.step > room.phase) return false;
  switch (s.step) {
    case 0:
      return !!s.choice && !!s.reason.trim();
    case 1:
      return [3, 6].every((v) => s.rows.some((p) => p.v === v && p.r === 6));
    case 2:
      return room.phase === 3 && !!s.explain.trim();
    default:
      return false;
  }
}
export function submitStage(s: Student, room: Room) {
  if (!ready(s, room)) return;
  if (s.step === 2) {
    s.assessment = "exit-v1";
    submit(s);
  } else s.step++;
}
