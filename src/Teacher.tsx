import { LocalSettings, Review } from "./LocalAI.tsx";
import { useEffect, useRef, useState } from "react";
import {
  summary,
  learningState,
  phases,
  assign,
  stageProgress,
  openNext,
  type Room,
} from "./classroom.ts";
import { statuses, rubricRevision } from "./engine.ts";
import { concepts, ids } from "./content.ts";
import type { Props } from "./Worksheet.tsx";
export const nameOf = (i: number) => "학생 " + String(i + 1).padStart(2, "0");
function ClassReview({ room, diagnose }: Pick<Props, "room" | "diagnose">) {
  const submitted = room.students.filter((s) => s.step === 3);
  const pending = submitted.filter(
    (s) =>
      s.log[0]?.model !== room.model || s.log[0]?.revision !== rubricRevision,
  );
  const [active, setActive] = useState("");
  const [failures, setFailures] = useState<string[]>([]);
  const [stopping, stop] = useState(false);
  const running = useRef(false);
  useEffect(
    () => () => {
      running.current = false;
    },
    [],
  );
  async function start() {
    if (running.current || active) return;
    running.current = true;
    stop(false);
    setFailures([]);
    for (const student of pending) {
      if (!running.current) break;
      const name = nameOf(room.students.indexOf(student));
      setActive(name);
      try {
        await diagnose(student);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "분석 실패";
        setFailures((prev) => [...prev, name + " · " + reason]);
      }
    }
    running.current = false;
    setActive("");
    stop(false);
  }
  if (!submitted.length) return null;
  const done = submitted.length - pending.length;
  return (
    <section className="class-review">
      <div className="row wrap">
        <h2>학급 일괄 재진단</h2>
        {active ? (
          <button
            className="pale"
            disabled={stopping}
            onClick={() => {
              running.current = false;
              stop(true);
            }}
          >
            {stopping ? "중단 대기 중" : "현재 학생까지 분석하고 중단"}
          </button>
        ) : (
          pending.length > 0 && (
            <button className="primary" onClick={start}>
              Gemma로 {pending.length}명 재진단
            </button>
          )
        )}
      </div>
      <p aria-live="polite">
        {room.model} · 제출자 {submitted.length}명 중 {done}명 분석 완료
        {active && " · " + active + " 분석 중"}
      </p>
      <progress
        max={submitted.length}
        value={done}
        aria-label="학급 분석 진행률"
      />
      <p>
        미제출자와 같은 모델·같은 진단 기준으로 분석한 학생은 제외합니다. 한
        명씩 결과를 저장하고 학급 집계에 반영합니다. 이전 진단은 응답 이력에
        남습니다.
      </p>
      {failures.length > 0 && (
        <div role="alert">
          실패한 답안은 기존 결과를 유지합니다. 원인을 확인하고 남은 학생만 다시
          분석하세요.
          {failures.map((f) => (
            <div key={f}>{f}</div>
          ))}
        </div>
      )}
    </section>
  );
}
export function Teacher({
  room,
  save,
  rooms,
  diagnose,
}: Props & { rooms: Room[] }) {
  const { students, config: c, phase } = room,
    closed = phase === 4;
  const a = summary(room),
    after = summary(room, true);
  const common = after.stats.filter((x) => x.suspects >= 2);
  const suggestion =
    common.map((x) => concepts[x.id].rule).join(" ") ||
    "두 측정값을 비교할 때 무엇을 일정하게 유지했는지 함께 이야기해 보세요.";
  const { count, remaining } = stageProgress(room);
  const [draft, set] = useState<string>();
  return (
    <div className="stack">
      <section className="lesson">
        <div className="row wrap">
          <h2>
            수업 진행 <em>{room.model ?? "테스트용 Mock AI"}</em>
          </h2>
          {closed ? (
            <b>종료 · 결과 저장됨</b>
          ) : (
            <>
              <strong aria-live="polite">
                {phases[phase]} {phase === 3 ? "완료" : "제출"} {count} /{" "}
                {students.length}명
              </strong>
            </>
          )}
        </div>
        {!closed && (
          <>
            <ol className="track">
              {phases.slice(0, 4).map((label, i) => (
                <li
                  key={label}
                  aria-current={i === phase ? "step" : undefined}
                  className={i < phase ? "past" : ""}
                >
                  {i + 1}. {label} {i === phase && "진행 중"}
                </li>
              ))}
            </ol>
            <div className="row wrap">
              <small>
                {remaining
                  ? remaining +
                    "명은 아직 진행 중입니다. 단계가 열려도 이전 활동부터 제출해야 합니다."
                  : "모두 제출했습니다."}
              </small>
              <div className="row wrap">
                {phase < 3 && (
                  <button
                    className="primary"
                    onClick={() => {
                      if (
                        remaining &&
                        !confirm(
                          remaining +
                            "명이 아직 제출하지 않았습니다. " +
                            phases[phase + 1] +
                            " 단계를 열까요? 미제출 학생은 이전 활동부터 이어갑니다.",
                        )
                      )
                        return;
                      openNext(room);
                      save();
                    }}
                  >
                    {phases[phase + 1]} 단계 열기
                  </button>
                )}
                <button
                  className="pale"
                  onClick={() => {
                    if (
                      confirm(
                        "수업을 종료하고 결과를 저장할까요? 이후에는 응답을 변경할 수 없습니다.",
                      )
                    ) {
                      room.phase = 4;
                      save();
                    }
                  }}
                >
                  수업 종료 및 저장
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {!closed && <LocalSettings room={room} save={save} />}
      {!closed && room.model && (
        <ClassReview key={room.model} room={room} diagnose={diagnose} />
      )}
      <div className="metrics">
        {[
          ["참여 학생", a.participating + " / " + students.length],
          ["설명 제출", a.submitted + "명"],
          ["설명 미제출", students.length - a.submitted + "명"],
          [
            "추가 확인 · 판독 불가",
            a.submitted
              ? Math.round(
                  (after.pending * 100) / a.submitted / c.required.length,
                ) + "%"
              : "—",
          ],
        ].map(([t, v]) => (
          <section key={t}>
            {t}
            <h2>{v}</h2>
          </section>
        ))}
      </div>
      <section>
        <h2>개념별 이해 현황</h2>
        <p>
          수업 제출자 기준 ·{" "}
          {room.assigned
            ? "수업 종료 시점 → 독립 재확인 반영 후입니다. 연습 답안은 제외합니다."
            : "추가 확인 비율은 제출한 필수 항목 전체를 기준으로 계산합니다."}
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>세부 진단 항목</th>
                {statuses.map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {after.stats.map((x, row) => (
                <tr key={x.id}>
                  <td>{concepts[x.id].label}</td>
                  {x.counts.map((v, i) => {
                    const before = a.stats[row].counts[i];
                    return (
                      <td key={i}>
                        {room.assigned && <span>{before} → </span>}
                        <strong
                          className={before !== v ? "changed" : undefined}
                        >
                          {v}명
                        </strong>
                        {i === 0 && (
                          <small>
                            {" "}
                            (
                            {a.submitted
                              ? Math.round((v / a.submitted) * 100)
                              : 0}
                            %)
                          </small>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>공통 오개념 후보</h2>
        {common.length ? (
          common.map((x) => (
            <p key={x.id}>
              {concepts[x.id].error} · {x.suspects}명
            </p>
          ))
        ) : (
          <p>두 명 이상에게서 발견된 후보가 없습니다.</p>
        )}
        <h4>규칙 기반 학급 피드백 제안</h4>
        <textarea
          aria-label="피드백"
          value={draft ?? (room.feedback || suggestion)}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="pale"
          onClick={() => {
            room.feedback = (draft ?? (room.feedback || suggestion)).trim();
            save();
          }}
        >
          검토 후 학생 화면에 적용
        </button>
        {room.feedback && <p>적용됨 · {room.feedback}</p>}
      </section>
      <section>
        <h2>보충 과제</h2>
        <p>
          필수 항목 전체 도달 · 제출자 {a.submitted}명 중 수업 {a.achieved}명 →
          재확인 반영 {after.achieved}명
        </p>
        {room.assigned ? (
          <p>
            배부 완료 · 독립 재확인 제출{" "}
            {students.filter((s) => s.retest).length} / {students.length}명
          </p>
        ) : (
          <button
            className="primary"
            disabled={!closed}
            onClick={() => {
              assign(room);
              save();
            }}
          >
            수업 종료 후 전체 배부
          </button>
        )}
      </section>
      <section>
        <h2>학급별 결과 비교</h2>
        <p>
          각 학급의 필수 항목과 최소 근거 수에 따른 결과입니다. 미제출자는 도달
          집계에서 제외합니다.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "학급",
                  "필수 항목",
                  "최소 근거",
                  "제출 / 전체",
                  "수업 도달",
                  "과제 반영 후",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => {
                const before = summary(r);
                return (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td>
                      {r.config.required
                        .map((id) => concepts[id].label)
                        .join(", ")}
                    </td>
                    <td>{r.config.min}</td>
                    <td>
                      {before.submitted} / {r.students.length}
                    </td>
                    <td>{before.achieved}명</td>
                    <td>
                      {r.assigned ? summary(r, true).achieved + "명" : "미배부"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <details>
          <summary>활동별 진단 설정</summary>
          <fieldset disabled={closed}>
            {ids.map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={c.required.includes(id)}
                  onChange={(e) => {
                    if (e.target.checked) c.required.push(id);
                    else if (c.required.length > 1)
                      c.required = c.required.filter((x) => x !== id);
                    save();
                  }}
                />
                {concepts[id].label}{" "}
              </label>
            ))}
            <p>
              최소 근거 수{" "}
              <select
                value={c.min}
                onChange={(e) => {
                  c.min = +e.target.value;
                  save();
                }}
              >
                {[1, 2].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>{" "}
              최대 후속 문항 수{" "}
              <select
                value={c.max}
                onChange={(e) => {
                  c.max = +e.target.value;
                  save();
                }}
              >
                {Array.from({ length: 11 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </p>
            변경 즉시 기존 응답에도 적용됩니다.
          </fieldset>
        </details>
      </section>
      <section>
        <h2>응답 및 진단 이력</h2>
        {students.map((s, i) => (
          <details key={i}>
            <summary>
              {nameOf(i)} ·{" "}
              {s.step ? phases[s.step - 1] + " 제출" : "예측 미제출"}{" "}
              {s.step === 3 && " · " + (s.log[0]?.model ?? "Mock AI")}
              {s.target && " / 과제 " + concepts[s.target].label}
            </summary>
            {s.target && (
              <p>
                배정 사유 · {s.targetReason ?? concepts[s.target].label}{" "}
                {s.step === 3 && (
                  <>
                    {" "}
                    · {learningState(room, s, s.target)} →{" "}
                    {learningState(room, s, s.target, true)}
                  </>
                )}
              </p>
            )}
            {s.step > 0 && (
              <p>
                예측 · {s.choice} — {s.reason}
              </p>
            )}
            <p>
              조작 기록 ·{" "}
              {s.actions.map((a) => a.v + " V " + a.r + " Ω").join(" → ")}
            </p>
            <p>
              측정 · {s.rows.map((a) => a.v + " V " + a.r + " Ω").join(", ")}
            </p>
            {s.step === 3 && <Review room={room} s={s} diagnose={diagnose} />}
            {[...s.log.slice(ids.length), s.practice, s.retest].map(
              (e, j) =>
                e && (
                  <p key={j}>
                    {j === Math.max(0, s.log.length - ids.length)
                      ? "연습"
                      : j > Math.max(0, s.log.length - ids.length)
                        ? "재확인"
                        : "수업"}{" "}
                    [{e.id}] {e.prompt}
                    <br />
                    {e.response} →{" "}
                    {e.correct === null
                      ? ""
                      : e.correct
                        ? "정답 · "
                        : "오답 · "}
                    {e.mark} · {e.model ?? "규칙 채점"}
                    {e.quote && (
                      <>
                        <br />
                        근거 · “{e.quote}”
                      </>
                    )}
                    {e.note && (
                      <>
                        <br />
                        {e.note}
                      </>
                    )}
                  </p>
                ),
            )}
          </details>
        ))}
      </section>
    </div>
  );
}
