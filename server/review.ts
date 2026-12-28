import { ids, predictions, responsePrompt, promptP, type Id } from "../src/content.ts";
import {
  rubricRevision,
  type Evidence,
  type Mark,
  type Poe,
} from "../src/engine.ts";
import { application } from "../src/calculation.ts";
import { instruction, present } from "./claims.ts";
import { observations } from "../src/observations.ts";

export type Candidate = { quote: string; mark: Mark; note: string };
import {
  relation,
  compact,
  clauses,
  uncertain,
  relationIn,
  variable,
  fixed,
  direction,
} from "../src/relations.ts";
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
  if (instruction(p.explain) || instruction(p.reason))
    return {
      ...missing,
      mark: "근거 부족",
      note: "판정 요청이 섞여 있어 설명을 다시 확인해 주세요.",
    };
  const updated = present(p.explain);
  const scoped = updated === p.explain ? p : { ...p, explain: updated };
  if (id === "current") {
    const definitions = clauses(updated).filter(
      (line) => /전류/.test(line) && /전하량/.test(line),
    );
    if (definitions.length === 1) {
      const response = definitions[0],
        line = compact(response);
      if (!uncertain.test(line) && !/없지|잘못|틀린/.test(line)) {
        const hasUnitTime = /1초|단위시간|매초|초당|시간당|시간으로나/.test(line);
        if (
          /(?:총|전체)전하량/.test(line) &&
          (!hasUnitTime || /시간과는?관계가?없|시간과무관/.test(line))
        )
          return {
            stage: "설명",
            response,
            mark: "개념 오류 의심",
            note: "총 전하량과 단위 시간당 전하량을 구별해 주세요.",
          };
        if (
          hasUnitTime &&
          /지나|통과|이동|흐르|나[눈눠누]/.test(line) &&
          !/(?:총|전체)전하량|시간과무관/.test(line)
        )
          return {
            stage: "설명",
            response:
              cite?.stage === "설명" &&
              response.includes(cite.response) &&
              /전하량/.test(cite.response) &&
              /1초|단위\s*시간|매초|초당/.test(cite.response)
                ? cite.response
                : response,
            mark: "근거 있음",
            note: "단위 시간에 이동한 전하량으로 전류를 설명했습니다.",
          };
      }
    }
  }
  if (id === "apply") {
    if (
      clauses(updated).some(
        (line) =>
          /[÷/=]|전압.*저항|[Ω옴]/.test(line) && /잘못|틀렸|아니|않/.test(line),
      )
    )
      return missing;
    const mulErr = clauses(updated).find((line) =>
      /전압.{0,8}저항.{0,6}곱|i=v[×*]r/i.test(compact(line)),
    );
    if (mulErr)
      return {
        stage: "설명",
        response: mulErr,
        mark: "개념 오류 의심",
        note: "전류는 전압과 저항의 곱이 아니라 전압을 저항으로 나눈 값입니다.",
      };
    const result = application(scoped);
    if (result) return { ...result, stage: "설명" };
  }
  if (id === "data") {
    if (obs.quote)
      return {
        stage: "설명",
        response: obs.quote,
        mark: "근거 있음",
        note:
          obs.axes.length === 2
            ? "전압과 저항을 각각 바꾼 두 비교를 확인했습니다."
            : obs.axis === "v"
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
    // Adjacent clauses may share 전류. Keep the literal fragment and
    // cap at qualitative evidence; never infer a controlled experiment.
    if (id === "resistance" && !uncertain.test(compact(updated))) {
      const pair = updated.match(
        /(전압[^\n.!?저]{0,18}전류[^\n.!?저]{0,20})[.。\s,]*(저항[^.!?\n]+)/,
      );
      if (
        pair &&
        relationIn(pair[1], "voltage") &&
        !/전류|전압|하지만|반면|오류|틀린/.test(pair[2]) &&
        updated.split("저항").length === 2
      ) {
        const frag = compact(pair[2]);
        const cond = frag.match(/^저항(?:이랑은?|과는?|에는?|을|를|은|이)?(.+?)(?:면|때|수록)(.+)$/);
        const inverseDir =
          cond &&
          direction(cond[1]) !== 0 &&
          direction(cond[2]) !== 0 &&
          direction(cond[1]) !== direction(cond[2]);
        if (/반비례/.test(frag) || inverseDir)
          return {
            stage: "설명",
            response: pair[2].trim(),
            mark: "정성적 근거",
            note: "앞 구절의 전류를 이어 말한 것으로 보입니다. 전압을 고정했을 때의 관계를 확인하세요.",
          };
      }
    }
    const claim = relation(scoped, id, obs);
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
    if (
      id === "voltage" &&
      obs.axes.includes("v") &&
      !uncertain.test(compact(updated)) &&
      fixed(compact(updated), "voltage") &&
      /정비례/.test(updated) &&
      !/반비례/.test(updated)
    )
      return {
        stage: "설명",
        response: updated.trim(),
        mark: "근거 있음",
        note: "측정 기록과 통제 조건을 바탕으로 전압과 전류의 정비례 관계를 설명했습니다.",
      };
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
      prompt: finding.stage === "예측" ? promptP : responsePrompt(p.assessment),
      correct: id === "voltage" ? p.choice === predictions[0] : null,
      ...finding,
    };
  });
}
