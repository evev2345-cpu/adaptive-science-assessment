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
import type { Props } from "./Worksheet.tsx";

function Answer({ e, stage }: { e: Evidence; stage: string }) {
  const [answer, reason, ...extra] = e.response.split(" · ");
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
        {e.quote && <blockquote>“{e.quote}”</blockquote>}
        <p>{e.note}</p>
        <small>
          {e.model ?? "규칙 채점"} · {e.id}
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
  const obs = submitted ? observations(s) : undefined;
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
              {conceptualChanges(room, s).map((tr) => {
                const lateConfirm =
                  tr.outcome === "초기 이해 확인" &&
                  tr.steps.length > 1 &&
                  tr.steps[0].mark !== "근거 있음";
                return (
                  <div key={tr.id}>
                    <b>
                      {concepts[tr.id].label} ·{" "}
                      {lateConfirm ? "후속 확인 도달" : tr.outcome}
                    </b>
                    {tr.before && <p>이전 생각 · {tr.before}</p>}
                    {tr.after && <p>수업 근거 · {tr.after}</p>}
                    {tr.transfer && <p>독립·추가 적용 · {tr.transfer}</p>}
                    <small>
                      {lateConfirm
                        ? "초기 설명에서는 근거가 부족했으나, 후속 문항에서 이해 근거가 확인되었습니다."
                        : tr.summary}
                    </small>
                  </div>
                );
              })}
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
        <p>과제 배정 사유 · {s.targetReason ?? concepts[s.target].label}</p>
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
                      ? "설명에서 확인한 수치 · “" + cited + "”"
                      : "설명에서 해당 측정 쌍을 확인하지 못했습니다."}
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
          <h4>관찰 뒤 설명</h4>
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
