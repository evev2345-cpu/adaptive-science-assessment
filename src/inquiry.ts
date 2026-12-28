import type { Student, Room } from "./classroom.ts";
import { learningState } from "./classroom.ts";
import { ids, predictions, promptP, type Id } from "./content.ts";
import { type Point, type Evidence, type Mark, statuses, amps } from "./engine.ts";
import { observations } from "./observations.ts";
import { relation } from "./relations.ts";

export const guiding: Record<Id, string> = {
  current: "같은 시간 동안 도선의 한 지점을 통과한 전하량을 비교해 보세요.",
  voltage:
    "저항을 6 Ω으로 고정하고 전압이 3 V와 6 V일 때 전류가 몇 배가 되는지 비교해 보세요.",
  resistance:
    "전압을 6 V로 고정하고 저항이 6 Ω과 12 Ω일 때 전류를 비교해 보세요.",
  data: "측정표에서 한 조건만 다른 두 줄을 골라 어떤 값을 고정했는지 표시해 보세요.",
  apply:
    "전압과 저항을 단위와 함께 식에 넣고, 계산한 전류의 단위를 확인해 보세요.",
};
export const pointText = (p: Point) =>
  `${p.v} V · ${p.r} Ω → ${Number(amps(p.v, p.r).toFixed(3))} A`;
export function groups(rows: Point[], axis: "v" | "r") {
  const fixed = axis === "v" ? "r" : "v";
  return [...new Set(rows.map((p) => p[fixed]))]
    .map((value) => {
      const points = [
        ...new Map(
          rows.filter((p) => p[fixed] === value).map((p) => [p[axis], p]),
        ).values(),
      ].sort((a, b) => a[axis] - b[axis]);
      return {
        label: axis === "v" ? `저항 ${value} Ω 고정` : `전압 ${value} V 고정`,
        axis,
        points,
      };
    })
    .filter((g) => g.points.length >= 2);
}
export function change(s: Student) {
  if (s.step !== 3) return;
  const obs = observations(s, !s.log[0]?.model);
  const claim = relation({ ...s, reason: "" }, "voltage", obs);
  const known = s.choice !== predictions[3] && predictions.includes(s.choice);
  const right = s.choice === predictions[0];
  const initial = s.log.find((e) => e.id === "voltage");
  if (!claim && obs.verified.has("v"))
    return "설명에 적은 전압·전류 수치가 같은 저항에서 측정한 기록과 일치해요. 두 값이 어떤 관계인지 설명에서 더 확인해야 해요.";
  if (
    !claim &&
    right &&
    initial?.mark === "근거 있음" &&
    relation(
      { ...s, explain: "" },
      "voltage",
      observations({ ...s, explain: "" }),
    )?.mark === "근거 있음"
  )
    return "예측에서 저항이 일정할 때 전압과 전류가 정비례한다고 설명했어요. 관찰 뒤에는 측정한 전류가 예측과 어떻게 맞는지도 써 보세요.";
  if (
    !claim?.response ||
    (initial?.mark !== claim.mark && claim.mark !== "정성적 근거")
  )
    return "관찰 뒤 설명에서 전압과 전류의 관계를 더 확인해야 해요.";
  if (claim.mark === "근거 있음") {
    if (!known)
      return "예측을 보류한 뒤 설명에서 전압과 전류의 관계를 밝혔어요.";
    return right
      ? "예측과 관찰 뒤 설명에서 전류의 변화가 일치해요."
      : "처음 예측과 달리 관찰 뒤에는 전압과 전류의 관계를 바르게 설명했어요.";
  }
  if (claim.mark === "개념 오류 의심")
    return right
      ? "예측은 맞았지만 설명에서 전류가 변하는 방향이나 비율을 다시 살펴봐야 해요."
      : "관찰 뒤에도 전압과 전류의 관계를 다시 확인해 봐요.";
  return "설명에서 전압과 전류의 관계를 언급했어요. 고정한 조건과 변화 비율을 함께 살펴봐요.";
}
export function advice(room: Room, s: Student, id: Id) {
  const last =
    s.target === id && s.retest ? s.retest : s.log.findLast((e) => e.id === id);
  if (last?.verification === "교사 확인")
    return (
      "고른 답과 이유는 맞아요. " +
      guiding[id] +
      " 내 설명과 맞는지 선생님과 확인해 봐요."
    );
  if (last?.mark === "계산 실수")
    return "식에 넣은 값과 나눗셈 결과, 단위를 차례로 확인해 보세요.";
  if (learningState(room, s, id, true) === statuses[0])
    return {
      current: "같은 전하량이 더 짧은 시간에 이동한다면 전류는 어떻게 될까요?",
      voltage: "같은 저항에서 전압을 절반으로 낮춘 경우도 설명해 보세요.",
      resistance: "같은 전압에서 저항을 절반으로 줄이면 어떻게 될까요?",
      data: "두 기록을 비교할 때 무엇을 일정하게 유지했는지 친구에게 설명해 보세요.",
      apply: "전류와 저항을 알고 있을 때 전압을 구하는 방법도 생각해 보세요.",
    }[id];
  if (id === "voltage" || id === "resistance") {
    const axis = id === "voltage" ? "v" : "r";
    const group = groups(s.rows, axis)[0];
    if (group) {
      const first = group.points[0],
        end = group.points.at(-1)!;
      const label = axis === "v" ? "전압" : "저항",
        unit = axis === "v" ? "V" : "Ω";
      const question =
        last?.mark === "개념 오류 의심"
          ? "이 변화와 내가 쓴 답이 서로 맞는지 확인해 보세요."
          : "두 값의 변화가 어떤 관계인지 내 말로 설명해 보세요.";
      return `${group.label} 조건에서 ${label}이 ${first[axis]} ${unit}에서 ${end[axis]} ${unit}으로 바뀌었어요. 기록한 전류는 ${Number(amps(first.v, first.r).toFixed(3))} A에서 ${Number(amps(end.v, end.r).toFixed(3))} A로 변했어요. ${question}`;
    }
  }
  if (last?.mark === "정성적 근거")
    return "무엇을 일정하게 두었는지, 전류가 몇 배로 달라지는지 함께 설명해 보세요.";
  if (last?.mark === "판독 불가")
    return "답에서 뜻을 확인하기 어려웠어요. 생각한 이유를 짧은 문장으로 다시 말해 보세요.";
  if (id === "resistance" && !groups(s.rows, "r").length)
    return (
      "기록에 전압이 같고 저항만 다른 두 값이 없어요. " + guiding.resistance
    );
  return guiding[id];
}
export function verdict(e: Evidence) {
  if (e.correct === null) return "정오 판단 보류";
  if (e.response.split(" · ")[0] === "모르겠다") return "모르겠다고 응답";
  return e.correct ? "정답" : "오답";
}

