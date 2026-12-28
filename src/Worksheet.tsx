import { calculationFeedback, advice, change, excerpt } from "./inquiry.ts";

import { useTask, type Diagnose } from "./LocalAI.tsx";
import { attempt, type Attempt, type Stage } from "./attempt.ts";
import { useId, useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardList,
  Lightbulb,
  ChevronRight,
} from "lucide-react";
import {
  blank,
  assignmentGroup,
  learningState,
  next,
  submitStage,
  ready,
  type Room,
  type Student,
} from "./classroom.ts";
import {
  concepts,
  ids,
  predictions,
  promptP,
  explainTitle,
  explainTask,
} from "./content.ts";
import { bank, type Question } from "./bank.ts";
import { Circuit } from "./Circuit.tsx";

import type { Mark, statuses } from "./engine.ts";

// Keep assessment keys and stored evidence in their original vocabulary.
const resultText = {
  "이해 근거 확보": "답에서 이해한 점이 잘 드러났어요",
  "추가 확인 필요": "조금 더 확인해 볼게요",
  "오개념 의심": "헷갈린 부분이 있을 수 있어요",
  "보충 지도 필요": "선생님과 함께 다시 살펴봐요",
  "판독 불가": "답의 뜻을 파악하기 어려웠어요",
} satisfies Record<(typeof statuses)[number], string>;
const answerText = {
  "근거 있음": "답과 이유가 잘 연결됐어요.",
  "정성적 근거":
    "어떻게 달라지는지 설명했어요. 얼마나 달라지는지도 생각해 보세요.",
  "근거 부족": "이 답만으로는 생각한 이유를 충분히 알기 어려워요.",
  "계산 실수": "계산 과정과 단위를 다시 확인해 보세요.",
  "개념 오류 의심":
    "헷갈린 부분이 있을 수 있어요. 문제의 조건을 다시 읽어 보세요.",
  "판독 불가": "답의 뜻을 파악하기 어려웠어요. 선생님과 함께 살펴봐요.",
} satisfies Record<Mark, string>;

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
  const { run, busy, error, seconds } = useTask();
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
              이 개념에 대해 전에 쓴 답도 함께 살펴봐요. · {room.model}
            </small>
          </>
        )}
        <button
          className="primary wide"
          aria-busy={busy}
          disabled={!a || !r || busy}
          onClick={() =>
            run(() => submitAnswer(attempt(s, q, stage, a, r, explanation)))
          }
        >
          {busy ? "답과 이유를 살펴보고 있어요…" : "응답 제출"} <ArrowRight />
        </button>
      </fieldset>
      {busy && (
        <p role="status" className="busy-note">
          AI가 답과 이유를 살펴보고 있어요. 잠시만 기다려 주세요. 화면을 옮기지
          마세요.
        </p>
      )}
      {busy && room.model && (
        <p role="status">
          처음에는 모델을 불러오는 데 시간이 걸려요. · {seconds}초
        </p>
      )}
      {error && (
        <p role="alert">{error} 답을 제출하지 못했어요. 다시 제출해 주세요.</p>
      )}
    </>
  );
}
function PracticeCircuit({ s, save }: Pick<Props, "s" | "save">) {
  const [circuit, setCircuit] = useState(blank);
  const [open, setOpen] = useState(false);
  const id = useId();
  function toggle() {
    if (!open && !s.practiceCircuitOpened) {
      s.practiceCircuitOpened = true;
      save();
    }
    setOpen(!open);
  }
  return (
    <div>
      <button type="button" className="pale" aria-expanded={open} aria-controls={id} onClick={toggle}>
        {open ? "연습 회로 닫기" : "연습 회로 펼치기"}
      </button>
      <div id={id} hidden={!open}>
        {open && <Circuit s={circuit} save={() => setCircuit({ ...circuit })} editable />}
      </div>
    </div>
  );
}

