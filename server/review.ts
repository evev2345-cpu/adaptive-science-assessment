import { ids, predictions, promptE, promptP, type Id } from "../src/content.ts";
import {
  rubricRevision,
  type Evidence,
  type Mark,
  type Poe,
} from "../src/engine.ts";
import { application } from "../src/calculation.ts";
import { observations } from "../src/observations.ts";

export type Candidate = { quote: string; mark: Mark; note: string };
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
function factor(value: string) {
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
function direction(value: string) {
  if (/감소|낮|줄|작|떨어|내리|적어|약해/.test(value)) return -1;
  if (/증가|높|커|크|늘|키우|올리|올렸|많아|강해|올라/.test(value)) return 1;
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
      "[과와은는이가의]*전류|전류[과와은는이가의]*" +
      x +
      ")[은는이가와과에의]*(반비례|정비례|비례)",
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
    if (u && /그대로|일정|변하지않|같다/.test(change)) return "error";
  }
}
function relation(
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
        (stage === "설명" && observed.axis === (id === "voltage" ? "v" : "r"));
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
    if (id === "resistance" && observed.axis === "v")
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
        "최초 예측과 달리 관찰 후 설명에서 관계를 수정했습니다. " + claim.note;
    return claim;
  }
}
// Normalize only whitespace for alignment. The displayed quote is always a
// slice of the student's text, never reconstructed by the model.
function locate(p: Poe, quote: string) {
  const target = compact(quote);
  if (target.length < 2) return;
  for (const stage of ["설명", "예측"] as const) {
    const raw = stage === "설명" ? p.explain : p.reason;
    const start = compact(raw).indexOf(target);
    if (start < 0) continue;
    const offsets = [...raw.matchAll(/\S/g)];
    const response = raw.slice(
      offsets[start].index,
      offsets[start + target.length - 1].index + 1,
    );
    return { stage, response };
  }
}

function evaluate(
  id: Id,
  p: Poe,
  e: Candidate,
  obs: ReturnType<typeof observations>,
): Partial<Evidence> & Pick<Evidence, "response" | "mark"> {
  const cite = locate(p, e.quote);
  const missing = {
    response: "",
    mark: e.mark === "판독 불가" ? "판독 불가" : "근거 부족",
    note: "관련된 원문 근거를 확인하지 못했습니다.",
  } as const;
  if (id === "apply") {
    const result = application(p);
    if (result) return { ...result, stage: "설명" };
  }
  if (id === "data") {
    if (obs.quote)
      return {
        stage: "설명",
        response: obs.quote,
        mark: "근거 있음",
        note:
          obs.axis === "v"
            ? "저항이 같은 두 전압 조건의 전류를 인용했습니다."
            : "전압이 같은 두 저항 조건의 전류를 인용했습니다.",
      };
    if (obs.invalid)
      return {
        ...missing,
        note: "설명의 수치와 측정 기록이 일치하지 않습니다.",
      };
  }
  if (id === "voltage" || id === "resistance") {
    const claim = relation(p, id, obs);
    if (claim) {
      // Never use a fabricated full-credit explanation to complete a
      // directional statement. Explicit relations stand on their own.
      if (
        !cite &&
        e.quote.trim() &&
        e.mark === "근거 있음" &&
        claim.mark === "정성적 근거" &&
        !/비례/.test(claim.response)
      )
        return missing;
      if (
        cite?.stage === claim.stage &&
        claim.response.includes(cite.response) &&
        relationIn(cite.response, id) === relationIn(claim.response, id)
      )
        return { ...claim, response: cite.response };
      return claim;
    }
  }
  if (!cite) return missing;
  const s = compact(cite.response);
  const raw = cite.stage === "예측" ? p.reason : p.explain;
  if (
    clauses(raw).some(
      (line) => compact(line).includes(s) && uncertain.test(compact(line)),
    )
  )
    return missing;
  // A model assessment outside the numerical checks needs an on-topic passage.
  const quoted = (mark: Mark, note: string) => ({ ...cite, mark, note });
  switch (id) {
    case "current":
      if (!/전하|전자/.test(s)) return missing;
      if (
        e.mark === "근거 있음" &&
        /1초|초당|단위시간|매초|시간당|시간으로나/.test(s)
      )
        return quoted(e.mark, e.note);
      if (e.mark === "개념 오류 의심" && /전체|총량|모두/.test(s))
        return quoted(e.mark, e.note);
      break;
    case "apply":
      if (/전압.*저항.*곱|i=v[×*]r/i.test(s) && e.mark === "개념 오류 의심")
        return quoted(e.mark, e.note);
      break;
    case "data":
      if (
        cite.stage === "설명" &&
        /비교|변인|조건/.test(s) &&
        /전압|저항/.test(s) &&
        e.mark === "개념 오류 의심"
      )
        return quoted(e.mark, e.note);
      break;
    case "voltage":
    case "resistance": {
      const other = id === "voltage" ? "resistance" : "voltage";
      if (
        !s.includes(variable[id]) ||
        !s.includes("전류") ||
        fixed(s, other) ||
        relationIn(s, other)
      )
        break;
      if (
        (e.mark === "정성적 근거" || e.mark === "근거 있음") &&
        /비례|증가|감소|늘|커|작|비율|줄|많|흐르|흐른|강|약|배수/.test(s)
      ) {
        if (
          e.mark === "근거 있음" &&
          fixed(s, id) &&
          (id === "voltage" ? /같은비율|배수만큼/.test(s) : /역수/.test(s))
        )
          return quoted(e.mark, e.note);
        return quoted(
          "정성적 근거",
          "관계에 대한 설명이 있습니다. 변화 방향과 정량 관계를 다시 확인하세요.",
        );
      }
      if (e.mark === "개념 오류 의심" && /무관|상관없|변화없|불변/.test(s))
        return quoted(e.mark, e.note);
      break;
    }
  }
  return missing;
}
export function review(
  p: Poe,
  model: string,
  candidates: Record<Id, Candidate>,
): Evidence[] {
  const obs = observations(p);
  return ids.map((id) => {
    const finding = evaluate(id, p, candidates[id], obs);
    return {
      id,
      model,
      revision: rubricRevision,
      prompt: finding.stage === "예측" ? promptP : promptE,
      correct: id === "voltage" ? p.choice === predictions[0] : null,
      ...finding,
    };
  });
}
