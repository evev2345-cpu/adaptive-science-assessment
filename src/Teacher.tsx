import {
  ArrowRight,
  Users,
  ListChecks,
  MessageCircleQuestion,
} from "lucide-react";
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
  const checks = students.filter((s) => s.retest).length;
  const total = a.submitted * c.required.length;
  const delta = after.achieved - a.achieved;
  const focus = after.stats
    .map(({ id, counts }) => ({
      id,
      support: counts[3],
      suspect: counts[2],
      pending: counts[1] + counts[4],
    }))
    .sort(
      (x, y) =>
        y.support - x.support || y.suspect - x.suspect || y.pending - x.pending,
    )[0];
  const priorities: string[] = [
    statuses[3],
    statuses[2],
    statuses[1],
    statuses[4],
  ];
  const toReview = students
    .flatMap((student, i) => {
      if (student.step !== 3) return [];
      const state = learningState(room, student, focus.id, true);
      return state === statuses[0] ? [] : [{ i, state }];
    })
    .sort((a, b) => priorities.indexOf(a.state) - priorities.indexOf(b.state));
  const review = toReview.length;
  const [draft, set] = useState<string>();
  return (
    <div className="stack">
      <section className="overview" aria-label="학급 요약">
        <div className="metrics" aria-live="polite">
          <div>
            <h3>
              <ListChecks /> 필수 항목 전체 도달
            </h3>
            <strong>{after.achieved}명</strong> / 제출자 {a.submitted}명
            {room.assigned && (
              <em>
                수업 대비 {delta > 0 ? "+" : ""}
                {delta}명
              </em>
            )}
            <small>
              {room.assigned
                ? `수업 ${a.achieved}명 → 재확인 반영 ${after.achieved}명`
                : `항목마다 근거 ${c.min}개 이상 · 필수 ${c.required.length}개`}
            </small>
          </div>
          <div>
            <h3>
              <MessageCircleQuestion /> 추가 확인 · 판독 불가
            </h3>
            <strong>
              {total ? Math.round((after.pending * 100) / total) + "%" : "—"}
            </strong>
            <small>
              제출자의 필수 항목 {total}건 중 {after.pending}건
            </small>
          </div>
          <div>
            <h3>
              <Users /> 설명 제출
            </h3>
            <strong>{a.submitted}명</strong> / 전체 {students.length}명
            <small>
              참여 학생 {a.participating}명 · 설명 미제출{" "}
              {students.length - a.submitted}명
            </small>
          </div>
        </div>
        <div className="priority">
          <div className="row wrap">
            <b>
              {!a.submitted
                ? "아직 제출된 설명이 없습니다."
                : review
                  ? "먼저 살펴볼 개념 · " + concepts[focus.id].label
                  : "제출자 모두 필수 항목에 도달했습니다."}
            </b>
            {review > 0 && (
              <a href="#feedback">
                학급 피드백 검토 <ArrowRight />
              </a>
            )}
          </div>
          {review > 0 && (
            <>
              <small>
                보충 지도 필요 {focus.support}명 · 오개념 의심 {focus.suspect}명
                · 추가 확인 및 판독 불가 {focus.pending}명
              </small>
              <div className="links" aria-label="학생별 응답 바로가기">
                {toReview.map(({ i, state }) => {
                  const target = "student-" + i;
                  return (
                    <a
                      key={i}
                      title="응답 및 진단 이력 보기"
                      href={"#" + target}
                      onClick={() => {
                        const detail = document.getElementById(target);
                        if (detail instanceof HTMLDetailsElement)
                          detail.open = true;
                      }}
                    >
                      {nameOf(i)} · {state}
                    </a>
                  );
                })}
              </div>
            </>
          )}
          {!review && (
            <small>
              {!closed
                ? "아래에서 단계별 제출 상황을 확인하세요."
                : room.assigned
                  ? "아래에서 보충 과제 제출 현황을 확인하세요."
                  : "아래에서 보충 과제를 배부할 수 있습니다."}
            </small>
          )}
        </div>
      </section>
      <section className="lesson">
        <div className="row wrap">
          <h2 className="wrap">
            {closed ? "보충 과제" : "수업 진행"}{" "}
            <em>{room.model ?? "테스트용 Mock AI"}</em>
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
        {closed ? (
          <div className="row wrap assignment">
            {room.assigned ? (
              <>
                <strong>
                  배부 완료 · 독립 재확인 제출 {checks} / {students.length}명
                </strong>
                <span>
                  미제출 {students.length - checks}명 · 학급 전체 기준
                </span>
              </>
            ) : (
              <>
                <span>
                  학급 전체에 학생별로 한 개념씩 연습과 새 문제를 배부합니다.
                </span>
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
              </>
            )}
          </div>
        ) : (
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
      <section>
        <h2>
          개념별 이해 현황 <em>제출자 {a.submitted}명</em>
        </h2>
        <p>
          수업 제출자 기준 ·{" "}
          {room.assigned
            ? "수업 종료 시점 → 독립 재확인 반영 후입니다. 연습 답안은 제외합니다."
            : "추가 확인 비율은 제출한 필수 항목 전체를 기준으로 계산합니다."}
        </p>
        <div className="scroll">
          <table className="concept-table">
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
                  <td>
                    {concepts[x.id].label}
                    {room.assigned &&
                      x.counts[0] !== a.stats[row].counts[0] && (
                        <small>
                          도달 {x.counts[0] > a.stats[row].counts[0] ? "+" : ""}
                          {x.counts[0] - a.stats[row].counts[0]}명
                        </small>
                      )}
                  </td>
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
                        {i === 0 && a.submitted > 0 && (
                          <div className="meter" aria-hidden="true">
                            <div
                              style={{ width: (v / a.submitted) * 100 + "%" }}
                            />
                          </div>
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
      <section id="feedback">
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
      {!closed && <LocalSettings room={room} save={save} />}
      {!closed && room.model && (
        <ClassReview key={room.model} room={room} diagnose={diagnose} />
      )}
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
          <details id={"student-" + i} key={i}>
            <summary>
              {nameOf(i)} ·{" "}
              {s.step ? phases[s.step - 1] + " 제출" : "예측 미제출"}{" "}
              {s.step === 3 && " · " + (s.log[0]?.model ?? "Mock AI")}
              {s.target &&
                " / 과제 " +
                  concepts[s.target].label +
                  (s.retest ? " · 재확인 제출" : " · 재확인 미제출")}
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
