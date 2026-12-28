import { Review } from "./LocalAI.tsx";
import { concepts, ids } from "./content.ts";
import { learningState, next } from "./classroom.ts";
import { status, statuses, type Evidence } from "./engine.ts";
import {
  calculationFeedback,
  conceptualChanges,
  advice,
  change,
  groups,
  pointText,
  verdict,
} from "./inquiry.ts";
import { observations } from "./observations.ts";
import { bank, probes } from "./bank.ts";
import type { Props } from "./Worksheet.tsx";

function Answer({ e, stage }: { e: Evidence; stage: string }) {
  const [answer, reason, ...extra] = e.response.split(" · ");
  const question = [...bank[e.id], probes[e.id]].find((q) => q.text === e.prompt);
  const selection = question && reason ? [
    answer === question.answer
      ? `고른 답 ‘${answer}’은 이 문항의 정답과 일치합니다.`
      : `고른 답 ‘${answer}’은 정답 ‘${question.answer}’과 다릅니다.`,
    reason === question.why
      ? `선택한 이유 ‘${reason}’는 이 문항의 기준 이유와 일치합니다.`
      : reason === question.trap
        ? `선택한 이유 ‘${reason}’에서 개념 혼동을 먼저 확인할 필요가 있습니다.`
        : `선택한 이유 ‘${reason}’만으로는 이 문항의 기준 이유를 확인하기 어렵습니다.`,
  ].join(" ") : undefined;
  return (
    <article className="answer">
      <h4>
        <em>{stage}</em> {concepts[e.id].label}
      </h4>
      <p>{e.prompt}</p>
      <p>
        선택한 답 · <b>{answer}</b>
      </p>
      {reason && <p>선택한 이유 · {reason}</p>}
      {extra.length > 0 && (
        <>
          <small>직접 쓴 설명</small>
          <blockquote>{extra.join(" · ")}</blockquote>
        </>
      )}
      {e.priorClaim && (
        <small>직접 밝힌 이전 생각 · {e.priorClaim}</small>
      )}
      <b>
        {verdict(e)} · {e.mark}
      </b>
      {e.verification && <em>{e.verification}</em>}
      <details>
        <summary>판정 근거 보기</summary>
        {e.quote && e.response.includes(e.quote) && <blockquote>“{e.quote}”</blockquote>}
        {selection && <p>{selection}</p>}
        {e.note && <p>{e.note}</p>}
        {!selection && !e.note && <p>저장된 문항과 선택 응답만으로는 세부 판정 근거를 확인할 수 없습니다.</p>}
        <small>
          {e.model ?? "규칙 채점"} · {concepts[e.id].label}
        </small>
      </details>
    </article>
  );
}

