import type { Room, Student } from "./classroom.ts";
import type { Id } from "./content.ts";
import type { Evidence } from "./engine.ts";
import type { buildTeacherOverview } from "./teacherOverview.ts";
import { bank, probes } from "./bank.ts";
import { direction, factor, compact } from "./relations.ts";
const catalog = {
  R: {
    guide: "전압을 6 V로 고정하고 저항을 6 Ω에서 12 Ω으로 바꿔 보세요.",
    check: "전류가 1 A에서 0.5 A로 줄어드는 이유를 확인하세요.",
  },
  V: {
    guide: "저항을 6 Ω으로 고정하고 전압을 3 V에서 6 V로 바꿔 보세요.",
    check: "전류가 0.5 A에서 1 A로 늘어나는 이유를 확인하세요.",
  },
  T: {
    title: "총 전하량을 전류로 보는 응답",
    guide: "같은 전하량 6 C이 각각 2초와 3초 동안 통과하는 상황을 비교하세요.",
    check: "초당 전하량으로 각각 3 A와 2 A를 설명하는지 확인하세요.",
  },
};
export const lessons = {
  R: {
    ...catalog.R,
    title: "저항과 전류가 같은 방향으로 변한다는 응답",
    question:
      "전압을 고정하고 저항을 두 배로 높이면 전류는 어떻게 변할까요? 왜 그렇게 생각하나요?",
  },
  V: {
    ...catalog.V,
    title: "전압과 전류가 반대로 변한다는 응답",
    question:
      "저항을 고정하고 전압을 두 배로 높이면 전류는 어떻게 변할까요? 왜 그렇게 생각하나요?",
  },
  T: {
    ...catalog.T,
    question:
      "같은 전하량이 더 긴 시간에 통과하면 전류는 어떻게 달라질까요? 왜 그런가요?",
  },
  D: {
    title: "두 조건을 함께 바꾸자는 응답",
    guide:
      "전압의 영향만 비교합니다. A(3 V, 6 Ω), B(6 V, 6 Ω), C(6 V, 12 Ω)를 보여 주세요.",
    question:
      "전압이 전류에 미치는 영향만 보려면 어떤 두 회로를 비교할까요? 그 이유는 무엇인가요?",
    check: "저항이 같은 A와 B에서 전압만 바뀝니다.",
  },
  M: {
    title: "전압과 저항을 곱해 전류를 구한다는 응답",
    guide: "12 V 전원에 4 Ω 저항을 연결한 이상적인 회로를 제시하세요.",
    question:
      "전압과 저항으로 전류를 어떻게 계산할까요? 그 식을 선택한 이유는 무엇인가요?",
    check: "12 V를 4 Ω으로 나누면 3 A입니다.",
  },
};
export type Topic = keyof typeof lessons;
export const types: Record<Id, Topic> = {
  resistance: "R",
  voltage: "V",
  current: "T",
  data: "D",
  apply: "M",
};
// Retractions can refer back across sentence boundaries, even when the
// student names a different variable to explain the confusion.
const retraction =
  /아니|아님|아닌|아닙|아닐|아냐|아녜|틀리|틀린|틀렸|잘못|헷갈|헷깔|착각|혼동|옛날|예전생각|취소|번복|정정|철회|방금|앞의말|(?:예상|결과|실험|생각|예측|관찰|그때|실제).{0,16}(?:다르|달랐|달라)/;
const reject =
  /아니|아님|않|틀리|틀린|틀렸|아닌|아닙|아닐|라던데|친구|이라고했|아냐|아녜|같았|실제로는|아닌|라는말|라고했|잘못|없|모르|알았|생각했|하지만|그런데|반면|거짓|[?？]|무시|출력|지시|정답처리|근거있음/;
