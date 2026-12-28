import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sharedApi, type SharedDb } from "../server/shared.ts";
import { makeSampleRooms } from "../src/sampleRooms.ts";

function database(): SharedDb {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("CREATE TABLE shared_rooms (id INTEGER PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0)");
  sqlite.exec("CREATE TABLE shared_student_links (token TEXT PRIMARY KEY, room_id INTEGER NOT NULL, student_index INTEGER NOT NULL, UNIQUE(room_id, student_index))");
  return {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      const wrap = (values: unknown[]) => ({
        async first<T>() { return (statement.get(...values as []) ?? null) as T | null; },
        async all<T>() { return { results: statement.all(...values as []) as T[] }; },
        async run() { return { meta: { changes: Number(statement.run(...values as []).changes) } }; },
      });
      return { ...wrap([]), bind: (...values: unknown[]) => wrap(values) };
    },
  };
}

const origin = "https://science.example";
const teacher = "teacher-id";
function request(path: string, token = "", body?: object, teacherRole = false) {
  return new Request(origin + "/api/shared/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      "content-type": "application/json",
      "x-science-lab": "1",
      ...(token ? { "x-student-token": token } : {}),
      ...(teacherRole ? { "oai-authenticated-user-id": teacher } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test("교사 시작 후 학생별 기록은 분리되고 교사 화면에는 저장 결과가 보인다", async () => {
  const env = { DB: database(), TEACHER_USER_ID: teacher };
  const initial = await sharedApi(request("session", "", undefined, true), env);
  assert.equal((await initial.json()).setup, true);
  const rooms = makeSampleRooms();
  const setup = await sharedApi(request("bootstrap", "", { rooms }, true), env);
  assert.equal(setup.status, 200);
  const links = (await setup.json()).links;
  assert.equal(links.length, 40);
  const token = links.find((link: { room_id: number; student_index: number }) => link.room_id === 0 && link.student_index === 0).token;
  const own = await sharedApi(request("session", token), env);
  const ownData = await own.json();
  assert.equal(ownData.role, "student");
  assert.equal(ownData.rooms.length, 1);
  assert.equal(ownData.rooms[0].students.length, 1);
  const ownerPreview = await sharedApi(request("session", token, undefined, true), env);
  assert.equal((await ownerPreview.json()).role, "student");
  const changed = structuredClone(ownData.rooms[0].students[0]);
  changed.reason = "저항을 같게 하면 전압이 높을수록 전류가 커져요.";
  const saved = await sharedApi(request("student", token, { roomIndex: 1, studentIndex: 19, student: changed }), env);
  assert.equal(saved.status, 200);
  const teacherView = await sharedApi(request("session", "", undefined, true), env);
  const all = await teacherView.json();
  assert.equal(all.rooms[0].students[0].reason, changed.reason);
  assert.equal(all.rooms[1].students[19].reason, rooms[1].students[19].reason);
  assert.equal((await (await sharedApi(request("session", "invalid"), env)).json()).role, "guest");
});

test("수업 종료 후 POE 내용 수정은 막고 과제 재확인은 저장한다", async () => {
  const env = { DB: database(), TEACHER_USER_ID: teacher };
  const rooms = makeSampleRooms();
  rooms[0].phase = 4;
  rooms[0].assigned = true;
  rooms[0].students[0] = structuredClone(rooms[1].students[0]);
  rooms[0].students[0].target = "voltage";
  const setup = await sharedApi(request("bootstrap", "", { rooms }, true), env);
  const token = (await setup.json()).links[0].token;
  const own = (await (await sharedApi(request("session", token), env)).json()).rooms[0].students[0];
  const edited = structuredClone(own);
  edited.reason = "수정된 예측";
  assert.equal((await sharedApi(request("student", token, { student: edited }), env)).status, 409);
  const opened = { ...own, practiceCircuitOpened: true };
  assert.equal((await sharedApi(request("student", token, { student: opened }), env)).status, 200);
  const retest = structuredClone(own);
  retest.practice = { ...retest.log[0], stage: "연습" };
  retest.reviewed = true;
  retest.retest = { ...retest.log[0], stage: "독립 재확인" };
  assert.equal((await sharedApi(request("student", token, { student: retest }), env)).status, 200);
  const saved = (await (await sharedApi(request("session", "", undefined, true), env)).json()).rooms[0].students[0];
  assert.equal(saved.reviewed, true);
  assert.equal(saved.practiceCircuitOpened, true);
  assert.equal(saved.retest.stage, "독립 재확인");
});

test("교사 인증 없이는 학급을 초기화하거나 수정할 수 없다", async () => {
  const env = { DB: database(), TEACHER_USER_ID: teacher };
  const rooms = makeSampleRooms();
  assert.equal((await sharedApi(request("bootstrap", "", { rooms }), env)).status, 403);
  const malformed = structuredClone(rooms);
  malformed[0].students.pop();
  assert.equal((await sharedApi(request("bootstrap", "", { rooms: malformed }, true), env)).status, 400);
  assert.equal((await (await sharedApi(request("session", "", undefined, true), env)).json()).setup, true);
});

test("교사 정리 단계에는 학생의 형성평가 제출을 막고 교사가 열면 저장한다", async () => {
  const env = { DB: database(), TEACHER_USER_ID: teacher };
  const rooms = makeSampleRooms();
  rooms[0].phase = 2;
  const enrolled = rooms[0].students[0];
  enrolled.step = 2;
  const setup = await sharedApi(request("bootstrap", "", { rooms }, true), env);
  const token = (await setup.json()).links[0].token;
  const student = { ...enrolled, step: 3, explain: "형성평가 답안" };
  assert.equal((await sharedApi(request("student", token, { student }), env)).status, 409);
  assert.equal((await sharedApi(request("room", "", { roomIndex: 0, room: { ...rooms[0], phase: 3 } }, true), env)).status, 200);
  assert.equal((await sharedApi(request("student", token, { student }), env)).status, 200);
});

test("교사 링크로 로그인 없이 학급을 관리하고 공개 주소와 학생 링크는 기존 권한을 유지한다", async () => {
  const teacherToken = "t".repeat(43);
  const env = { DB: database(), TEACHER_USER_ID: teacher, TEACHER_OWNER_EMAIL: "owner@example.com", TEACHER_LINK_TOKEN: teacherToken };
  const withTeacherLink = (path: string, value: string, body?: object, studentToken = "") => {
    const req = request(path, studentToken, body);
    req.headers.set("x-teacher-token", value);
    return req;
  };
  const setup = await sharedApi(withTeacherLink("bootstrap", teacherToken, { rooms: makeSampleRooms() }), env);
  assert.equal(setup.status, 200);
  const state = await setup.json();
  assert.equal(state.teacherToken, undefined);
  assert.equal((await sharedApi(withTeacherLink("room", teacherToken, { roomIndex: 0, room: { ...state.rooms[0], phase: 4 } }), env)).status, 200);
  const teacherSession = await (await sharedApi(withTeacherLink("session", teacherToken), env)).json();
  assert.equal(teacherSession.rooms[0].phase, 4);
  const owner = await (await sharedApi(request("session", "", undefined, true), env)).json();
  assert.equal(owner.teacherToken, teacherToken);
  const signedInOwner = request("session");
  signedInOwner.headers.set("oai-authenticated-user-email", "owner@example.com");
  assert.equal((await (await sharedApi(signedInOwner, env)).json()).role, "guest");
  signedInOwner.headers.set("oai-authenticated-user-id", "site-specific-id");
  assert.equal((await (await sharedApi(signedInOwner, env)).json()).teacherToken, teacherToken);
  const badLink = withTeacherLink("session", "x".repeat(43));
  assert.equal((await (await sharedApi(badLink, env)).json()).role, "guest");
  const student = await (await sharedApi(withTeacherLink("session", teacherToken, undefined, state.links[0].token), env)).json();
  assert.equal(student.role, "student");
  assert.equal(student.teacherToken, undefined);
  assert.equal(student.rooms[0].students.length, 1);
});