export function LearningRecord({
  s,
  room,
  diagnose,
}: Pick<Props, "s" | "room" | "diagnose">) {
  const submitted = s.step === 3;
  const obs = submitted ? observations(s, !s.log[0]?.model) : undefined;
  const follow = room.phase === 3 ? next(s, room.config) : undefined;
  const focus =
    s.target ??
    follow?.id ??
    room.config.required.find(
      (id) => learningState(room, s, id, true) !== statuses[0],
    );
  return (
    <div className="record">
      {submitted && (
        <>
          <h3>개념별 기록</h3>
          {room.config.required.map((id) => {
            const checked = s.retest?.id === id && s.target === id;
            const before = learningState(room, s, id);
            const after = learningState(room, s, id, true);
            return (
              <div className="row wrap result" key={id}>
                <b>{concepts[id].label}</b>
                <span>수업 · {before}</span>
                {room.phase === 4 &&
                  status(s.log, id, room.config.min) !== before && (
                    <small>
                      종료 직전 · {status(s.log, id, room.config.min)}
                    </small>
                  )}
                {id === "data" && (
                  <small>
                    변인 통제 문항 근거 ·{" "}
                    {s.log
                      .slice(ids.length)
                      .concat(s.retest ? [s.retest] : [])
                      .some((e) => e.id === "data" && e.mark === "근거 있음")
                      ? "있음"
                      : "미확인"}
                    {" / "}관찰 후 설명 속 측정값 비교 ·{" "}
                    {obs?.verified.size ? "확인" : "미확인"}
                  </small>
                )}
                {checked && (
                  <strong className={before === after ? "" : "changed"}>
                    재확인 후 · {after}
                    {before === after ? " (동일)" : ""}
                  </strong>
                )}
              </div>
            );
          })}
          {calculationFeedback(s).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {conceptualChanges(room, s).length > 0 && (
            <div className="reflection">
              <h4>개념 변화 추적</h4>
              {conceptualChanges(room, s).map((tr) => (
                <div key={tr.id}>
                  <b>
                    {concepts[tr.id].label} · {tr.outcome}
                    {tr.subReason ? ` (${tr.subReason})` : ""}
                  </b>
                  {tr.before && <p>이전 생각 · {tr.before}</p>}
                  {tr.after && <p>수업 근거 · {tr.after}</p>}
                  {tr.additionalEvidence && tr.additionalEvidence.length > 0 && (
                    <p>
                      수업 내 추가 적용 · {tr.additionalEvidence.join(" / ")}
                    </p>
                  )}
                  {tr.transfer && <p>독립 재확인 적용 · {tr.transfer}</p>}
                  <small>{tr.summary}</small>
                </div>
              ))}
            </div>
          )}
          {focus && (
            <div className="reflection">
              <b>지도 제안 · {concepts[focus].label}</b>
              <p>{advice(room, s, focus)}</p>
              {follow && <small>다음 확인 문항 · {follow.text}</small>}
            </div>
          )}
        </>
      )}
      {s.target && (
        <>
          <p>과제 배정 사유 · {s.targetReason ?? concepts[s.target].label}</p>
          <p>보충 연습 회로 · <strong>{s.practiceCircuitOpened ? "펼쳐 봄" : "열람 기록 없음"}</strong></p>
          <small>회로를 펼친 여부만 표시하며 판정과 집계에는 반영하지 않습니다.</small>
        </>
      )}
      {s.step > 0 && (
        <>
          <h3>예측에서 설명까지</h3>
          <h4>예측 · {s.choice}</h4>
          <blockquote>{s.reason}</blockquote>
        </>
      )}
      {s.rows.length > 0 && (
        <>
          <h4>관찰 · 기록한 조건 비교</h4>
          {(["v", "r"] as const).map((axis) => {
            const comparisons = groups(s.rows, axis);
            const cited = obs?.verified.get(axis);
            return (
              <div key={axis} className="comparison">
                <b>{axis === "v" ? "전압" : "저항"} 변화</b>
                {comparisons.length ? (
                  comparisons.map((g) => (
                    <p key={g.label}>
                      {g.label} · {g.points.map(pointText).join(" / ")}
                    </p>
                  ))
                ) : (
                  <p>직접 비교할 측정 쌍 없음</p>
                )}
                {submitted && (
                  <small>
                    {cited
                      ? "고정 조건이 같은 측정값과 일치하는 설명 · “" + cited + "”"
                      : comparisons.length
                        ? "비교할 기록은 있지만, 설명 원문에서 기록과 일치하는 두 수치를 확인하지 못했습니다."
                        : "한 조건만 바꾼 측정 쌍이 없어 설명의 수치를 대조할 수 없습니다."}
                  </small>
                )}
              </div>
            );
          })}
        </>
      )}
      {(s.actions.length > 0 || s.rows.length > 0) && (
        <details>
          <summary>전체 조작 및 측정 기록</summary>
          <p>조작 · {s.actions.map(pointText).join(" / ")}</p>
          <p>측정 · {s.rows.map(pointText).join(" / ")}</p>
        </details>
      )}
      {submitted && (
        <>
          <h4>수업에서 제출한 서술 답안</h4>
          <blockquote>{s.explain}</blockquote>
          <p className="notice">전압 관계 비교 · {change(s)}</p>
          <Review room={room} s={s} diagnose={diagnose} />
          {s.log.slice(ids.length).map((e, i) => (
            <Answer key={i} e={e} stage={"후속 " + (i + 1)} />
          ))}
        </>
      )}
      {s.practice && <Answer e={s.practice} stage="연습 · 집계 제외" />}
      {s.retest && <Answer e={s.retest} stage="독립 재확인" />}
      {!s.step && !s.target && <p>아직 제출한 예측이 없습니다.</p>}
    </div>
  );
}
