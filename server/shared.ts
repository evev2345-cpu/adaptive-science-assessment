import { ids, predictions } from "../src/content.ts";
import type { Room, Student } from "../src/classroom.ts";

export type SharedDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      run(): Promise<{ meta: { changes: number } }>;
    };
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    run(): Promise<{ meta: { changes: number } }>;
  };
};
export type SharedEnv = { DB?: SharedDb; TEACHER_USER_ID?: string; TEACHER_OWNER_EMAIL?: string; TEACHER_LINK_TOKEN?: string };
type Row = { id: number; data: string; version: number };
type Link = { token: string; room_id: number; student_index: number };

const labels = ["2학년 1반", "2학년 2반"];
const marks = new Set(["근거 있음", "정성적 근거", "근거 부족", "계산 실수", "개념 오류 의심", "판독 불가"]);
const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

function validStudent(value: unknown): value is Student {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  const points = (x: unknown, max: number) => Array.isArray(x) && x.length <= max && x.every((p) =>
    p && typeof p === "object" && Number.isInteger(p.v) && Number.isInteger(p.r) && p.v >= 1 && p.v <= 12 && p.r >= 1 && p.r <= 12);
  const evidence = (x: unknown) => Array.isArray(x) && x.length <= 40 && x.every((e) =>
    e && typeof e === "object" && ids.includes(e.id) && marks.has(e.mark) &&
    typeof e.prompt === "string" && e.prompt.length <= 1000 &&
    typeof e.response === "string" && e.response.length <= 1500);
  return Number.isInteger(s.step) && Number(s.step) >= 0 && Number(s.step) <= 3 &&
    (s.choice === "" || predictions.includes(s.choice as typeof predictions[number])) &&
    typeof s.reason === "string" && s.reason.length <= 500 &&
    typeof s.explain === "string" && s.explain.length <= 500 &&
    (s.assessment === undefined || s.assessment === "exit-v1") &&
    points(s.rows, 144) && points(s.actions, 500) && evidence(s.log) &&
    (s.practiceCircuitOpened === undefined || typeof s.practiceCircuitOpened === "boolean") &&
    (s.practice === undefined || evidence([s.practice])) &&
    (s.retest === undefined || evidence([s.retest])) &&
    (s.prior === undefined || (Array.isArray(s.prior) && s.prior.length <= 30 && s.prior.every((x) => evidence(x)))) &&
    (s.reviewed === undefined || typeof s.reviewed === "boolean");
}

function validRoom(value: unknown, index: number): value is Room {
  if (!value || typeof value !== "object") return false;
  const room = value as Record<string, unknown>;
  const config = room.config as Record<string, unknown> | undefined;
  return room.name === labels[index] && Number.isInteger(room.phase) && Number(room.phase) >= 0 && Number(room.phase) <= 4 &&
    (room.model === undefined || (typeof room.model === "string" && room.model.length <= 100)) &&
    typeof room.feedback === "string" && room.feedback.length <= 3000 && typeof room.assigned === "boolean" &&
    !!config && Array.isArray(config.required) && config.required.length <= ids.length && config.required.every((id) => ids.includes(id)) &&
    Number.isInteger(config.min) && Number(config.min) >= 1 && Number(config.min) <= 5 &&
    Number.isInteger(config.max) && Number(config.max) >= 0 && Number(config.max) <= 10 &&
    Array.isArray(room.students) && room.students.length === 20 && room.students.every(validStudent);
}

