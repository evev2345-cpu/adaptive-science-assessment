import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import {
  Atom,
  BookOpen,
  LayoutDashboard,
  GraduationCap,
  ChevronRight,
  CloudCheck,
  FlaskConical,
} from "lucide-react";
import "@fontsource-variable/noto-sans-kr";
import "./style.css";
import { mock } from "./mock.ts";
import type { Attempt } from "./attempt.ts";
import type { Evidence } from "./engine.ts";
import {
  analyze,
  checkAttemptApi,
  isDiagnosisLog,
  isEvidence,
} from "./LocalAI.tsx";
import { unit, ids } from "./content.ts";
import { makeRoom, type Student, type Room } from "./classroom.ts";
import {
  DEMO_ACTIVE_ROOM,
  isCompetitionDemoRoom,
  makeCompetitionActiveRoom,
  makeCompetitionClosedRoom,
  makeCompetitionDemoRooms,
} from "./demoRooms.ts";
import { Circuit } from "./Circuit.tsx";
import { Teacher, nameOf } from "./Teacher.tsx";
import { Worksheet, Homework } from "./Worksheet.tsx";
const key = "science.demo.v2";
function read(): Room[] {
  const saved = localStorage.getItem(key);
  if (saved) {
    const parsed: Room[] = JSON.parse(saved);
    // Preserve custom/test storage while appending competition demo rooms for existing default classrooms.
    if (
      parsed.some((r) => r.name === "2학년 1반") &&
      parsed.some((r) => r.name === "2학년 2반") &&
      !parsed.some((r) => isCompetitionDemoRoom(r.name))
    ) {
      return [...parsed, ...makeCompetitionDemoRooms()];
    }
    return parsed;
  }
  const legacy: Room[] = JSON.parse(
    localStorage.getItem("science.demo.v1") ?? "null",
  ) ?? [makeRoom("2학년 1반", true)];
  return [
    makeRoom("2학년 2반", false),
    ...legacy.map((r) => ({
      ...r,
      name: r.name === "2학년 2반" ? "2반 (이전 수업)" : r.name,
    })),
    ...makeCompetitionDemoRooms(),
  ];
}
function App() {
  const [rooms, set] = useState(read),
    [mode, M] = useState(0),
    [index, I] = useState(0),
    [group, G] = useState(0),
    [pending, setPending] = useState(0);
  const busy = pending > 0;
  const room = rooms[group],
    s = room.students[index];
  useEffect(() => {
    const sync = () => set(read());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  // Scroll only when a new activity opens, never on a text edit.
  useEffect(() => {
    if (mode !== 2 && window.matchMedia("(max-width: 860px)").matches)
      window.scrollTo(0, 0);
  }, [
    mode,
    group,
    index,
    s.step,
    s.log.length,
    s.reviewed,
    !!s.practice,
    !!s.retest,
    room.phase,
  ]);
  function save() {
    // A teacher may leave a confirmation dialog open while students submit.
    const latest = read();
    const current = latest[group];
    if (mode === 2) {
      if (current.phase <= room.phase) {
        const assigning = room.assigned && !current.assigned;
        latest[group] = {
          ...room,
          assigned: room.assigned || current.assigned,
          students: assigning ? room.students : current.students,
        };
      }
    } else if (
      mode === 1 ||
      (current.phase < 4 && current.students[index].step <= s.step)
    ) {
      current.students[index] = s;
    }
    localStorage.setItem(key, JSON.stringify(latest));
    set(latest);
  }
  function resetDemo() {
    if (!isCompetitionDemoRoom(room.name)) return;
    if (
      !confirm(
        `현재 시연 학급(${room.name})만 초기 상태로 복원할까요?\n기존 2학년 1·2반과 다른 학급 데이터는 그대로 유지됩니다.`,
      )
    )
      return;
    const latest = read();
    const target = latest[group];
    if (!target || !isCompetitionDemoRoom(target.name)) return;
    const fresh =
      target.name === DEMO_ACTIVE_ROOM
        ? makeCompetitionActiveRoom()
        : makeCompetitionClosedRoom();
    if (target.model) fresh.model = target.model;
    latest[group] = fresh;
    localStorage.setItem(key, JSON.stringify(latest));
    set(latest);
    I(0);
  }
  async function diagnose(student: Student) {
    const model = room.model;
    const position = room.students.indexOf(student);
    if (!model || room.phase === 4 || position < 0 || student.step < 2)
      throw Error("진단 설정을 확인하세요.");
    const snapshot = JSON.stringify(student);
    const before = read()[group];
    if (
      before.phase === 4 ||
      before.model !== model ||
      JSON.stringify(before.students[position]) !== snapshot
    )
      throw Error("수업 또는 답안이 변경되어 요청을 건너뛰었습니다.");
    setPending((n) => n + 1);
    const audience = mode === 2 ? "teacher" : "student";
    let evidence: Evidence[];
    try {
      evidence = await analyze(model, student, audience);
    } finally {
      setPending((n) => Math.max(0, n - 1));
    }
    if (!isDiagnosisLog(evidence)) {
      throw Error(
        audience === "student"
          ? "AI 응답 형식을 확인할 수 없습니다. 잠시 후 다시 제출하거나 선생님께 문의해 주세요."
          : "AI 서버 응답 형식이 올바르지 않습니다. 기존 결과를 유지했습니다.",
      );
    }
    const latest = read(),
      target = latest[group],
      current = target.students[position];
    if (
      target.phase === 4 ||
      target.model !== model ||
      JSON.stringify(current) !== snapshot
    )
      throw Error("수업 또는 답안이 변경되어 분석 결과를 적용하지 않았습니다.");
    if (current.step === 3)
      (current.prior ??= []).push(current.log.slice(0, ids.length));
    current.log = [...evidence, ...current.log.slice(ids.length)];
    current.step = 3;
    localStorage.setItem(key, JSON.stringify(latest));
    set(latest);
  }
  async function submitAnswer(input: Attempt) {
    const {
      question,
      answer,
      reason,
      context: { stage },
    } = input;
    const snapshot = JSON.stringify(s);
    const model = room.model;
    setPending((n) => n + 1);
    let result: Evidence;
    try {
      result = model
        ? await checkAttemptApi(model, input, "student")
        : mock.check(question, answer, reason);
    } finally {
      setPending((n) => Math.max(0, n - 1));
    }
    if (!isEvidence(result)) {
      throw Error(
        "AI 응답 형식을 확인할 수 없습니다. 잠시 후 다시 제출하거나 선생님께 문의해 주세요.",
      );
    }
    const latest = read();
    const current = latest[group],
      student = current.students[index];
    if (
      current.phase !== room.phase ||
      current.model !== model ||
      JSON.stringify(current.config) !== JSON.stringify(room.config) ||
      JSON.stringify(student) !== snapshot
    )
      throw Error(
        "수업이나 답변이 바뀌어 저장하지 않았습니다. 현재 문항을 확인하세요.",
      );
    if (stage === "후속") student.log.push(result);
    else if (stage === "연습") student.practice = result;
    else student.retest = result;
    localStorage.setItem(key, JSON.stringify(latest));
    set(latest);
  }
  const props = { room, s, save, diagnose, submitAnswer };
  const observing = s.step === 1 && room.phase >= 1 && room.phase < 4;
  const explaining = s.step === 2 && room.phase >= 2 && room.phase < 4;
  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <span>
              <Atom />
            </span>
            사이언스랩
          </div>
          <nav aria-label="주요 메뉴">
            {["수업 활동", "보충 과제", "교사 대시보드"].map((t, i) => (
              <button
                className={mode === i ? "selected" : ""}
                key={i}
                disabled={busy}
                onClick={() => M(i)}
              >
                {[<FlaskConical />, <BookOpen />, <LayoutDashboard />][i]}
                {t}
              </button>
            ))}
          </nav>
          <div className="user">
            <em>데모</em>
            <select
              aria-label="학급"
              value={group}
              disabled={busy}
              onChange={(e) => {
                G(+e.target.value);
                I(0);
              }}
            >
              {rooms.map((x, i) => (
                <option value={i} key={i}>
                  {x.name}
                </option>
              ))}
            </select>
            {mode !== 2 && (
              <>
                <GraduationCap />
                <select
                  aria-label="학생"
                  value={index}
                  disabled={busy}
                  onChange={(e) => I(+e.target.value)}
                >
                  {room.students.map((_, i) => (
                    <option key={i} value={i}>
                      {nameOf(i)}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </header>
      <main>
        <div className="crumb">
          중학교 과학 ② <ChevronRight />
          {unit.chapter} <ChevronRight /> {unit.standard}
        </div>
        <div className="row title">
          <h1>{mode === 2 ? "학급 대시보드" : unit.title}</h1>
          <small>
            <CloudCheck /> 이 브라우저에 저장
          </small>
        </div>
        <div key={group + "-" + index}>
          {mode === 2 ? (
            <Teacher
              {...props}
              rooms={rooms}
              resetDemo={isCompetitionDemoRoom(room.name) ? resetDemo : undefined}
              selectRoom={(roomIndex) => {
                G(roomIndex);
                I(0);
              }}
              openLiveStudent={() => {
                I(0);
                M(0);
              }}
            />
          ) : mode === 1 ? (
            <Homework {...props} />
          ) : (
            <div
              className={observing || explaining ? "layout" : "single-stage"}
            >
              {(observing || explaining) && (
                <Circuit s={s} save={save} editable={observing} />
              )}
              <Worksheet {...props} />
            </div>
          )}
        </div>
        <footer>
          가상 학급 전용 · {room.model ?? "Mock AI (테스트용)"} · 결과는
          선생님의 확인이 필요해요. 이름이나 개인정보는 적지 마세요.
          <br />
          {unit.curriculum} 교육과정 · 세부 진단 항목은 시연용입니다.
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
