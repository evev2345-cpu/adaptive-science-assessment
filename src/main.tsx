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
import { unit } from "./content.ts";
import { makeRoom, type Room } from "./classroom.ts";
import { Circuit } from "./Circuit.tsx";
import { Teacher, nameOf } from "./Teacher.tsx";
import { Worksheet, Homework } from "./Worksheet.tsx";
const key = "science.demo.v1";
function read(): Room[] {
  return (
    JSON.parse(localStorage.getItem(key) ?? "null") ?? [
      makeRoom("2학년 1반", true),
      makeRoom("2학년 2반", false),
    ]
  );
}
function App() {
  const [rooms, set] = useState(read),
    [mode, M] = useState(0),
    [index, I] = useState(0),
    [group, G] = useState(0);
  const room = rooms[group],
    s = room.students[index];
  useEffect(() => {
    const sync = () => set(read());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function save() {
    localStorage.setItem(key, JSON.stringify(rooms));
    set([...rooms]);
  }
  const props = { room, s, save };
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
          <nav>
            {["수업 활동", "보충 과제", "교사 대시보드"].map((t, i) => (
              <button
                className={mode === i ? "selected" : ""}
                key={i}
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
            <CloudCheck /> 자동 저장
          </small>
        </div>
        <div key={group + "-" + index}>
          {mode === 2 ? (
            <Teacher {...props} rooms={rooms} />
          ) : mode === 1 ? (
            <Homework {...props} />
          ) : (
            <div className="layout">
              <Circuit
                s={s}
                save={save}
                editable={
                  room.phase >= 1 &&
                  room.phase !== 4 &&
                  s.step < 3 &&
                  s.step <= room.phase
                }
              />
              <Worksheet {...props} />
            </div>
          )}
        </div>
        <footer>
          가상 학급 전용 · Mock AI는 테스트용 규칙으로 실제 학생의 이해도를
          판정하지 않습니다. 실명이나 개인정보를 입력하지 마세요.
          <br />
          {unit.curriculum} 교육과정 · 세부 진단 항목은 시연용입니다.
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
