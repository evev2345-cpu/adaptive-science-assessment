import { predictions } from "./content.ts";
import type { Mark, Poe } from "./engine.ts";
import type { observations } from "./observations.ts";
export { compact, clauses, uncertain, relationIn, variable, fixed, direction };
type Stage = "예측" | "설명";
type Claim = { mark: Mark; response: string; stage: Stage; note: string };
type Relation = "voltage" | "resistance";
const variable = { voltage: "전압", resistance: "저항" };
const compact = (text: string) => text.replace(/\s/g, "");
const uncertain = /아니|아님|않|모르|틀렸|거짓|인줄|라고생각했|[?？]/;
function clauses(text: string) {
  return (
    text
      .match(/(?:[^.!?。\n]|\.(?=\d))+[.!?。]?/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? []
  );
}
// Separate linked assertions without splitting decimal numbers or a condition
// from its conclusion. In particular, an earlier belief is not a second vote.
function assertions(text: string) {
  return clauses(text).flatMap((sentence) =>
    sentence
      .split(
        /(?:하지만|그러나|그런데|반면|실제로는|(?<=생각했|알았|예상했|예측했)지만|는데[,，]?\s*(?=실험|관찰|저항|전압)|[,，;]\s*(?=저항|전압|일정한?\s*전압))/,
      )
      .map((s) => s.trim())
      .filter(Boolean),
  );
}
function fixed(s: string, id: Relation) {
  const other = id === "voltage" ? "저항" : "전압";
  return new RegExp(
    other +
      "(?:[은는이가을를]|값|\\d|[.Ω옴V볼트]){0,12}(?:으로|로)?(?:고정|그대로|일정|같|동일|유지|변하지않)|(?:일정한?|같은|고정된)" +
      other,
    "i",
  ).test(s);
}
const ratio = /(\d+(?:\.\d+)?(?:\/\d+)?|두|세|네|다섯|여섯)배|절반|반으로/;
export function factor(value: string) {
  const parts = value.match(/([이삼사오육])분의일/);
  if (parts) return 1 / ("이삼사오육".indexOf(parts[1]) + 2);
  const fraction = value.match(/(\d+)분의(\d+)/);
  if (fraction) return Number(fraction[2]) / Number(fraction[1]);
  const m = value.match(ratio);
  if (!m) return;
  if (!m[1]) return 0.5;
  const words: Record<string, number> = {
    두: 2,
    세: 3,
    네: 4,
    다섯: 5,
    여섯: 6,
  };
  const [a, b = "1"] = m[1].split("/");
  return words[a] ?? Number(a) / Number(b);
}
// Normalize common Korean irregular verb/adjective stems for direction checks
// without altering the student's displayed quote.
function normalizeKorean(value: string) {
  return value
    .replace(/흘러|흐른|흘렀|흐르/g, "흐르")
    .replace(/줄어들|줄어든|줄어들어|줄어/g, "줄어")
    .replace(/커졌|커져|커지/g, "커")
    .replace(/작아졌|작아져|작아지/g, "작아")
    .replace(/높히|높여|높였|높이/g, "높")
    .replace(/낮춰|낮췄|낮추/g, "낮")
    .replace(/늘어나|늘었|늘어/g, "늘");
}
function direction(value: string) {
  const s = normalizeKorean(value);
  const neg = /감소|낮|줄|작|떨어|내리|적어|약해|덜흐르|적게흐르/.test(s);
  const pos = /증가|높|커|크|늘|키울|키우|올려|올리|올렸|많아|많이흐르|잘흐르|잘통|강해|올라|세게|세져|세지|쎄져/.test(s);
  if (neg && pos) return 0;
  if (neg) return -1;
  if (pos) return 1;
  return 0;
}
// Work on one variable/current claim at a time. Do not let an adjacent
// resistance claim supply the direction or multiplier for voltage.
function relationIn(line: string, id: Relation) {
  const x = variable[id],
    other = id === "voltage" ? "저항" : "전압";
  const text = compact(line);
  const named = new RegExp(
    "(?:" +
      x +
      "[과와은는이가의랑]*전류|전류[과와은는이가의]*" +
      x +
      ")[은는이가와과에의랑]*(반비례|정비례|비례)",
  ).exec(text);
  if (named) {
    const expected =
      id === "resistance" ? named[1] === "반비례" : named[1] !== "반비례";
    return expected ? "quantified" : "error";
  }
  for (const part of text.split(x).slice(1)) {
    const scoped = part.split(other)[0];
    const [before, after] = scoped.split("전류");
    if (!after || /일정|고정|그대로/.test(before)) continue;
    const change = after.split(/[,，;]|그리고|반면|전류/)[0];
    if (
      /감소|낮|줄|작|떨어|내리|적어|약해/.test(change) &&
      /증가|높|커|크|늘|키울|키우|올려|올리|올렸|많아|강해|올라/.test(change)
    )
      return "error";
    if (id === "resistance" && /정비례/.test(change)) return "error";
    if (id === "voltage" && /반비례/.test(change)) return "error";
    const a = factor(before),
      b = factor(change);
    if (a && b) {
      if (a === 1 || !Number.isFinite(a) || !Number.isFinite(b)) return;
      if (
        (a > 1 && /감소|줄|작|낮/.test(before)) ||
        (b > 1 && /감소|줄|작|낮/.test(change))
      )
        return;
      return Math.abs((id === "resistance" ? 1 / a : a) - b) < 1e-8
        ? "quantified"
        : "error";
    }
    const u = a ? Math.sign(a - 1) : direction(before),
      v = b ? Math.sign(b - 1) : direction(change);
    if (u && v)
      return (id === "resistance" ? u !== v : u === v) ? "direction" : "error";
    if (
      (u || /바꿔도|바꾸어도|변해도/.test(before)) &&
      /그대로|일정|변하지않|똑같|같다/.test(change)
    )
      return "error";
  }
}
export function relation(
  p: Poe,
  id: Relation,
  observed: ReturnType<typeof observations>,
): Claim | undefined {
  for (const stage of ["설명", "예측"] as const) {
    const raw = stage === "설명" ? p.explain : p.reason;
    const claims: Claim[] = [];
    for (const line of assertions(raw)) {
      const s = compact(line);
      if (
        uncertain.test(s.replace(/변하지않/g, "")) ||
        /예상했|생각했|알았|예측했|처음에/.test(s)
      )
        continue;
      const kind = relationIn(line, id);
      if (!kind) continue;
      const controlled =
        clauses(raw).some(
          (c) => !uncertain.test(compact(c)) && fixed(compact(c), id),
        ) ||
        s.includes(variable[id] + "만") ||
        (stage === "설명" &&
          observed.axes.includes(id === "voltage" ? "v" : "r"));
      const error = kind === "error";
      const full = kind === "quantified" && controlled;
      const note = error
        ? "변화 관계에 오류가 의심됩니다. 다른 조건에서 다시 확인하세요."
        : full
          ? "통제 조건과 정량 관계를 확인했습니다."
          : kind === "quantified"
            ? "관계는 언급했지만 일정하게 둔 변인을 추가 확인하세요."
            : "변화 방향의 근거가 있습니다. 통제 조건과 배수 관계를 확인하세요.";
      claims.push({
        stage,
        response: line,
        mark: error ? "개념 오류 의심" : full ? "근거 있음" : "정성적 근거",
        note,
      });
    }
    if (!claims.length) {
      // Explicit rejection in E must not silently restore a positive P claim.
      if (
        stage === "설명" &&
        clauses(raw).some(
          (c) => relationIn(c, id) && uncertain.test(compact(c)),
        )
      )
        return {
          stage,
          response: "",
          mark: "근거 부족",
          note: "설명에서 관계를 부정하거나 유보했습니다. 추가 확인이 필요합니다.",
        };
      continue;
    }
    if (
      claims.some((c) => c.mark === "개념 오류 의심") &&
      claims.some((c) => c.mark !== "개념 오류 의심")
    )
      return {
        stage,
        response: "",
        mark: "근거 부족",
        note: "같은 단계의 설명이 상충합니다. 추가 확인이 필요합니다.",
      };
    const claim = claims.find((c) => c.mark === "근거 있음") ?? claims[0];
    if (
      id === "resistance" &&
      observed.axis === "v" &&
      !observed.axes.includes("r")
    )
      claim.note +=
        " 전압을 바꾼 측정 쌍은 저항 관계의 직접 검증 자료가 아닙니다.";
    if (
      id === "voltage" &&
      stage === "예측" &&
      p.choice !== predictions[0] &&
      claim.mark === "근거 있음"
    )
      return {
        ...claim,
        mark: "근거 부족",
        note: "예측 선택과 이유가 일치하지 않습니다. 관찰 후 관계를 다시 확인하세요.",
      };
    if (
      id === "voltage" &&
      stage === "설명" &&
      p.choice !== predictions[0] &&
      claim.mark === "근거 있음"
    )
      claim.note =
        (p.choice === predictions[3]
          ? "예측을 보류한 뒤 설명에서 관계를 제시했습니다. "
          : "최초 예측과 달리 관찰 후 설명에서 관계를 수정했습니다. ") +
        claim.note;
    return claim;
  }
}