export function excerpt(s: Student, id: Id) {
  const latest =
    s.target === id && s.retest ? s.retest : s.log.findLast((e) => e.id === id);
  if (!latest) return;
  if (latest === s.retest || s.log.indexOf(latest) >= ids.length)
    return latest.quote && latest.response.includes(latest.quote)
      ? latest.quote
      : latest.response;
  const source =
    latest.stage === "설명"
      ? s.explain
      : latest.stage === "예측"
        ? s.reason
        : "";
  return latest.response && source.includes(latest.response)
    ? latest.response
    : undefined;
}

export const trajectoryStates = [
  "초기 이해 확인",
  "후속 확인 도달",
  "개념 수정",
  "독립 적용 확인",
  "오개념 확인 필요",
  "오개념 재발",
  "판단 보류",
] as const;
export type TrajectoryState = (typeof trajectoryStates)[number];
export type MisconceptionSubReason =
  | "최초 의심"
  | "반복 관찰"
  | "교정 근거 미확인";

export type TrajectoryStep = {
  phase: "예측" | "설명" | "후속" | "연습" | "독립 재확인";
  prompt: string;
  quote: string;
  mark: Mark;
  priorClaim?: string;
};

export type ConceptTrajectory = {
  id: Id;
  outcome: TrajectoryState;
  subReason?: MisconceptionSubReason;
  currentState: (typeof statuses)[number];
  before?: string;
  after?: string;
  transfer?: string;
  additionalEvidence?: string[];
  errorPhase?: TrajectoryStep["phase"];
  corrected?: boolean;
  steps: TrajectoryStep[];
  summary: string;
};

function quoteOf(e: Evidence) {
  return e.quote || e.response || "";
}

