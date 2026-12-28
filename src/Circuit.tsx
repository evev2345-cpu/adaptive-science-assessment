import { groups } from "./inquiry.ts";
import { useState } from "react";
import {
  CircuitBoard,
  RotateCcw,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  ChartNoAxesCombined,
  Table2,
} from "lucide-react";
import { amps, type Point } from "./engine.ts";
import type { Student } from "./classroom.ts";
const format = (p: Point) => Number(amps(p.v, p.r).toFixed(3));
export function Circuit({
  s,
  save,
  editable,
}: {
  s: Student;
  save: () => void;
  editable: boolean;
}) {
  const [lock, setLock] = useState(""),
    [graph, setGraph] = useState(false);
  const p = s.actions.at(-1) ?? { v: 3, r: 6 };
  const change = (n: Point) => {
    s.actions.push(n);
    save();
  };
  const [selected, select] = useState("");
  const series = [...groups(s.rows, "v"), ...groups(s.rows, "r")];
  const active = series.find((g) => g.label === selected) ?? series[0];
  const axes = active?.axis ?? "v";
  const points = active?.points ?? [];
  const ymax = Math.max(1, ...points.map(format));
  return (
    <div className="stack">
      {editable && (
        <section>
          <div className="row">
            <h2>
              <CircuitBoard /> 회로 실험실
            </h2>
            <button
              className="quiet"
              onClick={() => {
                setLock("");
                change({ v: 3, r: 6 });
              }}
            >
              <RotateCcw size={16} /> 처음 값으로
            </button>
          </div>
          <div className="board">
            <svg
              viewBox="0 0 560 242"
              role="img"
              aria-label={`직류 회로 전류 ${format(p)} A`}
            >
              <defs>
                <linearGradient id="cell" x2="1" y2="0">
                  <stop stopColor="#2049bd" />
                  <stop offset=".4" stopColor="#548bff" />
                  <stop offset="1" stopColor="#1946b9" />
                </linearGradient>
                <linearGradient id="res" x2="0" y2="1">
                  <stop stopColor="#cc8f4c" />
                  <stop offset=".33" stopColor="#ffe4ac" />
                  <stop offset="1" stopColor="#dea566" />
                </linearGradient>
              </defs>
              <rect
                x="99"
                y="60"
                width="362"
                height="137"
                rx="17"
                stroke="#334661"
                strokeWidth="6"
                fill="none"
              />
              <rect
                className="flow"
                x="99"
                y="60"
                width="362"
                height="137"
                rx="17"
                stroke="#59d8ff"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="3 37"
                fill="none"
                style={{
                  animationDuration:
                    Math.max(0.25, 1.1 / Math.sqrt(amps(p.v, p.r))) + "s",
                }}
              />
              <g
                textAnchor="middle"
                fontWeight="700"
                fontSize="16"
                fill="#223758"
              >
                <text x="280" y="30">
                  저항 {p.r} Ω
                </text>
                <rect
                  x="223"
                  y="44"
                  width="114"
                  height="32"
                  rx="12"
                  fill="url(#res)"
                  stroke="#b47e43"
                />
                {[
                  ...String(p.r < 10 ? p.r * 10 : p.r)
                    .split("")
                    .map(
                      (d) =>
                        [
                          "#1c1917",
                          "#81422e",
                          "#d94634",
                          "#ec8425",
                          "#facc15",
                          "#139050",
                          "#2c55c9",
                          "#863ab8",
                          "#797979",
                          "#fff",
                        ][+d],
                    ),
                  p.r < 10 ? "#bd8b20" : "#1c1917",
                  "#bd8b20",
                ].map((color, i) => (
                  <rect
                    key={i}
                    x={[239, 257, 275, 311][i]}
                    y="44"
                    width="8"
                    height="32"
                    fill={color}
                    opacity=".9"
                  />
                ))}
                <rect
                  x="91"
                  y="80"
                  width="16"
                  height="12"
                  rx="3"
                  fill="#667b9c"
                />
                <rect
                  x="77"
                  y="88"
                  width="44"
                  height="83"
                  rx="7"
                  fill="url(#cell)"
                />
                <path
                  d="M77 111V95Q77 88 84 88H114Q121 88 121 95V111Z"
                  fill="#ffb23f"
                />
                <text x="99" y="106" fontSize="20">
                  +
                </text>
                <text x="99" y="162" fill="white" fontSize="20">
                  −
                </text>
                <text x="39" y="123">
                  전압
                </text>
                <text x="39" y="146" fill="#265de1">
                  {p.v} V
                </text>
                <circle
                  cx="461"
                  cy="128"
                  r="34"
                  fill="white"
                  stroke="#2863eb"
                  strokeWidth="5"
                />
                <text x="461" y="138" fill="#245ee5" fontSize="29">
                  A
                </text>
                <rect
                  x="186"
                  y="104"
                  width="188"
                  height="52"
                  rx="14"
                  fill="white"
                  stroke="#c5d9fa"
                />
                <text x="222" y="136" fill="#506581">
                  전류
                </text>
                <text x="304" y="139" fontSize="26" fill="#215de4">
                  {amps(p.v, p.r).toFixed(3).replace(/0$/, "")} A
                </text>
                <path d="M162 51l14 9-14 9M392 188l-14 9 14 9" fill="#334661" />
              </g>
            </svg>
          </div>
          <div className="controls">
            {(["v", "r"] as const).map((k) => (
              <div key={k}>
                <div className="row">
                  <strong>
                    {k === "v" ? "전압" : "저항"}{" "}
                    <button
                      className="mini"
                      aria-label={(k === "v" ? "전압" : "저항") + " 고정"}
                      aria-pressed={lock === k}
                      onClick={() => setLock(lock === k ? "" : k)}
                    >
                      {lock === k ? <LockKeyhole /> : <LockKeyholeOpen />}
                    </button>
                  </strong>
                  <b>
                    {p[k]} {k === "v" ? "V" : "Ω"}
                  </b>
                </div>
                <input
                  type="range"
                  aria-label={k === "v" ? "전압" : "저항"}
                  min="1"
                  max="12"
                  value={p[k]}
                  disabled={lock === k}
                  style={{
                    background: `linear-gradient(to right,#306af6 ${((p[k] - 1) * 100) / 11}%,#e1e7f1 0)`,
                  }}
                  onChange={(e) => change({ ...p, [k]: +e.target.value })}
                />
                <small className="row">
                  1<span>12</span>
                </small>
              </div>
            ))}
          </div>
          <button
            className="pale wide"

            onClick={() => {
              s.rows.push({ ...p });
              save();
            }}
          >
            <Plus /> 측정값 기록
          </button>
        </section>
      )}
      <section>
        <div className="row">
          <h2>
            측정 기록 <em>{s.rows.length}</em>
          </h2>
          <div className="tabs">
            {[<Table2 />, <ChartNoAxesCombined />].map((icon, i) => (
              <button
                key={i}
                className={+graph === i ? "active" : ""}
                onClick={() => setGraph(!!i)}
              >
                {icon}
                {i ? "그래프" : "표"}
              </button>
            ))}
          </div>
        </div>
        {!graph ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["회차", "전압 (V)", "저항 (Ω)", "전류 (A)"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                  {editable && <th>기록 관리</th>}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((a, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{a.v}</td>
                    <td>{a.r}</td>
                    <td>{format(a)}</td>
                    {editable && (
                      <td>
                        <button type="button" className="quiet" aria-label={`${i + 1}회차 측정 삭제`} onClick={() => {
                          s.rows.splice(i, 1);
                          save();
                        }}>삭제</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !active ? (
          <p>한 값만 바꿔 두 번 기록하면 비교 그래프가 나타나요.</p>
        ) : (
          <>
            <label>
              비교할 조건{" "}
              <select
                aria-label="비교할 조건"
                value={active.label}
                onChange={(e) => select(e.target.value)}
              >
                {series.map((g) => (
                  <option key={g.label}>{g.label}</option>
                ))}
              </select>
            </label>
            <svg
              viewBox="0 0 500 230"
              aria-label={active.label + " 전류 그래프"}
            >
              <path d="M50 20V165H475" stroke="#8794aa" fill="none" />
              <text x="4" y="15">
                전류 (A)
              </text>
              <text x="8" y="36">
                {ymax}
              </text>
              {[0, 3, 6, 9, 12].map((n) => (
                <text key={n} x={50 + n * 34} textAnchor="middle" y="187">
                  {n}
                </text>
              ))}
              <text x="254" textAnchor="middle" y="217">
                {axes === "v" ? "전압 (V)" : "저항 (Ω)"}
              </text>
              {points.map((a, i) => (
                <circle
                  key={i}
                  cx={50 + a[axes] * 34}
                  cy={165 - (format(a) / ymax) * 135}
                  r="5"
                  fill="#2563eb"
                >
                  <title>
                    {a.v} V / {a.r} Ω / {format(a)} A
                  </title>
                </circle>
              ))}
            </svg>
            <small>
              {points
                .map(
                  (p) =>
                    p[axes] +
                    (axes === "v" ? " V" : " Ω") +
                    " → " +
                    format(p) +
                    " A",
                )
                .join("　")}
            </small>
          </>
        )}
        {!graph && !s.rows.length && (
          <p className="center">측정값을 기록하면 여기에 나타나요.</p>
        )}
      </section>
      <small>
        이 실험은 이상적인 직류 회로를 사용해요. 실제 회로의 내부 저항이나
        발열은 계산에 넣지 않아요. 측정값은 반올림해서 소수 셋째 자리까지 보여
        줘요.
      </small>
    </div>
  );
}