async function readRoom(db: SharedDb, id: number) {
  return db.prepare("SELECT id, data, version FROM shared_rooms WHERE id = ?").bind(id).first<Row>();
}
async function readRooms(db: SharedDb) {
  const rows = (await db.prepare("SELECT id, data, version FROM shared_rooms ORDER BY id").all<Row>()).results;
  return rows.map((row) => JSON.parse(row.data) as Room);
}
async function links(db: SharedDb) {
  return (await db.prepare("SELECT token, room_id, student_index FROM shared_student_links ORDER BY room_id, student_index").all<Link>()).results;
}
async function studentLink(db: SharedDb, token: string) {
  return db.prepare("SELECT token, room_id, student_index FROM shared_student_links WHERE token = ?").bind(token).first<Link>();
}
async function changeRoom(db: SharedDb, id: number, mutate: (room: Room) => Room): Promise<Room> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readRoom(db, id);
    if (!row) throw Error("missing");
    const next = mutate(JSON.parse(row.data) as Room);
    const result = await db.prepare("UPDATE shared_rooms SET data = ?, version = version + 1 WHERE id = ? AND version = ?")
      .bind(JSON.stringify(next), id, row.version).run();
    if (result.meta.changes === 1) return next;
  }
  throw Error("conflict");
}
function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function matchesTeacherLink(expected: string | undefined, received: string) {
  if (!expected || !/^[A-Za-z0-9_-]{43}$/.test(expected) || received.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  return difference === 0;
}

export async function sharedApi(request: Request, env: SharedEnv): Promise<Response> {
  if (!env.DB) return reply(503, { error: "공유 학급 저장소가 준비되지 않았습니다." });
  const url = new URL(request.url);
  if (request.headers.get("origin") && request.headers.get("origin") !== url.origin)
    return reply(403, { error: "이 사이트에서만 연결할 수 있습니다." });
  if (request.method !== "GET" && (!request.headers.get("content-type")?.startsWith("application/json") || request.headers.get("x-science-lab") !== "1"))
    return reply(403, { error: "요청 형식을 확인하세요." });
  const path = url.pathname.slice("/api/shared/".length);
  const userId = request.headers.get("oai-authenticated-user-id");
  const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  const ownerEmail = env.TEACHER_OWNER_EMAIL?.trim().toLowerCase();
  const authenticatedTeacher = !!userId && (userId === env.TEACHER_USER_ID || (!!ownerEmail && email === ownerEmail));
  const teacherLink = matchesTeacherLink(env.TEACHER_LINK_TOKEN, request.headers.get("x-teacher-token") ?? "");
  const studentToken = request.headers.get("x-student-token") ?? "";
  try {
    const membership = /^[A-Za-z0-9_-]{32}$/.test(studentToken) ? await studentLink(env.DB, studentToken) : null;
    const teacher = (authenticatedTeacher || teacherLink) && !membership;
    const teacherToken = authenticatedTeacher ? env.TEACHER_LINK_TOKEN : undefined;
    if (request.method === "GET" && path === "session") {
      if (teacher) {
        const rooms = await readRooms(env.DB);
        return reply(200, { role: "teacher", setup: rooms.length === 0, rooms, links: rooms.length ? await links(env.DB) : [], teacherToken });
      }
      if (!membership) return reply(200, { role: "guest" });
      const row = await readRoom(env.DB, membership.room_id);
      if (!row) return reply(404, { error: "학급을 찾을 수 없습니다." });
      const full = JSON.parse(row.data) as Room;
      const own = full.students[membership.student_index];
      if (!own) return reply(404, { error: "학생 기록을 찾을 수 없습니다." });
      return reply(200, { role: "student", number: membership.student_index + 1, rooms: [{ ...full, students: [own] }] });
    }
    if (!teacher && !membership) return reply(403, { error: "학생 또는 교사 전용 링크가 필요합니다." });
    if (request.method !== "POST" || !["bootstrap", "room", "student"].includes(path))
      return reply(404, { error: "지원하지 않는 요청입니다." });
    const raw = await request.text();
    if (raw.length > 300000) return reply(413, { error: "학급 자료가 너무 큽니다." });
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (path === "bootstrap") {
      if (!teacher) return reply(403, { error: "교사만 학급을 시작할 수 있습니다." });
      if (!Array.isArray(body.rooms) || body.rooms.length !== 2 || !body.rooms.every((x, i) => validRoom(x, i)))
        return reply(400, { error: "1·2반에 학생 20명씩 있는 학급 기록이 필요합니다. 새 가상 학급으로 시작할 수도 있습니다." });
      const input = body.rooms as Room[];
      for (let id = 0; id < 2; id++) {
        await env.DB.prepare("INSERT OR IGNORE INTO shared_rooms(id, data, version) VALUES (?, ?, 0)").bind(id, JSON.stringify(input[id])).run();
        for (let index = 0; index < 20; index++)
          await env.DB.prepare("INSERT OR IGNORE INTO shared_student_links(token, room_id, student_index) VALUES (?, ?, ?)").bind(token(), id, index).run();
      }
      return reply(200, { role: "teacher", setup: false, rooms: await readRooms(env.DB), links: await links(env.DB), teacherToken });
    }
    if (path === "room") {
      if (!teacher) return reply(403, { error: "교사만 학급을 변경할 수 있습니다." });
      const id = Number(body.roomIndex);
      if (!Number.isInteger(id) || id < 0 || id > 1 || !validRoom(body.room, id))
        return reply(400, { error: "학급 자료를 확인하세요." });
      const incoming = body.room;
      const updated = await changeRoom(env.DB, id, (current) => ({
        ...current,
        phase: Math.max(current.phase, incoming.phase),
        model: incoming.model,
        config: incoming.config,
        feedback: incoming.feedback,
        assigned: current.assigned || incoming.assigned,
        students: current.students.map((s, i) => ({
          ...s,
          target: incoming.assigned && !current.assigned ? incoming.students[i].target : s.target,
          targetReason: incoming.assigned && !current.assigned ? incoming.students[i].targetReason : s.targetReason,
        })),
      }));
      return reply(200, { room: updated });
    }
    const id = teacher ? Number(body.roomIndex) : membership!.room_id;
    const index = teacher ? Number(body.studentIndex) : membership!.student_index;
    if (!Number.isInteger(id) || id < 0 || id > 1 || !Number.isInteger(index) || index < 0 || index >= 20 || !validStudent(body.student))
      return reply(400, { error: "학생 기록을 확인하세요." });
    const incoming = body.student;
    const updated = await changeRoom(env.DB, id, (current) => {
      const previous = current.students[index];
      if (incoming.step < previous.step) throw Error("stale");
      if (previous.step < 3 && incoming.step === 3 && current.phase !== 3) throw Error("closed");
      if (!teacher && current.phase === 4 && JSON.stringify([incoming.choice, incoming.reason, incoming.rows, incoming.explain, incoming.assessment, incoming.actions, incoming.step, incoming.log.slice(0, ids.length)]) !==
        JSON.stringify([previous.choice, previous.reason, previous.rows, previous.explain, previous.assessment, previous.actions, previous.step, previous.log.slice(0, ids.length)])) throw Error("closed");
      const students = [...current.students];
      const practiceCircuitOpened = previous.target && current.assigned
        ? previous.practiceCircuitOpened || (incoming.practiceCircuitOpened && !previous.reviewed && !previous.retest) || undefined
        : undefined;
      students[index] = { ...incoming, target: previous.target, targetReason: previous.targetReason, practiceCircuitOpened };
      return { ...current, students };
    });
    return reply(200, { student: updated.students[index] });
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400, { error: "요청 형식을 확인하세요." });
    if (error instanceof Error && ["stale", "closed", "conflict"].includes(error.message))
      return reply(409, { error: "학급 기록이 변경되었습니다. 새로고침 후 다시 시도하세요." });
    return reply(503, { error: "공유 학급 저장소를 확인할 수 없습니다. 잠시 후 다시 시도하세요." });
  }
}
