import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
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
import type { Student, Room } from "./classroom.ts";
import { makeSampleRooms } from "./sampleRooms.ts";
import {
  DEMO_ACTIVE_ROOM,
  isCompetitionDemoRoom,
  makeCompetitionActiveRoom,
  makeCompetitionClosedRoom,
} from "./demoRooms.ts";
import { Circuit } from "./Circuit.tsx";
import { Teacher, nameOf } from "./Teacher.tsx";
import { Worksheet, Homework } from "./Worksheet.tsx";
import {
  loadShared, bootstrapShared, saveSharedRoom, saveSharedStudent,
  storedStudentToken, studentTokenKey, teacherTokenKey, type SharedLink, type SharedSession,
} from "./sharedClient.ts";
const key = "science.classrooms.v3";
const demoMode = new URLSearchParams(location.search).get("demo");
const competitionDemo = demoMode === "1";
const recordingDemo = demoMode === "recording" && import.meta.env.DEV && !import.meta.env.VITE_SITE_GOOGLE;
const isolatedDemo = competitionDemo || recordingDemo;
const demoKey = recordingDemo ? "science.recording-demo.v2" : "science.competition-demo.v2";
const hostedShared = !!import.meta.env.VITE_SITE_GOOGLE && !competitionDemo;
function readLocal(): Room[] {
  if (isolatedDemo) {
    const saved = sessionStorage.getItem(demoKey);
    const rooms: Room[] = saved ? JSON.parse(saved) : makeSampleRooms();
    if (recordingDemo) {
      if (!saved) rooms[0].model = "gemma4:e4b";
      return rooms;
    }
    return rooms.map((room) => ({ ...room, model: undefined }));
  }
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) : makeSampleRooms();
}
function App() {
  const sharedCache = useRef<Room[] | null>(null);
  const pendingPatches = useRef(new Map<string, () => Promise<unknown>>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const syncing = useRef(false);
  const [saving, setSaving] = useState(false);
  const [role, setRole] = useState<"local" | "loading" | "guest" | "setup" | "teacher" | "student" | "error">(hostedShared ? "loading" : "local");
  const [shareError, setShareError] = useState("");
  const [studentNumber, setStudentNumber] = useState(1);
  const [links, setLinks] = useState<SharedLink[]>([]);
  const [teacherToken, setTeacherToken] = useState<string>();
  const [teacherLinkNotice, setTeacherLinkNotice] = useState("");
  const [rooms, set] = useState(readLocal),
    [mode, M] = useState(0),
    [index, I] = useState(0),
    [group, G] = useState(0),
    [pending, setPending] = useState(0);
  const busy = pending > 0;
  const room = rooms[group],
    s = room.students[index];
  function read(): Room[] {
    return sharedCache.current ? structuredClone(sharedCache.current) : readLocal();
  }
  function write(latest: Room[]) {
    if (role === "teacher" || role === "student") sharedCache.current = structuredClone(latest);
    else if (isolatedDemo) sessionStorage.setItem(demoKey, JSON.stringify(latest));
    else localStorage.setItem(key, JSON.stringify(latest));
    set(latest);
  }
  function applySession(session: SharedSession) {
    if (session.role === "teacher") {
      setLinks(session.links);
      setTeacherToken(session.teacherToken);
      if (session.setup) { setRole("setup"); return; }
      sharedCache.current = structuredClone(session.rooms);
      set(session.rooms); setRole("teacher"); M(2); G(0); I(0);
    } else if (session.role === "student") {
      sharedCache.current = structuredClone(session.rooms);
      set(session.rooms); setStudentNumber(session.number); setRole("student"); M(0); G(0); I(0);
    } else setRole("guest");
  }
  function queuePatch(id: string, action: () => Promise<unknown>) {
    if (role !== "teacher" && role !== "student") return;
    pendingPatches.current.set(id, action);
    setSaving(true);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void flushShared().catch(() => {}); }, 450);
  }
  function flushShared(): Promise<void> {
    clearTimeout(saveTimer.current);
    const entries = [...pendingPatches.current.entries()];
    pendingPatches.current.clear();
    if (!entries.length) return saveQueue.current;
    const work = saveQueue.current.catch(() => {}).then(async () => {
      syncing.current = true;
      for (let i = 0; i < entries.length; i++) {
        try { await entries[i][1](); }
        catch (error) {
          for (const [id, action] of entries.slice(i)) if (!pendingPatches.current.has(id)) pendingPatches.current.set(id, action);
          setShareError(error instanceof Error ? error.message : "공유 학급 저장에 실패했습니다.");
          throw error;
        }
      }
      setShareError("");
    }).finally(() => {
      syncing.current = false;
      if (!pendingPatches.current.size) setSaving(false);
    });
    saveQueue.current = work;
    return work;
  }
  useEffect(() => {
    if (!hostedShared) return;
    let active = true;
    loadShared(storedStudentToken()).then((session) => { if (active) applySession(session); })
      .catch(() => { if (active) { setRole("error"); setShareError("공유 학급에 연결할 수 없습니다. 다시 시도해 주세요."); } });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (hostedShared || isolatedDemo) return;
    const sync = () => set(readLocal());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (role !== "teacher" && role !== "student") return;
    const timer = setInterval(() => {
      if (busy || syncing.current || pendingPatches.current.size || document.activeElement?.matches("input, textarea, select, [contenteditable=true]")) return;
      void loadShared(role === "student" ? storedStudentToken() : "").then((session) => {
        if (session.role !== role || syncing.current || pendingPatches.current.size) return;
        const fresh = JSON.stringify(session.rooms);
        if (fresh !== JSON.stringify(sharedCache.current)) {
          sharedCache.current = structuredClone(session.rooms);
          set(session.rooms);
        }
      }).catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [role, busy, saving]);
  useEffect(() => {
    if (!busy && !saving) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, saving]);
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
    write(latest);
    if (role === "teacher" || role === "student") {
      if (mode === 2) {
        const copy = structuredClone(latest[group]);
        queuePatch("room:" + group, () => saveSharedRoom(group, copy));
      } else {
        const actual = role === "student" ? studentNumber - 1 : index;
        const copy = structuredClone(latest[group].students[index]);
        queuePatch("student:" + group + ":" + actual, () => saveSharedStudent(role === "student" ? storedStudentToken() : "", group, actual, copy));
      }
    }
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
    write(latest);
    if (role === "teacher") {
      const copy = structuredClone(latest[group]);
      queuePatch("room:" + group, () => saveSharedRoom(group, copy));
    }
    I(0);
  }
  async function diagnose(student: Student) {
    const model = room.model;
    const position = room.students.indexOf(student);
    if (!model || room.phase === 4 || position < 0 || student.step < 2 ||
        (student.step === 2 && room.phase !== 3))
      throw Error("진단 설정을 확인하세요.");
    if (role === "teacher" || role === "student") await flushShared();
    const snapshot = JSON.stringify(student);
    const before = read()[group];
    if (
      before.phase === 4 ||
      (student.step === 2 && before.phase !== 3) ||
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
      (student.step === 2 && target.phase !== 3) ||
      target.model !== model ||
      JSON.stringify(current) !== snapshot
    )
      throw Error("수업 또는 답안이 변경되어 분석 결과를 적용하지 않았습니다.");
    if (current.step === 3)
      (current.prior ??= []).push(current.log.slice(0, ids.length));
    current.log = [...evidence, ...current.log.slice(ids.length)];
    current.step = 3;
    write(latest);
    if (role === "teacher" || role === "student") {
      const actual = role === "student" ? studentNumber - 1 : position;
      const copy = structuredClone(current);
      queuePatch("student:" + group + ":" + actual, () => saveSharedStudent(role === "student" ? storedStudentToken() : "", group, actual, copy));
      await flushShared();
    }
  }
  async function submitAnswer(input: Attempt) {
    if (role === "teacher" || role === "student") await flushShared();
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
    write(latest);
    if (role === "teacher" || role === "student") {
      const actual = role === "student" ? studentNumber - 1 : index;
      const copy = structuredClone(student);
      queuePatch("student:" + group + ":" + actual, () => saveSharedStudent(role === "student" ? storedStudentToken() : "", group, actual, copy));
      await flushShared();
    }
  }
  const props = { room, s, save, diagnose, submitAnswer };
  const observing = s.step === 1 && room.phase >= 1 && room.phase < 4;
  const assessing = s.step === 2 && room.phase === 3;
  if (role === "loading") return <main className="shared-gate"><h1>공유 학급을 불러오는 중이에요.</h1></main>;
  if (role === "error") return <main className="shared-gate"><h1>공유 학급에 연결할 수 없어요.</h1><p>{shareError}</p><button onClick={() => location.reload()}>다시 연결</button></main>;
  if (role === "setup") return (
    <main className="shared-gate">
      <h1>공유 학급 시작하기</h1>
      <p>이 브라우저에 남아 있는 1·2반 기록(각 20명)을 가져오거나, 새 가상 학급으로 시작하세요. 한 번 시작하면 다른 기기에서도 같은 기록을 봅니다.</p>
      {shareError && <p role="alert">{shareError}</p>}
      <div className="row wrap">
        <button onClick={() => void bootstrapShared(readLocal()).then(applySession).catch((error) => setShareError(error.message))}>이 브라우저 기록 가져오기</button>
        <button className="pale" onClick={() => void bootstrapShared(makeSampleRooms()).then(applySession).catch((error) => setShareError(error.message))}>새 가상 학급 시작</button>
      </div>
    </main>
  );
  if (role === "guest") return (
    <main className="shared-gate">
      <h1>사이언스랩 학급 참여</h1>
      <p>학생은 받은 학생 링크를, 교사는 교사 전용 링크를 열어 주세요.</p>
      <p><a href="/?demo=1">가상 학급으로 체험하기 · Mock AI</a></p>
      <p>교사 링크를 처음 준비한다면 <a href="/signin-with-chatgpt?return_to=/" target="_top">사이트 소유자로 들어가기</a>를 눌러 주세요.</p>
    </main>
  );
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
            {(role === "student" ? ["수업 활동", "보충 과제"] : ["수업 활동", "보충 과제", "교사 대시보드"]).map((t, i) => (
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
            <em>{role === "local" ? "데모" : role === "teacher" ? "교사 · 공유 학급" : "학생 · 공유 학급"}</em>
            {role !== "student" && <select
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
            </select>}
            {mode !== 2 && (
              <>
                <GraduationCap />
                {role === "student" ? <strong>{nameOf(studentNumber - 1)}</strong> : <select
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
                </select>}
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
            <CloudCheck /> {competitionDemo ? "체험용 Mock AI · 이 탭에 저장" : recordingDemo ? "녹화용 가상 학급 · 이 탭에 저장" : role === "local" ? "이 브라우저에 저장" : saving ? "공유 학급에 저장 중" : "공유 학급에 저장"}
          </small>
        </div>
        {role === "student" && <button className="pale" onClick={() => { localStorage.removeItem(studentTokenKey); location.reload(); }}>학생 링크 닫기</button>}
        {shareError && <div role="alert" className="shared-error">{shareError} <button className="pale" onClick={() => void flushShared().catch(() => {})}>저장 다시 시도</button></div>}
        {role === "teacher" && <details className="student-links">
          <summary>학생·교사 접속 링크</summary>
          {teacherToken && <>
            <p>교사 전용 링크가 있으면 학급 전체 기록을 보고 수업을 진행할 수 있어요. 담당 교사에게만 공유하세요.</p>
            <button className="pale" onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${location.origin}/#teach=${teacherToken}`);
                setTeacherLinkNotice("교사 전용 링크를 복사했어요.");
              } catch {
                setTeacherLinkNotice("링크를 복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.");
              }
            }}>교사 전용 링크 복사</button>
            <p role="status">{teacherLinkNotice}</p>
          </>}
          <p>각 학생에게 해당 학생 링크만 전달하세요. 학생 링크에서는 그 학생의 활동을 열 수 있어요.</p>
          <div className="student-link-grid">
            {links.filter((link) => link.room_id === group).map((link) => <button className="pale" key={link.token} onClick={() => void navigator.clipboard.writeText(`${location.origin}/#join=${link.token}`)}>{nameOf(link.student_index)} 링크 복사</button>)}
          </div>
        </details>}
        <div key={group + "-" + index}>
          {mode === 2 ? (
            <Teacher
              {...props}
              rooms={rooms}
              mockOnly={competitionDemo}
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
              className={observing || assessing ? "layout" : "single-stage"}
            >
              {(observing || assessing) && (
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