export function conceptTrajectory(
  room: Room,
  s: Student,
  id: Id,
): ConceptTrajectory {
  const currentState = learningState(room, s, id, true);
  if (s.step !== 3) {
    return {
      id,
      outcome: "판단 보류",
      currentState,
      steps: [],
      summary: "설명을 제출하지 않아 개념 변화를 판단할 수 없습니다.",
    };
  }

  const steps: TrajectoryStep[] = [];
  const logItems = s.log.filter((e) => e.id === id);
  const initial = logItems[0];
  const followUps = logItems.slice(1);
  const practice = s.practice?.id === id ? s.practice : undefined;
  const retest = s.target === id && s.retest?.id === id ? s.retest : undefined;

  // Separate wrong initial prediction for voltage when the stored POE evidence is from the explanation stage.
  const wrongPrediction =
    id === "voltage" &&
    !!s.choice &&
    s.choice !== predictions[0] &&
    s.choice !== predictions[3];
  if (wrongPrediction && initial?.stage === "설명") {
    steps.push({
      phase: "예측",
      prompt: promptP,
      quote: `${s.choice}${s.reason ? " · " + s.reason : ""}`,
      mark: "개념 오류 의심",
    });
  }
  if (initial) {
    steps.push({
      phase: initial.stage === "예측" ? "예측" : "설명",
      prompt: initial.prompt,
      quote: quoteOf(initial),
      mark: initial.mark,
      priorClaim: initial.priorClaim,
    });
  }
  for (const e of followUps) {
    steps.push({
      phase: e.stage ?? "후속",
      prompt: e.prompt,
      quote: quoteOf(e),
      mark: e.mark,
      priorClaim: e.priorClaim,
    });
  }
  if (practice) {
    steps.push({
      phase: "연습",
      prompt: practice.prompt,
      quote: quoteOf(practice),
      mark: practice.mark,
      priorClaim: practice.priorClaim,
    });
  }
  if (retest) {
    steps.push({
      phase: "독립 재확인",
      prompt: retest.prompt,
      quote: quoteOf(retest),
      mark: retest.mark,
      priorClaim: retest.priorClaim,
    });
  }

  // Practice is guided (with hints) and never counts as mastery or independent transfer.
  const graded = steps.filter((st) => st.phase !== "연습");
  let firstError: TrajectoryStep | undefined;
  let latestError: TrajectoryStep | undefined;
  let errorCount = 0;
  let lastErrorIdx = -1;
  let firstValidIdx = -1;
  let hadPriorError = false;
  let correctedAfterError = false;
  let relapsed = false;
  let correctionStep: TrajectoryStep | undefined;
  let selfRevisedStep: TrajectoryStep | undefined;
  let retestTransferStep: TrajectoryStep | undefined;
  let additionalEvidence: string[] = [];

  graded.forEach((st, idx) => {
    if (st.priorClaim) {
      hadPriorError = true;
      if (!selfRevisedStep) selfRevisedStep = st;
    }
    if (st.mark === "개념 오류 의심") {
      if (correctedAfterError) relapsed = true;
      hadPriorError = true;
      errorCount++;
      if (!firstError) firstError = st;
      latestError = st;
      lastErrorIdx = idx;
      // A later misconception invalidates any earlier correction/transfer claim.
      correctionStep = undefined;
      retestTransferStep = undefined;
      additionalEvidence = [];
    } else if (st.mark === "근거 있음") {
      if (firstValidIdx < 0) firstValidIdx = idx;
      if (st.phase === "독립 재확인") {
        if (hadPriorError) correctedAfterError = true;
        // Independent retest is tracked as transfer, never duplicated as in-class correction.
        retestTransferStep = st;
      } else if (hadPriorError) {
        correctedAfterError = true;
        if (!correctionStep) {
          correctionStep = st;
        } else if (st !== correctionStep && st.quote) {
          additionalEvidence.push(st.quote);
        }
      }
    }
  });

  const before = selfRevisedStep?.priorClaim || firstError?.quote || undefined;
  const after = correctionStep?.quote || undefined;
  const transfer = retestTransferStep?.quote || undefined;
  const errorPhase = (latestError || firstError || selfRevisedStep)?.phase;

  // 1. Misconception relapse: strictly requires prior misconception -> subsequent correction -> later re-observed misconception.
  if (lastErrorIdx >= 0 && relapsed && !correctionStep && !retestTransferStep) {
    return {
      id,
      outcome: "오개념 재발",
      currentState,
      before: firstError?.quote || before,
      after: latestError?.quote,
      errorPhase,
      corrected: false,
      steps,
      summary:
        "오개념이 교정된 이후 후속 응답에서 오개념이 다시 관찰되었습니다.",
    };
  }

  // 2. Misconception needs confirmation (never corrected after latest error).
  if (lastErrorIdx >= 0 && !correctionStep && !retestTransferStep) {
    const lastErrorStepIdx = latestError ? steps.lastIndexOf(latestError) : -1;
    const hasPostErrorAttempts =
      lastErrorStepIdx >= 0 && lastErrorStepIdx < steps.length - 1;
    const subReason: MisconceptionSubReason =
      errorCount >= 2
        ? "반복 관찰"
        : hasPostErrorAttempts
          ? "교정 근거 미확인"
          : "최초 의심";
    const summary =
      subReason === "최초 의심" && latestError?.phase === "독립 재확인"
        ? "독립 재확인에서 처음 오개념 의심 응답이 관찰되었습니다."
        : practice?.mark === "근거 있음" &&
            retest &&
            retest.mark === "개념 오류 의심"
          ? "힌트 연습은 맞혔으나 독립 재확인에서도 오개념 의심 응답이 다시 관찰되었습니다."
          : practice?.mark === "근거 있음" &&
              retest &&
              retest.mark !== "근거 있음"
            ? "힌트 연습은 맞혔으나 독립 재확인에서 교정 여부를 확인할 근거가 부족합니다."
            : subReason === "반복 관찰"
              ? "오개념 의심 응답이 반복 관찰되었으며 교정 근거가 확인되지 않았습니다."
              : subReason === "교정 근거 미확인"
                ? "오개념 의심 응답 이후 아직 교정 근거가 확인되지 않았습니다."
                : firstValidIdx >= 0 && firstValidIdx < lastErrorIdx
                  ? "이전에 타당한 이해 근거가 있었으나 이후 응답에서 오개념이 처음 관찰되었습니다."
                  : "오개념 의심 응답이 처음 관찰되었습니다. 후속 확인이 필요합니다.";
    return {
      id,
      outcome: "오개념 확인 필요",
      subReason,
      currentState,
      before: latestError?.quote || firstError?.quote,
      errorPhase,
      corrected: false,
      steps,
      summary,
    };
  }

  // 3. Independent application confirmed: strictly requires hint-free independent retest + min threshold met.
  if (currentState === statuses[0] && retestTransferStep) {
    return {
      id,
      outcome: "독립 적용 확인",
      currentState,
      before,
      after,
      transfer,
      ...(additionalEvidence.length ? { additionalEvidence } : {}),
      errorPhase,
      corrected: hadPriorError ? true : undefined,
      steps,
      summary: hadPriorError
        ? "이전 오개념 이후 힌트 없는 독립 재확인에서 바르게 적용했습니다."
        : "힌트 없는 독립 재확인에서 개념을 바르게 적용했습니다.",
    };
  }

  // 4. Conceptual revision (prior error/prediction revised in explanation or follow-up; in-class extra correct answers preserved in additionalEvidence).
  if (currentState === statuses[0] && hadPriorError && correctionStep) {
    return {
      id,
      outcome: "개념 수정",
      currentState,
      before,
      after,
      ...(additionalEvidence.length ? { additionalEvidence } : {}),
      errorPhase,
      corrected: true,
      steps,
      summary:
        additionalEvidence.length > 0
          ? "이전 생각의 오류를 수정하고 수업 내 후속 문항에서도 일관된 근거를 제시했습니다."
          : correctionStep.phase === "설명"
            ? "관찰 결과를 바탕으로 처음 생각을 바르게 수정했습니다."
            : "이전 생각의 오류를 수정하고 바른 과학적 근거를 제시했습니다.",
    };
  }

  // 5a. Initial understanding confirmed (valid evidence from the initial step, no misconception, min threshold met).
  if (currentState === statuses[0] && firstValidIdx === 0) {
    return {
      id,
      outcome: "초기 이해 확인",
      currentState,
      after: graded[firstValidIdx].quote || undefined,
      steps,
      summary: "오개념 없이 처음부터 타당한 이해 근거를 제시했습니다.",
    };
  }

  // 5b. Follow-up confirmation reached (initial explanation was insufficient/unreadable without misconception, later confirmed via follow-up).
  if (currentState === statuses[0] && firstValidIdx > 0) {
    return {
      id,
      outcome: "후속 확인 도달",
      currentState,
      after: graded[firstValidIdx].quote || undefined,
      steps,
      summary:
        "초기 설명에서는 근거가 충분하지 않았으나, 후속 문항에서 이해 근거가 확인되었습니다.",
    };
  }

  // 6. Pending / inconclusive (includes practice-passed-but-retest-failed and closed-unresolved).
  return {
    id,
    outcome: "판단 보류",
    currentState,
    before,
    errorPhase,
    steps,
    summary:
      practice?.mark === "근거 있음" && retest && retest.mark !== "근거 있음"
        ? "힌트 연습은 맞혔으나 힌트 없는 독립 재확인에서 이해가 확인되지 않았습니다."
        : "아직 이해 여부나 개념 변화를 확정할 근거가 부족합니다.",
  };
}

