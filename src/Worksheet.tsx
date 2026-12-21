import { useTask, type Diagnose } from "./LocalAI.tsx";
import { attempt, type Attempt, type Stage } from "./attempt.ts";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardList,
  Lightbulb,
  ChevronRight,
} from "lucide-react";
import {
  phases,
  learningState,
  next,
  submitStage,
  ready,
  type Room,
  type Student,
} from "./classroom.ts";
import {
  concepts,
  predictions,
  promptP,
  explainTitle,
  explainTask,
} from "./content.ts";
import { bank, type Question } from "./bank.ts";

export type Props = {
  diagnose: Diagnose;
  submitAnswer: (input: Attempt) => Promise<void>;
  s: Student;
  room: Room;
  save: () => void;
};
function Choices({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="choices">
      {items.map((item) => (
        <button
          key={item}
          aria-pressed={value === item}
          onClick={() => onChange(item)}
        >
          <i />
          {item}
        </button>
      ))}
    </div>
  );
}
function Quiz({
  q,
  stage,
  s,
  room,
  submitAnswer,
}: Pick<Props, "s" | "room" | "submitAnswer"> & { q: Question; stage: Stage }) {
  const { run, busy, error } = useTask();
  const [explanation, setExplanation] = useState("");
  const [a, A] = useState(""),
    [r, R] = useState("");
  const order = (x: string, y: string) =>
    [x, y].sort((a, b) => a.localeCompare(b, "ko")).concat("모르겠다");
  return (
    <>
      <fieldset disabled={busy}>
        <h3>{q.text}</h3>
        <Choices items={order(q.answer, q.wrong)} value={a} onChange={A} />
        <h4>그렇게 생각한 이유는 무엇인가요?</h4>
        <Choices items={order(q.why, q.trap)} value={r} onChange={R} />
        {room.model && (
          <>
            <h4>내 설명 (선택)</h4>
            <textarea
              aria-label="추가 설명"
              placeholder="선택한 이유를 내 말로 설명해 보세요."
              value={explanation}
              maxLength={500}
              onChange={(e) => setExplanation(e.target.value)}
            />
            <small>
              이 개념의 이전 응답과 함께 {room.model}에서 분석합니다.
            </small>
          </>
        )}
        <button
          className="primary wide"
          disabled={!a || !r || busy}
          onClick={() =>
            run(() => submitAnswer(attempt(s, q, stage, a, r, explanation)))
          }
        >
          {busy ? "처리 중…" : "응답 제출"} <ArrowRight />
        </button>
      </fieldset>
      {error && (
        <p role="alert">{error} 답안은 제출되지 않았습니다. 다시 시도하세요.</p>
      )}
    </>
  );
}
export function Homework({ s, room, save, submitAnswer }: Props) {
  const id = s.target;
  if (!room.assigned || !id)
    return (
      <section>
        <h2>보충 과제</h2>
        <p>아직 배부된 과제가 없습니다.</p>
      </section>
    );
  const index = s.practice ? 3 : 2;
  return (
    <section className="sheet">
      <h2>
        {concepts[id].label} ·{" "}
        {s.retest
          ? "과제 완료"
          : s.reviewed
            ? "독립 재확인"
            : s.practice
              ? "연습 해설"
              : "보충 연습"}
      </h2>
      {s.retest ? (
        <>
          <p>
            응답이 저장되었습니다. 연습과 재확인 결과는 선생님이 검토합니다.
          </p>
          <p className="notice">
            {s.step === 3 ? "수업 → 재확인" : "연습 후 재확인"} ·{" "}
            {s.step === 3 && learningState(room, s, id) + " → "}
            {learningState(room, s, id, true)}
          </p>
          <p>
            {s.retest.model ?? "규칙 채점"} · {s.retest.mark}
          </p>
          {s.retest.note && <p>{s.retest.note}</p>}
        </>
      ) : s.practice && !s.reviewed ? (
        <>
          <h3>{s.practice.prompt}</h3>
          <p>나의 응답 · {s.practice.response}</p>
          {s.practice.note && <p>{s.practice.note}</p>}
          <p className="notice">
            정답 · {bank[id][2].answer}
            <br />
            {concepts[id].rule}
          </p>
          <button
            className="primary"
            onClick={() => {
              s.reviewed = true;
              save();
            }}
          >
            새 문제로 확인하기
          </button>
        </>
      ) : (
        <>
          {!s.practice && (
            <details>
              <summary>힌트 보기</summary>
              {concepts[id].rule}
            </details>
          )}
          <Quiz
            key={index}
            q={bank[id][index]}
            stage={s.practice ? "재확인" : "연습"}
            s={s}
            room={room}
            submitAnswer={submitAnswer}
          />
        </>
      )}
    </section>
  );
}
export function Worksheet({ s, room, save, diagnose, submitAnswer }: Props) {
  const k = s.step,
    q = room.phase === 3 ? next(s, room.config) : undefined,
    closed = room.phase === 4;
  const waiting = !closed && k > room.phase;
  const { run, busy, error } = useTask();
  const advance = () => {
    if (k === 2 && room.model) return run(() => diagnose(s));
    submitStage(s, room);
    save();
  };
  return (
    <section className="sheet">
      <div className="row">
        <h2>
          <ClipboardList /> 탐구 활동지
        </h2>
        <small>
          {closed
            ? "수업 종료"
            : waiting
              ? "제출 완료"
              : k === 3
                ? "후속 진단"
                : `STEP 0${k + 1} / 03`}
        </small>
      </div>
      <div className="steps">
        {phases.slice(0, 3).map((t, i) => (
          <div
            key={i}
            className={
              k === i && !waiting && !closed ? "now" : k > i ? "done" : ""
            }
          >
            <b>{k > i ? <Check size={16} /> : "POE"[i]}</b>
            {t}
            {i < 2 && <ChevronRight size={16} />}
          </div>
        ))}
      </div>
      {(closed || (k === 3 && !waiting)) && (
        <small>
          {s.log[0]?.model ?? "테스트용 Mock AI"} · 선생님의 검토가 필요합니다.
        </small>
      )}
      {waiting ? (
        <div role="status">
          <h3>{phases[k - 1]} 제출을 마쳤어요.</h3>
          <p>
            선생님이 {phases[k]} 단계를 열 때까지 기다려 주세요. 이 화면에서
            자동으로 이어집니다.
          </p>
          <p className="notice">
            나의 예측 · {s.choice}
            <br />
            {s.reason}
          </p>
          {k >= 2 && <p>측정 기록 {s.rows.length}개를 제출했습니다.</p>}
          {k === 3 && <p>나의 설명 · {s.explain}</p>}
        </div>
      ) : closed || (k === 3 && !q) ? (
        <>
          <h3>{closed ? "수업이 종료되었습니다." : "활동을 마쳤습니다."}</h3>
          {k === 3 ? (
            <>
              {room.config.required.map((id) => (
                <p className="row" key={id}>
                  {concepts[id].label}
                  <b>{learningState(room, s, id, true)}</b>
                </p>
              ))}
            </>
          ) : (
            <p>미제출 상태로 저장되었습니다.</p>
          )}
        </>
      ) : k === 3 && q ? (
        <>
          <em>추가 확인 · {concepts[q.id].label}</em>
          <Quiz
            key={q.text}
            q={q}
            stage="후속"
            s={s}
            room={room}
            submitAnswer={submitAnswer}
          />
        </>
      ) : (
        <>
          {k === 0 ? (
            <>
              <h3>{promptP}</h3>
              <Choices
                items={predictions}
                value={s.choice}
                onChange={(v) => {
                  s.choice = v;
                  save();
                }}
              />
              <h4>그렇게 예측한 이유는 무엇인가요?</h4>
            </>
          ) : (
            <>
              <p className="notice">
                나의 예측 · {s.choice}
                <br />
                {s.reason}
              </p>
              {k === 1 ? (
                <>
                  <h3>전압을 바꾸고 전류를 관찰해 보세요.</h3>
                  <p>
                    저항을 6 Ω으로 고정하고 두 조건에서 측정값을 기록하세요.
                  </p>
                  {[3, 6].map((v) => (
                    <p className="row" key={v}>
                      {v} V · 6 Ω{" "}
                      <b>
                        {s.rows.some((p) => p.v === v && p.r === 6)
                          ? "기록 완료"
                          : "기록 대기"}
                      </b>
                    </p>
                  ))}
                  <div className="tip">
                    <Lightbulb />
                    자물쇠를 누르면 해당 값을 고정할 수 있어요.
                  </div>
                </>
              ) : (
                <>
                  <h3>{explainTitle}</h3>
                  <p>{explainTask}</p>
                </>
              )}
            </>
          )}
          {k !== 1 && (
            <>
              <textarea
                disabled={busy}
                aria-label={k ? "설명" : "예측 이유"}
                value={k ? s.explain : s.reason}
                maxLength={500}
                placeholder={
                  k
                    ? "관찰한 수치와 설명을 적어 주세요."
                    : "생각한 이유를 자유롭게 적어 보세요."
                }
                onChange={(e) => {
                  if (k) s.explain = e.target.value;
                  else s.reason = e.target.value;
                  save();
                }}
              />
              <small className="counter">
                {(k ? s.explain : s.reason).length} / 500
              </small>
            </>
          )}
          <button
            className="wide primary"
            disabled={busy || !ready(s, room)}
            onClick={advance}
          >
            {busy
              ? "Gemma 분석 중…"
              : ["예측 제출", "관찰 기록 제출", "설명 제출"][k]}
            <ArrowRight />
          </button>
        </>
      )}
      {error && (
        <p role="alert">
          {error} 설명은 저장되어 있습니다. 다시 제출해 주세요.
        </p>
      )}
      {room.feedback && (
        <p className="notice">선생님 피드백 · {room.feedback}</p>
      )}
    </section>
  );
}