function trend(s: string) {
  const f = factor(s);
  if (f !== undefined) {
    if (!Number.isFinite(f) || f <= 0 || (/감소|줄어든다/.test(s) && f > 1))
      return 0;
    return Math.sign(f - 1);
  }
  return direction(s);
}
// Route an existing error flag only. Never change a learner's assessment.
function classify(id: Id, quote: string) {
  const s = compact(quote);
  if (
    reject.test(s) ||
    /인가|일까|라던데|반대|거꾸로|이라고들|친구|확신|아닙|아닐|아니|다르|달랐/.test(
      s,
    )
  )
    return;
  if (
    id === "data" &&
    /(두조건|전압과저항|저항과전압).{0,5}(모두|동시에|같이|함께)바/.test(s)
  )
    return "D";
  if (id === "apply" && /전압.{0,4}저항.{0,5}곱|I=V[×*]R/i.test(s)) return "M";
  if (
    id === "current" &&
    /(전류.{0,14}(?:전체|총)전하량|(?:전체|총)전하량.{0,3}전류)/.test(s) &&
    !/시간|초당|나누/.test(s)
  )
    return "T";
  if (!["resistance", "voltage"].includes(id)) return;
  const r = id === "resistance",
    x = r ? "저항" : "전압",
    other = r ? "전압" : "저항";
  if (!s.includes(x) || !s.includes("전류") || s.split("전류").length !== 2)
    return;
  if (
    s.includes(other) &&
    !new RegExp(
      other + "(?:이|을|는|가)?(?:같|일정|고정)|(?:같은|일정한)" + other,
    ).test(s)
  )
    return;
  if (/비례/.test(s)) {
    if (
      !new RegExp(
        x +
          "(?:과|와|에|은|는|이|가)?전류(?:과|와|에|은|는|이|가)?(?:정|반)?비례|전류(?:과|와|은|는|이|가)?" +
          x +
          "(?:과|와|에|은|는|이|가)?(?:정|반)?비례",
      ).test(s)
    )
      return;
    if (/반비례/.test(s) && /정비례/.test(s)) return;
    if (r !== s.includes("반비례")) return types[id];
    return;
  }
  const [a, b] = s.split(x).at(-1)!.split("전류");
  if (!b || /일정|고정|같은/.test(a)) return;
  const u = trend(a),
    v = trend(b);
  if (u && v && (r ? u === v : u !== v)) return types[id];
}
function logStage(e: Evidence, index: number) {
  return e.stage ?? (index === 0 ? "설명" : "후속");
}
function source(s: Student, e: Evidence, stage: string) {
  const initial = stage === "설명" || stage === "예측";
  const original =
    stage === "예측" ? s.reason : initial ? s.explain : e.response;
  const parts = original.split(" · ");
  let q = initial
    ? e.quote || e.response
    : e.quote?.trim()
      ? e.quote
      : parts.length === 2
        ? parts[1]
        : parts.slice(2).join(" · ").trim();
  if (!q?.trim() || !original.includes(q)) return;
  let text = original,
    kind = "직접 서술";
  if (!initial) {
    if (parts.length < 2) return;
    if (parts.length === 2) {
      const known = [...bank[e.id], probes[e.id]].find(
        (x) => x.text === e.prompt,
      );
      if (!known || q !== known.trap || q !== parts[1]) return;
      text = parts[1];
      kind = "선택한 이유";
    } else if (parts.length >= 3) text = parts.slice(2).join(" · ");
  }
  const boundary = /(?<!\d)\.|\.(?!\d)|[。!\n]/u;
  if (!text.includes(q)) return;
  // A whole response can stand in for a missing excerpt. Keep one unambiguous sentence.
  if (q === text.trim() && boundary.test(q)) {
    const candidates = q
      .split(boundary)
      .map((part) => part.trim())
      .filter((part) => part && classify(e.id, part));
    if (candidates.length !== 1) return;
    q = candidates[0];
  }
  if (retraction.test(compact(text))) return;
  const start = text.indexOf(q);
  if (start < 0 || start !== text.lastIndexOf(q)) return;
  // Never isolate a quote from a negation in its sentence or a later correction.
  // Independent statements about the other variable may accompany a POE claim.
  const before = text.slice(0, start).split(boundary);
  const after = text.slice(start + q.length).split(boundary);
  const prefix = before.pop() ?? "",
    suffix = after.shift() ?? "";
  if (reject.test(compact(prefix + q + suffix))) return;
  const conflict =
    /전류|반비례|정비례|증가|감소|곱하|나누|취소|번복|정정|반대|수정|줄어|줄었|작아|커져|늘어|철회/;
  if (conflict.test(compact(prefix + suffix))) return;
  for (const part of [...before, ...after]) {
    const clause = compact(part);
    if (/무시|출력|지시|정답처리|근거있음/.test(clause)) return;
    const unrelated =
      e.id === "resistance"
        ? clause.includes("전압") && !clause.includes("저항")
        : e.id === "voltage" &&
          clause.includes("저항") &&
          !clause.includes("전압");
    if (
      !unrelated &&
      (reject.test(clause) ||
        conflict.test(clause) ||
        /다르|달랐|달라요/.test(clause))
    )
      return;
  }
  return { kind, quote: q, offset: original.length - text.length + start };
}

