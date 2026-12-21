import {
  ArrowRight,
  Users,
  ListChecks,
  MessageCircleQuestion,
} from "lucide-react";
import { LearningRecord } from "./LearningRecord.tsx";
import {
  guiding,
  classConceptualSummary,
  studentClassBucket,
  calculationFeedback,
} from "./inquiry.ts";
import { LocalSettings } from "./LocalAI.tsx";
import { useEffect, useRef, useState } from "react";
import {
  summary,
  learningState,
  phases,
  assign,
  assignmentGroup,
  stageProgress,
  openNext,
  next,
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
  const { count, remaining } = stageProgress(room);
  const recipients = students.filter((s) => s.target);
  const checks = recipients.filter((s) => s.retest).length;
  const groups = ["보충 대상", "도달 후 복습", "수업 미제출"].map((label) => {
    const members = students.filter((s) => assignmentGroup(room, s) === label);
    const assigned = members.filter((s) => s.target);
    return {
      label,
      total: members.length,
      assigned: assigned.length,
      remaining: assigned.filter((s) => !s.retest).length,
    };
  });
  const prior = closed ? summary({ ...room, phase: 3 }) : undefined;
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
  const changes = classConceptualSummary(room);
  const [subTab, setSubTab] = useState<"students" | "analysis">("students");
  const [filter, setFilter] = useState<
    "all" | "misconception" | "progress" | "pending" | "check" | "transfer" | "missing"
  >("all");
  const [selected, setSelected] = useState<number | null>(null);
  const [wide, setWide] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 960px)").matches
      : true,
  );
  const detailPaneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 960px)");
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    setWide(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    detailPaneRef.current?.scrollTo({ top: 0 });
  }, [selected, filter, room.name]);
  const needsTeacherCheck = students
    .map((st, i) => ({
      i,
      hasCheck:
        st.step === 3 &&
        [...st.log, ...(st.retest ? [st.retest] : [])].some(
          (e) => e.verification === "교사 확인",
        ),
    }))
    .filter((x) => x.hasCheck)
    .map((x) => x.i);
  const studentProfiles = students.map((st, i) => {
    const submitted = st.step === 3;
    const bucket = submitted ? studentClassBucket(room, st) : null;
    const conceptState =
      bucket === "추가 확인 필요" ? "판단 보류" : bucket;
    const hasCheck = needsTeacherCheck.includes(i);
    const confirmedIds = submitted
      ? c.required.filter((id) => learningState(room, st, id, true) === statuses[0])
      : [];
    const suspectIds = submitted
      ? c.required.filter((id) => {
          const ls = learningState(room, st, id, true);
          return ls === statuses[2] || ls === statuses[3];
        })
      : [];
    const missingIds = submitted
      ? c.required.filter((id) => learningState(room, st, id, true) !== statuses[0])
      : c.required;
    const inFollowup = submitted && !closed && !!next(st, c);
    const isMisconception =
      bucket === "오개념 재발" || bucket === "오개념 지속";
    const isUrgent = submitted && (hasCheck || isMisconception);
    const isInProgressOnly = submitted && !isUrgent && inFollowup;
    const isPostPending =
      submitted && !isUrgent && !inFollowup && conceptState === "판단 보류";
    const isTransfer = submitted && bucket === "독립 적용 확인";
    const rank = hasCheck
      ? 0
      : bucket === "오개념 재발"
        ? 1
        : bucket === "오개념 지속"
          ? 2
          : isPostPending
            ? 3
            : 99;
    const calcIssues = submitted ? calculationFeedback(st) : [];
    const hasCalcError =
      calcIssues.length > 0 || st.log.some((e) => e.mark === "계산 실수");
    const displayBadge = isInProgressOnly ? "후속 진행 중" : conceptState;
    const progressLabel = !submitted
      ? st.step
        ? phases[st.step - 1] + " 진행 중"
        : "예측 미제출"
      : confirmedIds.length === c.required.length
        ? `필수 ${c.required.length}/${c.required.length} 완료`
        : inFollowup
          ? `필수 ${confirmedIds.length}/${c.required.length} · 후속 진행 중`
          : `필수 ${confirmedIds.length}/${c.required.length} · 확인 필요`;
    const shortProgress = !submitted
      ? st.step
        ? phases[st.step - 1] + " 진행 중"
        : "예측 미제출"
      : confirmedIds.length === c.required.length
        ? `필수 ${c.required.length}/${c.required.length} 완료`
        : `필수 ${confirmedIds.length}/${c.required.length}`;
    const quoteSnippet = st.explain.trim()
      ? st.explain.trim().length > 34
        ? st.explain.trim().slice(0, 34) + "…"
        : st.explain.trim()
      : "";
    const calcNote = hasCalcError
      ? `계산 실수 확인 필요${quoteSnippet ? ` (“${quoteSnippet}”)` : ""}`
      : "";
    const briefing = !submitted
      ? "아직 설명을 제출하지 않았습니다."
      : hasCheck
        ? "AI 판단에 대한 교사 검토가 필요한 응답이 있어 원문 확인이 필요합니다."
        : bucket === "오개념 재발"
          ? `${suspectIds.map((id) => concepts[id].label).join("·")} 개념에서 교정 이후 오개념이 다시 나타났습니다.`
          : bucket === "오개념 지속"
            ? `${suspectIds.map((id) => concepts[id].label).join("·")} 오개념이 남아 있습니다${quoteSnippet ? ` (“${quoteSnippet}”)` : ""}.`
            : isInProgressOnly
              ? [
                  confirmedIds.length > 0
                    ? confirmedIds.map((id) => concepts[id].label).join("·") +
                      " 확인 완료"
                    : "",
                  calcNote,
                  `${missingIds.map((id) => concepts[id].label).join("·")} 후속 문항 확인 대기 중`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : conceptState === "판단 보류"
                ? [
                    calcNote,
                    `후속 확인을 마쳤으나 ${missingIds.map((id) => concepts[id].label).join("·")} 이해 근거가 아직 부족합니다.`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : bucket === "독립 적용 확인"
                  ? "독립 재확인에서 새로운 상황에 개념을 적용한 근거가 확인되었습니다."
                  : bucket === "개념 수정"
                    ? "관찰·후속 활동 후 기존 오개념을 스스로 수정한 근거가 확인되었습니다."
                    : bucket === "후속 확인 도달"
                      ? "초기 설명에서는 근거가 충분하지 않았으나, 후속 문항을 통해 필수 개념 이해 근거가 확인되었습니다."
                      : `필수 개념 ${c.required.length}개 모두 초기 이해 근거가 확인되었습니다.`;
    return {
      s: st,
      i,
      submitted,
      bucket,
      conceptState,
      displayBadge,
      hasCheck,
      hasCalcError,
      confirmedIds,
      suspectIds,
      missingIds,
      inFollowup,
      isMisconception,
      isUrgent,
      isInProgressOnly,
      isPostPending,
      isTransfer,
      rank,
      progressLabel,
      shortProgress,
      briefing,
    };
  });
  const urgentStudents = studentProfiles
    .filter((p) => p.isUrgent)
    .sort((x, y) => x.rank - y.rank || x.i - y.i);
  const misconceptionStudents = studentProfiles.filter((p) => p.isMisconception);
  const inProgressStudents = studentProfiles.filter((p) => p.isInProgressOnly);
  const postPendingStudents = studentProfiles.filter((p) => p.isPostPending);
  const secondaryStudents = closed ? postPendingStudents : inProgressStudents;
  const transferIndices = studentProfiles
    .filter((p) => p.isTransfer)
    .map((p) => p.i);
  const completedCount = studentProfiles.filter(
    (p) => p.submitted && p.confirmedIds.length === c.required.length,
  ).length;
  const missingCount = students.length - a.submitted;
  const relapseCnt = misconceptionStudents.filter(
    (p) => p.bucket === "오개념 재발",
  ).length;
  const persistCnt = misconceptionStudents.filter(
    (p) => p.bucket === "오개념 지속",
  ).length;
  const classBriefingText = (() => {
    if (!a.submitted) {
      return "아직 설명을 제출한 학생이 없습니다. ‘학급 분석 · 수업 설정’ 탭에서 수업 단계를 열어 시작하세요.";
    }
    const parts: string[] = [];
    if (needsTeacherCheck.length > 0)
      parts.push(`교사 확인 ${needsTeacherCheck.length}명`);
    if (relapseCnt > 0) parts.push(`오개념 재발 ${relapseCnt}명`);
    if (persistCnt > 0) parts.push(`오개념 지속 ${persistCnt}명`);
    const secTail = closed
      ? postPendingStudents.length > 0
        ? ` 근거 미도달 ${postPendingStudents.length}명은 보충 과제로 확인하세요.`
        : ""
      : inProgressStudents.length > 0
        ? ` 나머지 ${inProgressStudents.length}명은 후속 문항을 진행 중입니다.`
        : "";
    if (urgentStudents.length > 0) {
      const names = urgentStudents
        .slice(0, 3)
        .map((p) => nameOf(p.i))
        .join("·");
      const tail =
        urgentStudents.length > 3
          ? ` 외 ${urgentStudents.length - 3}명`
          : "";
      return `먼저 지도할 학생은 ${urgentStudents.length}명(${names}${tail} · ${parts.join(", ")})입니다.${secTail}`;
    }
    if (closed && postPendingStudents.length > 0) {
      return `오개념·교사 확인 대상은 없으며, 근거 미도달 ${postPendingStudents.length}명이 보충 대상입니다.`;
    }
    if (inProgressStudents.length > 0) {
      return `현재 오개념이나 교사 검토 대상은 없으며, ${inProgressStudents.length}명이 후속 문항을 진행 중입니다.`;
    }
    return `제출자 ${a.submitted}명 모두 필수 개념 이해 근거가 확인되었습니다.`;
  })();
  const bucketTone = (label: string | null) =>
    label === "오개념 재발" || label === "오개념 지속"
      ? "tone-alert"
      : label === "후속 진행 중"
        ? "tone-progress"
        : label === "추가 확인 필요" || label === "판단 보류"
          ? "tone-warn"
          : "tone-ok";
  const jumpFilter = (nextFilter: typeof filter) => {
    setSubTab("students");
    setFilter(nextFilter);
    requestAnimationFrame(() => {
      document
        .getElementById("student-workspace")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const openStudent = (i: number) => {
    setSubTab("students");
    setFilter("all");
    setSelected(i);
    requestAnimationFrame(() => {
      const detail = document.getElementById("student-" + i);
      if (detail instanceof HTMLDetailsElement) {
        detail.open = true;
        detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  };
  const filteredStudents = studentProfiles.filter((p) => {
    if (filter === "missing") return !p.submitted;
    if (filter === "check") return p.hasCheck;
    if (filter === "misconception") return p.isMisconception;
    if (filter === "progress") return p.isInProgressOnly;
    if (filter === "pending") return p.isPostPending;
    if (filter === "transfer") return p.isTransfer;
    return true;
  });

  return (
    <div className="stack">
      <section className="overview" aria-label="학급 요약">
        <div className="stage-bar" aria-label="수업 단계 빠른 제어">
          <div className="stage-bar-info">
            <span className="stage-pill">
              {closed ? "수업 종료" : `${phase + 1}. ${phases[phase]} 진행 중`}
            </span>
            <span className="stage-meta">
              {closed
                ? room.assigned
                  ? `보충 과제 배부 완료 · 재확인 ${checks}/${recipients.length}명`
                  : "결과 저장됨 · 보충 과제 배부 가능"
                : `${phases[phase]} ${phase === 3 ? "완료" : "제출"} ${count} / ${students.length}명`}
            </span>
            <em className="model-chip">{room.model ?? "테스트용 Mock AI"}</em>
          </div>
          {subTab === "students" && (
            <div className="stage-bar-actions">
              {!closed && phase < 3 && (
                <button
                  type="button"
                  className="pale compact-btn"
                  onClick={() => {
                    if (
                      remaining &&
                      !confirm(
                        `${remaining}명이 아직 ${phases[phase]}을 제출하지 않았습니다. ${phases[phase + 1]} 단계를 열까요?`,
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
              {!closed && (
                <button
                  type="button"
                  className="pale compact-btn"
                  onClick={() => {
                    if (
                      remaining &&
                      !confirm(
                        `${remaining}명이 아직 진행 중입니다. 수업을 종료하고 결과를 저장할까요?`,
                      )
                    )
                      return;
                    room.phase = 4;
                    save();
                  }}
                >
                  수업 종료 및 저장
                </button>
              )}
              {closed && !room.assigned && (
                <button
                  type="button"
                  className="pale compact-btn"
                  onClick={() => setSubTab("analysis")}
                >
                  보충 과제 배부 →
                </button>
              )}
            </div>
          )}
        </div>
        <div
          className={
            "class-briefing" +
            (urgentStudents.length > 0
              ? " is-urgent"
              : a.submitted > 0
                ? " is-calm"
                : "")
          }
          aria-label="학급 핵심 브리핑"
        >
          <div className="briefing-top">
            <span className="briefing-tag">
              {closed ? "수업 종료 · 요약" : `${phases[phase]} 단계 · 핵심 브리핑`}
            </span>
            <span className="briefing-progress-text">
              완료 {completedCount} · {closed ? "근거 미도달" : "후속 진행 중"}{" "}
              {secondaryStudents.length} · 오개념·검토 {urgentStudents.length} ·
              미제출 {missingCount} / 전체 {students.length}명
            </span>
          </div>
          <p className="briefing-line">{classBriefingText}</p>
          <div
            className="progress-bar-track"
            role="img"
            aria-label={`학급 진행도: 완료 ${completedCount}명, 오개념·검토 ${urgentStudents.length}명, ${closed ? "근거 미도달" : "후속 진행 중"} ${secondaryStudents.length}명, 미제출 ${missingCount}명`}
          >
            {completedCount > 0 && (
              <span
                className="seg seg-done"
                style={{ width: `${(completedCount / students.length) * 100}%` }}
              />
            )}
            {urgentStudents.length > 0 && (
              <span
                className="seg seg-urgent"
                style={{
                  width: `${(urgentStudents.length / students.length) * 100}%`,
                }}
              />
            )}
            {secondaryStudents.length > 0 && (
              <span
                className={closed ? "seg seg-pending" : "seg seg-progress"}
                style={{
                  width: `${(secondaryStudents.length / students.length) * 100}%`,
                }}
              />
            )}
          </div>
        </div>
        <div
          className="kpi-grid five-up"
          role="group"
          aria-label="핵심 학급 요약 카드"
        >
          <button
            type="button"
            className={"kpi-card" + (filter === "all" ? " active" : "")}
            onClick={() => jumpFilter("all")}
          >
            <span className="kpi-label">참여 현황</span>
            <strong>
              {a.submitted}명 <small>/ {students.length}명</small>
            </strong>
            <small>
              완료 {completedCount} · 미제출 {missingCount}
            </small>
          </button>
          <button
            type="button"
            className={
              "kpi-card " +
              (closed ? "tone-pending" : "tone-progress") +
              (secondaryStudents.length === 0 ? " is-empty" : " has-highlight") +
              (filter === (closed ? "pending" : "progress") ? " active" : "")
            }
            onClick={() => jumpFilter(closed ? "pending" : "progress")}
          >
            <span className="kpi-label">
              {closed ? "근거 미도달" : "후속 진행 중"}
            </span>
            <strong>{secondaryStudents.length}명</strong>
            <small>{closed ? "보충 과제 확인 대상" : "후속 문항 풀이 대기"}</small>
          </button>
          <button
            type="button"
            className={
              "kpi-card tone-alert" +
              (misconceptionStudents.length === 0
                ? " is-empty"
                : " has-highlight") +
              (filter === "misconception" ? " active" : "")
            }
            onClick={() => jumpFilter("misconception")}
          >
            <span className="kpi-label">오개념 지도</span>
            <strong>{misconceptionStudents.length}명</strong>
            <small>
              재발 {relapseCnt} · 지속 {persistCnt}
            </small>
          </button>
          <button
            type="button"
            className={
              "kpi-card tone-warn" +
              (needsTeacherCheck.length === 0 ? " is-empty" : " has-highlight") +
              (filter === "check" ? " active" : "")
            }
            onClick={() => jumpFilter("check")}
          >
            <span className="kpi-label">교사 확인</span>
            <strong>{needsTeacherCheck.length}명</strong>
            <small>AI 판단 검토 필요</small>
          </button>
          <button
            type="button"
            className={
              "kpi-card tone-ok" +
              (transferIndices.length === 0 ? " is-empty" : " has-highlight") +
              (filter === "transfer" ? " active" : "")
            }
            onClick={() => jumpFilter("transfer")}
          >
            <span className="kpi-label">독립 적용 확인</span>
            <strong>{transferIndices.length}명</strong>
            <small>재확인 적용 근거</small>
          </button>
        </div>
        <div
          className="teacher-subtabs"
          role="tablist"
          aria-label="교사 대시보드 보기 전환"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "students"}
            className={subTab === "students" ? "active" : ""}
            onClick={() => setSubTab("students")}
          >
            학생 확인 <em>{students.length}명</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "analysis"}
            className={subTab === "analysis" ? "active" : ""}
            onClick={() => setSubTab("analysis")}
          >
            학급 분석 · 수업 설정
          </button>
        </div>
      </section>
      {subTab === "students" && (
        <>
          <section className="priority-students" aria-label="우선 확인 학생">
            <div className="row wrap">
              <h2>
                우선 확인 학생 <em>{urgentStudents.length}명</em>
              </h2>
              <small>교사 확인 필요 → 오개념 재발 → 오개념 지속 순</small>
            </div>
            {urgentStudents.length === 0 ? (
              <p className="quiet-empty">
                {secondaryStudents.length > 0
                  ? closed
                    ? `오개념·교사 확인 대상은 없습니다. 근거 미도달 ${secondaryStudents.length}명은 아래에서 펼쳐 확인하세요.`
                    : `지금 즉시 개입할 학생은 없습니다. ${secondaryStudents.length}명이 후속 문항을 진행 중입니다.`
                  : "현재 우선 확인이 필요한 학생이 없습니다."}
              </p>
            ) : (
              <ul className="priority-list">
                {urgentStudents.map((p) => (
                  <li
                    key={p.i}
                    className={
                      "priority-row" +
                      (p.hasCheck ? " accent-check" : " accent-alert")
                    }
                  >
                    <div className="priority-body">
                      <div className="priority-meta">
                        <strong>{nameOf(p.i)}</strong>
                        {p.conceptState && (
                          <span
                            className={"badge " + bucketTone(p.conceptState)}
                          >
                            {p.conceptState}
                          </span>
                        )}
                        {p.hasCheck && (
                          <span className="badge tone-check">
                            교사 확인 필요
                          </span>
                        )}
                        <span className="progress-pill">{p.progressLabel}</span>
                      </div>
                      <p className="priority-brief">{p.briefing}</p>
                    </div>
                    <button
                      type="button"
                      className="pale compact-btn"
                      onClick={() => openStudent(p.i)}
                    >
                      상세 보기
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {secondaryStudents.length > 0 && (
              <details className="in-progress-group">
                <summary>
                  {closed
                    ? `근거 미도달 ${secondaryStudents.length}명 · 보충 과제 확인 대상 (클릭해 펼치기)`
                    : `후속 문항 진행 중 ${secondaryStudents.length}명 · 아직 풀이 대기 중 (클릭해 펼치기)`}
                </summary>
                <ul className="priority-list compact-progress-list">
                  {secondaryStudents.map((p) => (
                    <li key={p.i} className="priority-row is-progress">
                      <div className="priority-body">
                        <div className="priority-meta">
                          <strong>{nameOf(p.i)}</strong>
                          <span
                            className={
                              closed
                                ? "badge tone-warn"
                                : "badge tone-progress"
                            }
                          >
                            {closed ? "판단 보류" : "후속 진행 중"}
                          </span>
                          <span className="progress-pill">
                            {p.progressLabel}
                          </span>
                        </div>
                        <p className="priority-brief">{p.briefing}</p>
                      </div>
                      <button
                        type="button"
                        className="pale compact-btn"
                        onClick={() => openStudent(p.i)}
                      >
                        상세 보기
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
          <section id="student-workspace" className="workspace">
            <div className="row wrap">
              <h2>
                학생 상세 및 응답 이력 <em>{filteredStudents.length}명</em>
              </h2>
              <div
                className="filter-bar"
                role="group"
                aria-label="학생 목록 필터"
              >
                {(
                  [
                    ["all", `전체 ${students.length}`],
                    [
                      closed ? "pending" : "progress",
                      `${closed ? "근거 미도달" : "후속 진행 중"} ${secondaryStudents.length}`,
                    ],
                    ["misconception", `오개념 ${misconceptionStudents.length}`],
                    ["check", `교사 확인 ${needsTeacherCheck.length}`],
                    ["transfer", `독립 적용 ${transferIndices.length}`],
                    ["missing", `미제출 ${missingCount}`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={filter === key ? "selected" : ""}
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {filteredStudents.length === 0 ? (
              <p className="center">선택한 조건에 해당하는 학생이 없습니다.</p>
            ) : (
              <div className="master-detail">
                <div className="student-list" aria-label="학생 목록">
                  {filteredStudents.map((p) => {
                    const isOpen = selected === p.i;
                    return (
                      <details
                        id={"student-" + p.i}
                        key={p.i}
                        open={isOpen}
                        className={isOpen ? "selected-student" : undefined}
                      >
                        <summary
                          onClick={(e) => {
                            e.preventDefault();
                            setSelected(isOpen ? null : p.i);
                          }}
                        >
                          <span className="student-summary-line">
                            <strong>{nameOf(p.i)}</strong> · {p.shortProgress}
                            {p.s.target &&
                              " / 과제 " +
                                concepts[p.s.target].label +
                                (p.s.retest
                                  ? " · 재확인 제출"
                                  : " · 재확인 미제출")}
                          </span>
                          <span className="summary-badges">
                            {p.hasCalcError && (
                              <span className="badge tone-warn">계산 실수</span>
                            )}
                            {p.displayBadge && (
                              <span
                                className={
                                  "badge " + bucketTone(p.displayBadge)
                                }
                              >
                                {p.displayBadge}
                              </span>
                            )}
                            {p.hasCheck && (
                              <span className="badge tone-check">
                                교사 확인
                              </span>
                            )}
                          </span>
                        </summary>
                        {!wide && isOpen && (
                          <div className="student-detail-panel">
                            <div
                              className={
                                "student-briefing" +
                                (p.hasCheck
                                  ? " accent-check"
                                  : p.bucket === "오개념 재발" ||
                                      p.bucket === "오개념 지속"
                                    ? " accent-alert"
                                    : p.hasCalcError
                                      ? " accent-warn"
                                      : p.isInProgressOnly
                                        ? " accent-progress"
                                        : p.submitted
                                          ? " accent-ok"
                                          : "")
                              }
                            >
                              <div className="student-briefing-head">
                                <strong>{nameOf(p.i)} 핵심 요약</strong>
                                <span className="progress-pill">
                                  {p.progressLabel}
                                </span>
                              </div>
                              <p>{p.briefing}</p>
                            </div>
                            <LearningRecord
                              room={room}
                              s={p.s}
                              diagnose={diagnose}
                            />
                          </div>
                        )}
                      </details>
                    );
                  })}
                </div>
                {wide && (
                  <div
                    ref={detailPaneRef}
                    className="detail-pane"
                    aria-label="선택 학생 상세 진단"
                  >
                    {(() => {
                      const active =
                        selected !== null
                          ? filteredStudents.find((p) => p.i === selected)
                          : undefined;
                      if (!active)
                        return (
                          <div className="detail-placeholder">
                            왼쪽 목록에서 학생을 선택하면 원문 응답과 개념 변화
                            이력이 여기에 표시됩니다.
                          </div>
                        );
                      return (
                        <div className="student-detail-panel">
                          <div
                            className={
                              "student-briefing" +
                              (active.hasCheck
                                ? " accent-check"
                                : active.bucket === "오개념 재발" ||
                                    active.bucket === "오개념 지속"
                                  ? " accent-alert"
                                  : active.hasCalcError
                                    ? " accent-warn"
                                    : active.isInProgressOnly
                                      ? " accent-progress"
                                      : active.submitted
                                        ? " accent-ok"
                                        : "")
                            }
                          >
                            <div className="student-briefing-head">
                              <strong>{nameOf(active.i)} 핵심 요약</strong>
                              <span className="summary-badges">
                                <span className="progress-pill">
                                  {active.progressLabel}
                                </span>
                                {active.hasCalcError && (
                                  <span className="badge tone-warn">
                                    계산 실수
                                  </span>
                                )}
                                {active.displayBadge && (
                                  <span
                                    className={
                                      "badge " + bucketTone(active.displayBadge)
                                    }
                                  >
                                    {active.displayBadge}
                                  </span>
                                )}
                                {active.hasCheck && (
                                  <span className="badge tone-check">
                                    교사 확인 필요
                                  </span>
                                )}
                              </span>
                            </div>
                            <p>{active.briefing}</p>
                          </div>
                          <LearningRecord
                            room={room}
                            s={active.s}
                            diagnose={diagnose}
                          />
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
      {subTab === "analysis" && (
        <>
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
          <>
            <div className="audience">
              {groups.map((g) => (
                <div key={g.label}>
                  <b>
                    {g.label} {g.total}명
                  </b>
                  {room.assigned && (
                    <small>
                      {g.assigned
                        ? `배부 ${g.assigned}명 · 재확인 미제출 ${g.remaining}명`
                        : "미배부"}
                    </small>
                  )}
                </div>
              ))}
            </div>
            <div className="row wrap assignment">
              {room.assigned ? (
                <>
                  <strong>
                    배부 완료 · 독립 재확인 제출 {checks} / {recipients.length}
                    명
                  </strong>
                  <span>
                    미제출 {recipients.length - checks}명 · 배부 대상 기준
                  </span>
                </>
              ) : (
                <>
                  <span>
                    한 번만 배부할 수 있습니다. 전체 배부에는 도달 학생의 복습과
                    수업 미제출자의 기본 연습도 포함됩니다.
                  </span>
                  <button
                    className="primary"
                    disabled={!groups[0].total}
                    onClick={() => {
                      assign(room, true);
                      save();
                    }}
                  >
                    보충 대상만 배부
                  </button>
                  <button
                    className="pale"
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
          </>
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
                        "수업을 종료하고 결과를 저장할까요? 이후에는 응답을 변경할 수 없습니다. 오개념 의심 1회와 판독 불가는 추가 확인 필요로 집계하고 원래 기록은 보존합니다.",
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
        {prior && (
          <div className="tip wrap">
            종료 시 오개념 의심 1회와 판독 불가를 추가 확인 필요로 묶었습니다.
            과제는 종료 직전 기록을 따릅니다.
            <small>
              추가 확인·판독 불가 {prior.pending}건 → 종료 시 {a.pending}건 ·
              응답 변화 없이 분류만 변경
            </small>
          </div>
        )}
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
                    {prior &&
                      prior.stats[row].counts[2] + prior.stats[row].counts[4] >
                        0 && (
                        <small>
                          종료 직전 의심 {prior.stats[row].counts[2]}명 · 판독
                          불가 {prior.stats[row].counts[4]}명
                        </small>
                      )}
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
        <h2>
          학급 지도 제안 <em>교사용 · 규칙 기반</em>
        </h2>
        <p>
          같은 개념에서 오개념 의심 또는 보충 지도 필요가 2명 이상인 경우입니다.
          학생별 응답에서 실제 오류가 같은지 확인하세요.
        </p>
        {common.length ? (
          common.map((x) => (
            <div className="reflection" key={x.id}>
              <b>
                {concepts[x.id].label} · {x.suspects}명
              </b>
              <p>{guiding[x.id]}</p>
              <small>확인할 내용 · {concepts[x.id].rule}</small>
            </div>
          ))
        ) : (
          <p>공통 오개념 후보가 없습니다.</p>
        )}
        {review > 0 && !common.some((x) => x.id === focus.id) && (
          <p>
            추가 확인 · {concepts[focus.id].label} — {guiding[focus.id]}
          </p>
        )}
        {room.feedback && (
          <details>
            <summary>이전 수업의 피드백 기록 · 교사 전용</summary>
            {room.feedback}
          </details>
        )}
      </section>
      {!closed && <LocalSettings room={room} save={save} />}
      {!closed && room.model && (
        <ClassReview key={room.model} room={room} diagnose={diagnose} />
      )}
      <section>
        <details>
          <summary>학급별 결과 비교</summary>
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
                        {r.assigned
                          ? summary(r, true).achieved + "명"
                          : "미배부"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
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
                aria-label="최소 근거 수"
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
                aria-label="최대 후속 문항 수"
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
      <section className="overview" aria-label="세부 학급 지표">
        <details>
          <summary>
            학급 세부 지표 (필수 도달 {after.achieved}/{a.submitted}명 · 미확인{" "}
            {total ? Math.round((after.pending * 100) / total) + "%" : "—"})
          </summary>
          <div className="metrics compact-metrics" aria-live="polite">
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
                  보충 지도 필요 {focus.support}명 · 오개념 의심{" "}
                  {focus.suspect}명 · 추가 확인 및 판독 불가 {focus.pending}명
                </small>
                <div className="links" aria-label="학생별 응답 바로가기">
                  {toReview.map(({ i, state }) => {
                    const target = "student-" + i;
                    const prof = studentProfiles[i];
                    const isAlert =
                      state === statuses[2] || state === statuses[3];
                    const label = isAlert
                      ? state
                      : prof?.isInProgressOnly
                        ? "후속 진행 중"
                        : "판단 보류";
                    return (
                      <a
                        key={i}
                        className={
                          isAlert
                            ? "link-alert"
                            : prof?.isInProgressOnly
                              ? "link-progress"
                              : "link-warn"
                        }
                        title="응답 및 진단 이력 보기"
                        href={"#" + target}
                        onClick={() => openStudent(i)}
                      >
                        {nameOf(i)} · {label}
                      </a>
                    );
                  })}
                </div>
              </>
            )}
            {!review && (
              <small>
                {!closed
                  ? "위에서 단계별 제출 상황을 확인하세요."
                  : room.assigned
                    ? "위에서 보충 과제 제출 현황을 확인하세요."
                    : "위에서 보충 과제를 배부할 수 있습니다."}
              </small>
            )}
          </div>
        </details>
      </section>
      {changes.submitted > 0 && (
        <section aria-label="학급 개념 변화 분포">
          <details>
            <summary>
              학급 개념 변화 분포 (7상태 전체 · 제출자 {changes.submitted}명)
            </summary>
            <p>
              설명 제출자 기준 · 학생 1명당 가장 우선 확인이 필요한 1개 범주에
              중복 없이 집계합니다.
            </p>
            <div className="trajectories">
              {changes.buckets.map((b) => (
                <div
                  key={b.label}
                  className={
                    bucketTone(b.label) + (b.count === 0 ? " is-empty" : "")
                  }
                >
                  <h3>{b.label}</h3>
                  <strong>{b.count}명</strong> / {changes.submitted}명
                  {b.members.length > 0 && (
                    <div className="links">
                      {b.members.map((i) => (
                        <a
                          key={i}
                          href={"#student-" + i}
                          onClick={() => openStudent(i)}
                        >
                          {nameOf(i)}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </details>
        </section>
      )}
        </>
      )}
    </div>
  );
}
