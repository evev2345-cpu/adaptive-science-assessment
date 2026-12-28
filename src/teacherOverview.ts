import { concepts, type Id } from "./content.ts";
import { statuses, type Evidence } from "./engine.ts";
import {
  learningState,
  next,
  summary,
  type Room,
  type Student,
} from "./classroom.ts";
import {
  calculationFeedback,
  classConceptualSummary,
  conceptualChanges,
  studentClassBucket,
  type ClassBucket,
  type ConceptTrajectory,
} from "./inquiry.ts";

export type ProgressSegment =
  | "completed"
  | "urgent"
  | "pending"
  | "inProgress"
  | "missing";

export type StudentProfile = {
  s: Student;
  i: number;
  submitted: boolean;
  bucket: ClassBucket | null;
  conceptState: string | null;
  displayBadge: string | null;
  hasCheck: boolean;
  hasCalcError: boolean;
  confirmedIds: Id[];
  suspectIds: Id[];
  missingIds: Id[];
  tracks: ConceptTrajectory[];
  inFollowup: boolean;
  isMisconception: boolean;
  isUrgent: boolean;
  isInProgressOnly: boolean;
  isPostPending: boolean;
  isTransfer: boolean;
  progressSegment: ProgressSegment;
  rank: number;
  progressLabel: string;
  shortProgress: string;
  misconceptionQuote?: string;
  briefing: string;
};

function clip(text: string, max = 34) {
  const t = text.trim();
  if (!t) return "";
  return t.length > max ? t.slice(0, max) + "…" : t;
}

function findMisconceptionQuoteForConcept(
  st: Student,
  id: Id,
): string | undefined {
  const all: Evidence[] = [...st.log, ...(st.retest && st.target === st.retest.id ? [st.retest] : [])];
  const err = [...all]
    .reverse()
    .find((e) => e.id === id && e.mark === "개념 오류 의심");
  if (!err) return undefined;
  if (err.quote?.trim()) return clip(err.quote);
  if (err.stage === "예측") return st.reason.trim() ? clip(st.reason) : undefined;
  if (err.stage === "설명") {
    const resp = err.response.trim();
    return resp ? clip(resp) : undefined;
  }
  const parts = err.response
    .split(" · ")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) return clip(parts.slice(2).join(" · "));
  if (parts.length === 2) return clip(parts[1]);
  return parts[0] ? clip(parts[0]) : undefined;
}

function findCalcSnippet(st: Student): string | undefined {
  const calc = st.log.find((e) => e.id === "apply")?.calculation;
  const bad = calc?.checks.find((ck) => !ck.correct);
  if (bad?.expression?.trim()) return clip(bad.expression);
  const calcLog = [...st.log].reverse().find((e) => e.mark === "계산 실수");
  if (calcLog?.quote?.trim()) return clip(calcLog.quote);
  return undefined;
}

export const studentNameOf = (i: number) =>
  "학생 " + String(i + 1).padStart(2, "0");