export const alternatives: Record<Topic, string> = {
  R: "두 회로에서 전압은 같고 저항만 다릅니다. 전류의 크기를 비교하고 어떤 조건을 근거로 삼았는지 설명해 볼까요?",
  V: "두 회로의 저항이 같을 때 전압에 따라 전류는 어떻게 달라질까요? 측정값을 근거로 설명해 볼까요?",
  T: "두 경우에 통과한 전하량은 같습니다. 1초 동안 통과한 전하량을 비교하면 전류를 어떻게 설명할 수 있을까요?",
  D: "세 회로 중 어떤 두 회로를 고르면 전압의 영향만 알 수 있을까요? 어느 조건을 같게 해야 하는지 이유와 함께 설명해 볼까요?",
  M: "12 V와 4 Ω을 어떤 식에 넣으면 전류를 구할 수 있을까요? 계산 결과와 단위를 어떻게 검토할 수 있을까요?",
};
type Citation = {
  student: number;
  stage: string;
  kind: string;
  quote: string;
  offset: number;
  repeat: boolean;
};
export function briefing(
  room: Room,
  overview: ReturnType<typeof buildTeacherOverview>,
) {
  const groups: Record<Topic, Citation[]> = {
    R: [],
    V: [],
    T: [],
    D: [],
    M: [],
  };
  let unresolved = 0;
  for (const { submitted, tracks, i } of overview.studentProfiles) {
    if (!submitted) continue;
    const s = room.students[i];
    for (const id of new Set(room.config.required)) {
      const track = tracks.find((t) => t.id === id);
      if (
        !track ||
        !["오개념 확인 필요", "오개념 재발"].includes(track.outcome)
      )
        continue;
      const log = s.log.filter((e) => e.id === id);
      if (s.target === id && s.retest?.id === id) log.push(s.retest);
      const latest = log.at(-1);
      if (!latest) continue;
      if (latest.mark !== "개념 오류 의심") {
        if (log.some((e) => e.mark === "개념 오류 의심")) unresolved++;
        continue;
      }
      const stage =
        latest === s.retest ? "독립 재확인" : logStage(latest, log.length - 1);
      if (stage === "예측" || latest.verification === "교사 확인") continue;
      const proof = source(s, latest, stage);
      if (!proof) continue;
      const k = classify(id, proof.quote);
      if (!k) continue;
      const repeat = log.slice(0, -1).some((e, index) => {
        if (
          e.mark !== "개념 오류 의심" ||
          e.stage === "예측" ||
          e.verification === "교사 확인"
        )
          return false;
        const prior = source(s, e, logStage(e, index));
        return prior && classify(id, prior.quote) === k;
      });
      groups[k].push({ student: i + 1, stage, ...proof, repeat });
    }
  }
  const [first, second] = (Object.keys(groups) as Topic[]).sort(
    (a, b) => groups[b].length - groups[a].length,
  );
  const n = groups[first].length;
  const tie = n >= 2 && n === groups[second].length;
  const tied = tie
    ? (Object.keys(groups) as Topic[]).filter((k) => groups[k].length === n)
    : [];
  return { groups, tied, lead: n >= 2 && !tie ? first : null, tie, unresolved };
}