export function conceptualChanges(room: Room, s: Student): ConceptTrajectory[] {
  if (s.step !== 3) return [];
  return room.config.required.map((id) => conceptTrajectory(room, s, id));
}

export const classBuckets = [
  "초기 이해 확인",
  "후속 확인 도달",
  "개념 수정",
  "독립 적용 확인",
  "오개념 확인 필요",
  "오개념 재발",
  "추가 확인 필요",
] as const;
export type ClassBucket = (typeof classBuckets)[number];

// Mutually exclusive student-level representative bucket priority:
// 1. 오개념 재발 -> 2. 오개념 확인 필요 -> 3. 추가 확인 필요(판단 보류)
// -> 4. 독립 적용 확인 -> 5. 개념 수정 -> 6. 후속 확인 도달 -> 7. 초기 이해 확인
export function studentClassBucket(room: Room, s: Student): ClassBucket {
  const tracks = conceptualChanges(room, s);
  if (tracks.some((t) => t.outcome === "오개념 재발")) return "오개념 재발";
  if (tracks.some((t) => t.outcome === "오개념 확인 필요"))
    return "오개념 확인 필요";
  if (tracks.some((t) => t.outcome === "판단 보류")) return "추가 확인 필요";
  if (tracks.some((t) => t.outcome === "독립 적용 확인")) return "독립 적용 확인";
  if (tracks.some((t) => t.outcome === "개념 수정")) return "개념 수정";
  if (tracks.some((t) => t.outcome === "후속 확인 도달")) return "후속 확인 도달";
  return "초기 이해 확인";
}