export function Homework({ s, room, save, submitAnswer }: Props) {
  const id = s.target;
  if (!room.assigned || !id)
    return (
      <section>
        <h2>보충 과제</h2>
        <p>
          {room.assigned
            ? "이번에 받은 과제는 없어요."
            : "아직 과제가 없어요. 선생님이 과제를 보내면 여기에서 풀 수 있어요."}
        </p>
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
            ? "힌트 없이 새 문제 풀기"
            : s.practice
              ? "연습 문제 풀이"
              : assignmentGroup(room, s) === "도달 후 복습"
                ? "복습"
                : s.step === 3
                  ? "보충 연습"
                  : "기본 연습"}
      </h2>
      {!s.reviewed && !s.retest && <PracticeCircuit s={s} save={save} />}
      {s.retest ? (
        <>
          <p>
            답을 저장했어요. 선생님이 연습 문제와 새 문제의 답을 함께 살펴볼
            거예요.
          </p>
          <p className="notice">
            {s.step === 3 && (
              <>
                수업을 마쳤을 때 · {resultText[learningState(room, s, id)]}
                <br />
              </>
            )}
            새 문제를 푼 뒤 · {resultText[learningState(room, s, id, true)]}
          </p>
          <p>
            새 문제에서 쓴 답 · {s.retest.response}
            <br />
            {s.retest.verification === "교사 확인"
              ? "직접 쓴 설명은 선생님과 함께 확인해 봐요."
              : answerText[s.retest.mark]}
          </p>
          <small>{s.retest.model ?? "테스트용 규칙 채점"}</small>
          <div className="reflection">
            <h4>다시 살펴볼 생각</h4>
            {s.practice && (
              <>
                <small>연습할 때 고른 답과 이유</small>
                <blockquote>{s.practice.response}</blockquote>
              </>
            )}
            <p>{advice(room, s, id)}</p>
          </div>
          {s.retest.note && (
            <details>
              <summary>답에 대한 의견 보기</summary>
              {s.retest.note}
            </details>
          )}
        </>
      ) : s.practice && !s.reviewed ? (
        <>
          <h3>{s.practice.prompt}</h3>
          <p>내가 쓴 답 · {s.practice.response}</p>
          {s.practice.note && (
            <details>
              <summary>답에 대한 의견 보기</summary>
              {s.practice.note}
            </details>
          )}
          <p className="notice">
            정답 · {bank[id][2].answer}
            <br />
            {concepts[id].rule}
          </p>
          <p>
            다음에는 힌트와 연습 회로 없이 새 문제를 풀어요. 연습 문제는 결과에
            포함되지 않아요.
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
  const k = s.step;
  const remainingQuestion = next(s, room.config);
  const q = room.phase === 3 ? remainingQuestion : undefined;
  const closed = room.phase === 4;
  const waiting = !closed && room.phase < [0, 1, 3, 3][k];
  const assessmentDone = k === 3 && !remainingQuestion;
  const followCount = s.log.slice(ids.length).length;
  const { run, busy, error, seconds } = useTask();
  const advance = () => {
    if (k === 2 && room.model) {
      s.assessment = "exit-v1";
      save();
      return run(() => diagnose(s));
    }
    submitStage(s, room);
    save();
  };
  return (
    <section className="sheet">
      <div className="row">
        <h2>
          <ClipboardList /> {k >= 2 && !waiting ? "형성평가" : "탐구 활동지"}
        </h2>
        <small>
          {closed
            ? "수업 종료"
            : waiting
              ? "다음 활동 대기"
              : assessmentDone
                ? "형성평가 완료"
                : q
                  ? "형성평가 · 추가 질문"
                  : k === 2 ? "형성평가 · 공통 문항" : `${k + 1} / 2 탐구 단계`}
        </small>
      </div>
      <div className="steps">
        {["예측", "관찰", "형성평가"].map((t, i) => {
          const done = i === 2 ? assessmentDone : k > i;
          return (
          <div
            key={i}
            className={
              done ? "done" : !waiting && !closed && Math.min(k, 2) === i ? "now" : ""
            }
            aria-current={!done && !waiting && !closed && Math.min(k, 2) === i ? "step" : undefined}
          >
            <b>{done ? <Check size={16} aria-label="완료" /> : i + 1}</b>
            {t}
            {i < 2 && <ChevronRight size={16} />}
          </div>
          );
        })}
      </div>
      {k === 3 && !waiting && (
        <small>
          형성평가 답안 확인 · {s.log[0]?.model ?? "테스트용 Mock AI"} · 선생님이
          결과를 다시 살펴볼 거예요.
        </small>
      )}
      {waiting ? (
        <div role="status">
          <h3>{k === 1 ? "예측을 제출했어요." : "관찰 기록을 제출했어요."}</h3>
          <p>{k === 1
            ? "선생님이 관찰을 열면 실험을 시작해요."
            : "선생님과 실험 결과를 비교하고 개념을 정리해요. 형성평가가 열리면 이 화면에서 시작할 수 있어요."}</p>
          <p className="notice">
            나의 예측 · {s.choice}
            <br />
            {s.reason}
          </p>
          {k >= 2 && <p>측정 기록 {s.rows.length}개를 제출했어요.</p>}
        </div>
      ) : closed || (k === 3 && !q) ? (
        <>
          <h3>{closed ? "수업이 끝났어요." : "형성평가까지 마쳤어요."}</h3>
          {!closed && k === 3 && followCount < room.config.max && (
            <p role="status">답변을 확인했어요. 지금은 추가로 풀 문항이 없어요. 추가 문항을 {followCount}개 풀었어요.</p>
          )}
          {k === 3 ? (
            <>
              <div className="reflection">
                <h4>내 생각은 어떻게 달라졌을까요?</h4>
                <small>처음 예측</small>
                <blockquote>
                  {s.choice} · {s.reason}
                </blockquote>
                <small>형성평가에 쓴 답과 이유</small>
                <blockquote>{s.explain}</blockquote>
                <p>{change(s)}</p>
                {calculationFeedback(s).map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
                <small>
                  내 답과 진단 기록을 바탕으로 만든 안내예요. · 규칙 기반
                </small>
              </div>
              {room.config.required.map((id) => (
                <div className="result" key={id}>
                  <p className="row wrap">
                    {concepts[id].label}
                    <b>{resultText[learningState(room, s, id, true)]}</b>
                  </p>
                  {excerpt(s, id) && (
                    <blockquote>내 답에서 · {excerpt(s, id)}</blockquote>
                  )}
                  <small>{advice(room, s, id)}</small>
                </div>
              ))}
            </>
          ) : (
            <p>형성평가를 제출하지 못해서 이번 수업의 평가 결과가 없어요.</p>
          )}
          {room.assigned && s.target && (
            <p className="notice">
              {s.retest
                ? "보충 과제에서 새 문제의 결과를 볼 수 있어요."
                : "‘보충 과제’에서 " +
                  concepts[s.target].label +
                  " 문제를 풀어 보세요."}
            </p>
          )}
        </>
      ) : k === 3 && q ? (
        <>
          <h3>형성평가 · 생각을 한 번 더 확인해요</h3>
          <em>추가 문제 {followCount + 1}번째 · 최대 {room.config.max}문항</em>
          <p><strong>{concepts[q.id].label}</strong> 개념을 한 번 더 확인해요.</p>
          <small>최대 문항 수는 상한이에요. 답변에 따라 더 일찍 끝날 수 있어요.</small>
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
                    저항을 6 Ω으로 고정하고 전압이 3 V일 때와 6 V일 때 각각
                    ‘측정값 기록’을 눌러 주세요.
                  </p>
                  {[3, 6].map((v) => (
                    <p className="row" key={v}>
                      {v} V · 6 Ω{" "}
                      <b>
                        {s.rows.some((p) => p.v === v && p.r === 6)
                          ? "기록했어요"
                          : "기록해 주세요"}
                      </b>
                    </p>
                  ))}
                  <h3>선택 탐구 · 저항만 바꿔 볼까요?</h3>
                  <p>
                    이번에는 전압을 6 V로 고정해요. 저항이 6 Ω일 때의 기록과
                    비교할 수 있게 12 Ω에서도 기록해 보세요.
                  </p>
                  <p className="row">
                    6 V · 12 Ω{" "}
                    <b>
                      {s.rows.some((p) => p.v === 6 && p.r === 12)
                        ? "기록했어요"
                        : "선택"}
                    </b>
                  </p>
                  <div className="tip">
                    <Lightbulb />
                    자물쇠를 누르면 해당 값을 고정할 수 있어요.
                  </div>
                </>
              ) : (
                <>
                  <h3>{explainTitle}</h3>
                  <p>{explainTask}</p>
                  <p>교실에서 정리한 내용을 바탕으로 이 공통 문항에 답과 이유를 써 주세요.</p>
                  {s.rows.some((p) => p.v === 6 && p.r === 12) && (
                    <p>
                      저항만 바꾼 두 기록도 비교해 보세요. 저항과 전류를 단위와
                      함께 써 주세요.
                    </p>
                  )}
                </>
              )}
            </>
          )}
          {k !== 1 && (
            <>
              <textarea
                disabled={busy}
                aria-label={k ? "형성평가 답과 이유" : "예측 이유"}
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
              {(k ? s.explain : s.reason).length > 0 &&
                !(k ? s.explain : s.reason).trim() && (
                  <small role="status">
                    공백 외에 {k ? "설명을" : "예측한 이유를"} 한 글자 이상 적어
                    주세요.
                  </small>
                )}
              <small className="counter">
                {(k ? s.explain : s.reason).length} / 500
              </small>
            </>
          )}
          <button
            className="wide primary"
            aria-busy={busy}
            disabled={busy || !ready(s, room)}
            onClick={advance}
          >
            {busy
              ? "예측과 설명을 살펴보고 있어요…"
              : ["예측 제출", "관찰 기록 제출", "형성평가 제출"][k]}
            <ArrowRight />
          </button>
          {!busy && (k === 0 || k === 2) && (
            <small className="submit-hint">
              제출하면 수정할 수 없어요. 짧아도 괜찮으니 내 생각대로 적어 보세요.
            </small>
          )}
          {busy && (
            <p role="status" className="busy-note">
              AI가 예측과 설명을 살펴보고 있어요. 잠시만 기다려 주세요. 화면을
              옮기지 마세요.
            </p>
          )}
        </>
      )}
      {busy && room.model && (
        <p role="status">
          처음에는 모델을 불러오는 데 시간이 걸려요. · {seconds}초
        </p>
      )}
      {error && (
        <p role="alert">
          {error} 작성한 설명은 저장돼 있어요. 다시 제출해 주세요.
        </p>
      )}
    </section>
  );
}
