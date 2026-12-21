import { useState, useEffect } from "react";
import type { Room } from "./classroom.ts";
import type { buildTeacherOverview } from "./teacherOverview.ts";
import { concepts, type Id } from "./content.ts";
import { guiding } from "./inquiry.ts";
import {
  briefing,
  types,
  lessons,
  alternatives,
  type Topic,
} from "./briefing.ts";

type Input = { topic: Topic; direct: number; selected: number; repeat: number };
function Question({ input, model }: { input: Input; model?: string }) {
  const [state, set] = useState<"idle" | "loading" | "A" | "B" | "failed">(
    "idle",
  );
  useEffect(() => {
    if (state !== "loading") return;
    const controller = new AbortController();
    let active = true;
    async function choose() {
      try {
        const res = await fetch("/api/local/briefing", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Science-Lab": "1" },
          body: JSON.stringify({ model, input }),
          signal: controller.signal,
        });
        const value = await res.json();
        if (active)
          set(
            res.ok && (value?.choice === "A" || value?.choice === "B")
              ? value.choice
              : "failed",
          );
      } catch {
        if (active) set("failed");
      }
    }
    void choose();
    return () => {
      active = false;
      controller.abort();
    };
  }, [state, model, input.topic, input.selected, input.direct, input.repeat]);
  return (
    <div className="reflection">
      <b>학생에게 물어볼 질문</b>
      <p>
        {state === "B"
          ? alternatives[input.topic]
          : lessons[input.topic].question}
      </p>
      <small aria-live="polite">
        {state === "failed"
          ? "모델 응답을 확인할 수 없어 기본 질문을 유지합니다."
          : state === "loading"
            ? "두 질문 중 수업에 맞는 질문을 고르는 중입니다."
            : state === "A" || state === "B"
              ? model + " 선택 · " + (state === "A" ? "기본 질문" : "대안 질문")
              : "기본 질문"}
      </small>
      {model ? (
        <p>
          <button
            type="button"
            disabled={state === "loading"}
            onClick={() => set("loading")}
          >
            Gemma로 발문 선택
          </button>
        </p>
      ) : (
        <p>로컬 Gemma 4를 선택하면 두 발문 중 하나를 추천받을 수 있어요.</p>
      )}
      <small>
        교사 전용 · 모델에는 주제, 실험 조건, 발문 후보와 유형별 인원만
        전달합니다.
      </small>
    </div>
  );
}
export function ClassBriefing({
  room,
  overview,
  focus,
  openStudent,
}: {
  openStudent: (index: number) => void;
  focus?: Id;
  room: Room;
  overview: ReturnType<typeof buildTeacherOverview>;
}) {
  const { lead, groups, tie, tied, unresolved } = briefing(room, overview);
  // Supplemental material uses the same post-lesson trajectories as the overview.
  const supplemental = room.config.required.filter(
    (id) =>
      types[id] !== lead &&
      (id === focus ||
        overview.studentProfiles.filter((p) => p.suspectIds.includes(id))
          .length >= 2),
  );
  const submitted = overview.studentProfiles.filter((p) => p.submitted).length;
  const rows = lead ? groups[lead] : [];
  const selected = rows.filter((e) => e.kind === "선택한 이유").length;
  const input = lead
    ? {
        topic: lead,
        direct: rows.length - selected,
        selected,
        repeat: rows.filter((e) => e.repeat).length,
      }
    : null;
  return (
    <section id="feedback" aria-label="다음 수업 브리핑">
      <h2>
        다음 수업 브리핑 <em>학급 지도 제안 · 교사 검토용</em>
      </h2>
      {lead && input ? (
        <>
          <h3>
            {lessons[lead].title} · {rows.length}명 / 제출 {submitted}명
          </h3>
          <p>{lessons[lead].guide}</p>
          <Question
            key={JSON.stringify([room.name, room.model, input])}
            model={room.model}
            input={input}
          />
          <p>
            <b>확인할 점</b>　{lessons[lead].check}
          </p>
        </>
      ) : (
        <p>
          {tie
            ? "공동 최다 · " +
              tied
                .map((k) => lessons[k].title + " " + groups[k].length + "명")
                .join(" / ") +
              " — 한 가지 주제로 좁히지 않았습니다."
            : "같은 유형을 확인할 수 있는 학생이 두 명 미만입니다."}
        </p>
      )}
      <small>
        필수 개념의 최근 응답에서 같은 주장이 2명 이상이고 단독 최다일 때
        추천합니다. 개념별 인원은 겹칠 수 있습니다.
      </small>
      {unresolved > 0 && (
        <p>
          이전 오류 뒤 교정 여부가 불확실한 {unresolved}건은 현재 주장 집계에서
          제외했습니다.
        </p>
      )}
      {(Object.keys(groups) as Topic[]).map(
        (k) =>
          groups[k].length > 0 && (
            <details key={k}>
              <summary>
                {lessons[k].title} · {groups[k].length}명 근거 보기
              </summary>
              {groups[k].map((e) => (
                <div key={e.student} style={{ overflowWrap: "anywhere" }}>
                  <small>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => openStudent(e.student - 1)}
                    >
                      학생 {String(e.student).padStart(2, "0")}
                    </button>{" "}
                    · {e.stage} · {e.kind}
                    {e.repeat ? " · 같은 유형 반복" : ""}
                  </small>
                  <p>“{e.quote}”</p>
                </div>
              ))}
            </details>
          ),
      )}
      {supplemental.length > 0 && (
        <details>
          <summary>
            추가로 살펴볼 개념과 지도 자료 ·{" "}
            {supplemental.map((id) => concepts[id].label).join(", ")}
          </summary>
          {supplemental.map((id) => (
            <div key={id}>
              <b>{concepts[id].label}</b>
              <p>{guiding[id]}</p>
              <small>확인할 내용 · {concepts[id].rule}</small>
            </div>
          ))}
        </details>
      )}
      {room.feedback && (
        <details>
          <summary>이전 수업의 피드백 기록 · 교사 전용</summary>
          {room.feedback}
        </details>
      )}
    </section>
  );
}