export function classConceptualSummary(room: Room) {
  const submitted = room.students
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s.step === 3);
  const buckets = classBuckets.map((label) => {
    const members = submitted
      .filter(({ s }) => studentClassBucket(room, s) === label)
      .map(({ index }) => index);
    return { label, count: members.length, members };
  });
  return { submitted: submitted.length, buckets };
}

export function calculationFeedback(s: Student) {
  const calculation = s.log.find((e) => e.id === "apply")?.calculation;
  if (!calculation) return [];
  const lines = calculation.formula
    ? ["전류를 구하는 공식 I = V/R을 썼어요."]
    : [];
  for (const c of calculation.checks) {
    if (!s.explain.includes(c.expression)) continue;
    const expression = c.expression.trim();
    if (!c.correct)
      lines.push(
        c.expected === null
          ? "0으로 나눌 수 없어요."
          : `‘${expression}’에서 나눗셈 결과와 단위를 다시 확인해 보세요. 왼쪽 식을 계산하면 ${Number(c.expected.toFixed(6))} A예요.`,
      );
    if (c.context === "unmatched") {
      const values = expression.match(/\d+(?:\.\d+)?/g);
      const matches = s.rows.filter((p) => p.v === Number(values?.[0]));
      const recorded = [
        ...new Set((matches.length ? matches : s.rows).map(pointText)),
      ];
      if (recorded.length)
        lines.push(
          `측정 기록은 ${recorded.join(", ")}예요. 식에서 나눈 수 ${values?.[1]}은 어떤 조건의 저항을 뜻하나요?`,
        );
    }
  }
  return lines;
}