export function buildTeacherOverview(room: Room) {
  const { students, config: c, phase } = room;
  const closed = phase === 4;
  const a = summary(room);
  const changes = classConceptualSummary(room);

  const needsTeacherCheck = students
    .map((st, i) => ({
      i,
      hasCheck:
        st.step === 3 &&
        [...st.log, ...(st.retest && st.target === st.retest.id ? [st.retest] : [])].some(
          (e) => e.verification === "교사 확인",
        ),
    }))
    .filter((x) => x.hasCheck)
    .map((x) => x.i);

  const studentProfiles: StudentProfile[] = students.map((st, i) => {
    const submitted = st.step === 3;
    const tracks = submitted ? conceptualChanges(room, st) : [];
    const bucket = submitted ? studentClassBucket(room, st) : null;
    const conceptState = bucket === "추가 확인 필요" ? "판단 보류" : bucket;
    const hasCheck = needsTeacherCheck.includes(i);
    const confirmedIds = submitted
      ? c.required.filter(
          (id) => learningState(room, st, id, true) === statuses[0],
        )
      : [];
    // Derive misconception concept IDs from trajectory history (survives lesson close masking).
    const misconceptionTracks = tracks.filter(
      (t) => t.outcome === "오개념 재발" || t.outcome === "오개념 확인 필요",
    );
    const suspectIds = misconceptionTracks.map((t) => t.id);
    const missingIds = submitted
      ? c.required.filter(
          (id) => learningState(room, st, id, true) !== statuses[0],
        )
      : c.required;
    const inFollowup = submitted && !closed && !!next(st, c);
    const isMisconception = misconceptionTracks.length > 0;
    const isUrgent = submitted && (hasCheck || isMisconception);
    const isInProgressOnly =
      submitted && !isUrgent && inFollowup && missingIds.length > 0;
    const isPostPending =
      submitted &&
      !isUrgent &&
      !inFollowup &&
      (conceptState === "판단 보류" || missingIds.length > 0);
    const isTransfer = submitted && bucket === "독립 적용 확인";

    const progressSegment: ProgressSegment = !submitted
      ? "missing"
      : isUrgent
        ? "urgent"
        : isPostPending
          ? "pending"
          : isInProgressOnly
            ? "inProgress"
            : "completed";

    const rank = hasCheck
      ? 0
      : bucket === "오개념 재발"
        ? 1
        : bucket === "오개념 확인 필요"
          ? 2
          : isPostPending
            ? 3
            : 99;

    const calcIssues = submitted ? calculationFeedback(st) : [];
    const hasCalcError =
      calcIssues.length > 0 || st.log.some((e) => e.mark === "계산 실수");
    const displayBadge = isInProgressOnly ? "후속 진행 중" : conceptState;
    const activityProgress = st.step === 2
      ? room.phase === 3 ? "형성평가 미제출" : "관찰 제출 완료"
      : st.step === 1 ? "예측 제출 완료" : "예측 미제출";
    const progressLabel = !submitted
      ? activityProgress
      : confirmedIds.length === c.required.length
        ? `필수 ${c.required.length}/${c.required.length} 완료`
        : inFollowup
          ? `필수 ${confirmedIds.length}/${c.required.length} · 후속 진행 중`
          : `필수 ${confirmedIds.length}/${c.required.length} · 확인 필요`;
    const shortProgress = !submitted
      ? activityProgress
      : confirmedIds.length === c.required.length
        ? `필수 ${c.required.length}/${c.required.length} 완료`
        : `필수 ${confirmedIds.length}/${c.required.length}`;

    // Build per-concept natural-language misconception clauses (never conflate across concepts).
    const conceptMisconceptionClauses = misconceptionTracks
      .slice()
      .sort((a, b) => (a.outcome === "오개념 재발" ? -1 : 1) - (b.outcome === "오개념 재발" ? -1 : 1))
      .map((t) => {
        const q = findMisconceptionQuoteForConcept(st, t.id);
        const label = concepts[t.id].label;
        const statusText =
          t.outcome === "오개념 재발"
            ? `${label} 오개념 재발`
            : `${label} 오개념 확인 필요${t.subReason ? `(${t.subReason})` : ""}`;
        return `${statusText}${q ? ` (“${q}”)` : ""}`;
      });
    const misconceptionQuote = misconceptionTracks.length
      ? findMisconceptionQuoteForConcept(st, misconceptionTracks[0].id)
      : undefined;
    const calcSnippet = hasCalcError ? findCalcSnippet(st) : undefined;
    const calcNote = hasCalcError
      ? `계산 실수 확인 필요${calcSnippet ? ` (“${calcSnippet}”)` : ""}`
      : "";

    const briefing = !submitted
      ? "아직 설명을 제출하지 않았습니다."
      : hasCheck && conceptMisconceptionClauses.length > 0
        ? `교사 검토 필요 · ${conceptMisconceptionClauses.join(" · ")}`
        : hasCheck
          ? "AI 판단에 대한 교사 검토가 필요한 응답이 있어 원문 확인이 필요합니다."
          : conceptMisconceptionClauses.length > 0
            ? conceptMisconceptionClauses.join(" · ")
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
              : isPostPending
                ? [
                    calcNote,
                    `후속 확인을 마쳤으나 ${missingIds.map((id) => concepts[id].label).join("·")} 이해 근거가 아직 부족합니다.`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : bucket === "독립 적용 확인"
                  ? "힌트 없는 독립 재확인에서 새로운 상황에 개념을 적용한 근거가 확인되었습니다."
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
      tracks,
      inFollowup,
      isMisconception,
      isUrgent,
      isInProgressOnly,
      isPostPending,
      isTransfer,
      progressSegment,
      rank,
      progressLabel,
      shortProgress,
      misconceptionQuote,
      briefing,
    };
  });

  // Mutually exclusive progress segments (sum === students.length always)
  const progressCounts = {
    completed: studentProfiles.filter((p) => p.progressSegment === "completed")
      .length,
    urgent: studentProfiles.filter((p) => p.progressSegment === "urgent")
      .length,
    pending: studentProfiles.filter((p) => p.progressSegment === "pending")
      .length,
    inProgress: studentProfiles.filter(
      (p) => p.progressSegment === "inProgress",
    ).length,
    missing: studentProfiles.filter((p) => p.progressSegment === "missing")
      .length,
  };

  const urgentStudents = studentProfiles
    .filter((p) => p.isUrgent)
    .sort((x, y) => x.rank - y.rank || x.i - y.i);
  const misconceptionStudents = studentProfiles.filter(
    (p) => p.isMisconception,
  );
  const inProgressStudents = studentProfiles.filter((p) => p.isInProgressOnly);
  const postPendingStudents = studentProfiles.filter((p) => p.isPostPending);
  const secondaryStudents = [...postPendingStudents, ...inProgressStudents];
  const transferIndices = studentProfiles
    .filter((p) => p.isTransfer)
    .map((p) => p.i);
  const relapseCnt = misconceptionStudents.filter(
    (p) => p.bucket === "오개념 재발",
  ).length;
  const persistCnt = misconceptionStudents.filter(
    (p) => p.bucket === "오개념 확인 필요",
  ).length;

  const classBriefingText = (() => {
    if (!a.submitted) {
      return "아직 설명을 제출한 학생이 없습니다. ‘학급 분석 · 수업 설정’ 탭에서 수업 단계를 열어 시작하세요.";
    }
    const parts: string[] = [];
    if (needsTeacherCheck.length > 0)
      parts.push(`교사 확인 ${needsTeacherCheck.length}명`);
    if (relapseCnt > 0) parts.push(`오개념 재발 ${relapseCnt}명`);
    if (persistCnt > 0) parts.push(`오개념 확인 필요 ${persistCnt}명`);

    const tailParts: string[] = [];
    if (postPendingStudents.length > 0) {
      tailParts.push(
        closed
          ? `근거 미도달 ${postPendingStudents.length}명은 보충 과제로 확인하세요.`
          : `후속 문항을 마쳤으나 근거 미도달인 ${postPendingStudents.length}명을 확인하세요.`,
      );
    }
    if (inProgressStudents.length > 0) {
      tailParts.push(
        `나머지 ${inProgressStudents.length}명은 후속 문항을 진행 중입니다.`,
      );
    }
    const secTail = tailParts.length ? " " + tailParts.join(" ") : "";

    if (urgentStudents.length > 0) {
      const names = urgentStudents
        .slice(0, 3)
        .map((p) => studentNameOf(p.i))
        .join("·");
      const tail =
        urgentStudents.length > 3
          ? ` 외 ${urgentStudents.length - 3}명`
          : "";
      return `먼저 지도할 학생은 ${urgentStudents.length}명(${names}${tail} · ${parts.join(", ")})입니다.${secTail}`;
    }
    if (postPendingStudents.length > 0) {
      return `오개념·교사 확인 대상은 없으며, 근거 미도달 ${postPendingStudents.length}명이 추가 확인 대상입니다.${inProgressStudents.length > 0 ? ` 나머지 ${inProgressStudents.length}명은 후속 문항을 진행 중입니다.` : ""}`;
    }
    if (inProgressStudents.length > 0) {
      return `현재 오개념이나 교사 검토 대상은 없으며, ${inProgressStudents.length}명이 후속 문항을 진행 중입니다.`;
    }
    return `제출자 ${a.submitted}명 모두 필수 개념 이해 근거가 확인되었습니다.`;
  })();

  return {
    changes,
    needsTeacherCheck,
    studentProfiles,
    progressCounts,
    urgentStudents,
    misconceptionStudents,
    inProgressStudents,
    postPendingStudents,
    secondaryStudents,
    transferIndices,
    relapseCnt,
    persistCnt,
    classBriefingText,
  };
}
