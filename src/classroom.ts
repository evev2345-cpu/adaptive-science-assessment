import { mock } from "./mock.ts";
import { ids, predictions, type Id } from "./content.ts";
import { bank } from "./bank.ts";
import {
  status,
  statuses,
  type Config,
  type Evidence,
  type Poe,
  type Point,
} from "./engine.ts";
export const phases = ["예측", "관찰", "설명", "후속 진단", "종료"];
export type Student = Poe & {
  step: number;
  actions: Point[];
  log: Evidence[];
  prior?: Evidence[][];
  reviewed?: boolean;
  practice?: Evidence;
  retest?: Evidence;
  target?: Id;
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
export function next(s: Student, c: Config) {
  const used = s.log.slice(ids.length);
  if (s.step !== 3 || used.length >= c.max) return;
  const candidates = c.required.filter(
    (id) =>
      status(s.log, id, c.min) !== statuses[0] &&
      used.filter((e) => e.id === id).length < 2,
  );
  const rank = (id: Id) =>
    Number(status(s.log, id, c.min) !== statuses[2]) +
    2 * used.filter((e) => e.id === id).length;
  const id = candidates.sort((a, b) => rank(a) - rank(b))[0];
  if (id) return bank[id][used.filter((e) => e.id === id).length];
}
export function assign(room: Room) {
  if (room.phase !== 4 || room.assigned) return;
  room.assigned = true;
  for (const s of room.students) {
    s.target =
      room.config.required.find(
        (id) => status(s.log, id, room.config.min, true) === statuses[3],
      ) ??
      room.config.required.find(
        (id) => status(s.log, id, room.config.min, true) !== statuses[0],
      ) ??
      room.config.required.at(-1);
  }
}
export function summary(room: Room, after = false) {
  const submitted = room.students.filter((s) => s.step === 3);
  const history = (s: Student) =>
    after && s.retest ? [...s.log, s.retest] : s.log;
  const state = (s: Student, id: Id) =>
    status(history(s), id, room.config.min, room.phase === 4);
  const stats = room.config.required.map((id) => ({
    id,
    counts: statuses.map(
      (label) => submitted.filter((s) => state(s, id) === label).length,
    ),
    suspects: submitted.filter((s) =>
      [statuses[2], statuses[3]].some(
        (x) => status(history(s), id, room.config.min) === x,
      ),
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
  const count = room.students.filter(
    (s) =>
      s.step > room.phase ||
      (room.phase === 3 && s.step === 3 && !next(s, room.config)),
  ).length;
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
      return !!s.explain.trim();
    default:
      return false;
  }
}
export function submitStage(s: Student, room: Room) {
  if (!ready(s, room)) return;
  if (s.step === 2) submit(s);
  else s.step++;
}
