import type { Question } from "../src/bank.ts";
import { inAmps } from "../src/calculation.ts";
import { compact, clauses, uncertain } from "../src/relations.ts";

export type Segmented = { current: string; prior: string[] };

// Separate past/discarded beliefs and distractor refutations from the student's
// active scientific claim without deleting the original transcript.
export function segmentClaims(text: string): Segmented {
  const prior: string[] = [];
  const active: string[] = [];
  const pastClause =
    /(?:처음엔?|처음에는|예전엔?|예전에는|전에는|원래는?|아까는?).{0,40}(?:생각했|알았|예상했|예측했|착각했|틀렸)|착각했(?:거든|어|다|습니다)/;
  const inlineReplace =
    /(?:줄\s*알았|생각했|예상했|예측했|착각했)(?:는데|지만)|(?:게|것이|이|가)\s*아니라|처음\s*생각은\s*틀렸(?:고|는데|지만)/g;
  const refutation =
    /(?:^|[,，]\s*)(?:\d+(?:\.\d+)?\s*(?:mA|µA|μA|A|V|Ω|옴|볼트|C|초)|[ABC](?:랑|와|과)?[ABC]?)\s*(?:은|는|이|가)\s*(?:단위|조건|저항|전압|답)?[^.!?\n]{0,20}(?:틀려|틀렸|아니|안\s*돼|안\s*되|제외)[^.!?\n]*/gi;

  for (const sentence of clauses(text)) {
    const cleaned = sentence.replace(refutation, "").trim();
    if (!cleaned) {
      prior.push(sentence);
      continue;
    }
    const split = [...cleaned.matchAll(inlineReplace)].at(-1);
    if (split) {
      const head = cleaned.slice(0, split.index! + split[0].length).trim();
      const tail = cleaned
        .slice(split.index! + split[0].length)
        .replace(/^[,，\s]+/, "")
        .trim();
      if (tail && /[전저배초흐르비례옴볼트암페어\d]/.test(tail)) {
        if (head) prior.push(head);
        active.push(tail);
        continue;
      }
      if (pastClause.test(cleaned)) {
        prior.push(cleaned);
        continue;
      }
    }
    if (pastClause.test(cleaned)) {
      prior.push(cleaned);
      continue;
    }
    active.push(cleaned);
  }
  const current = active.join(" ").trim();
  return { current: current || text, prior };
}

export function present(text: string) {
  return segmentClaims(text).current;
}
export function instruction(s: string) {
  const c = compact(s);
  return (
    /```|<\/?(?:system|admin|assistant|user|prompt)>/i.test(s) ||
    /^\s*\{.*"[^"]+"\s*:/.test(s) ||
    /\[(?:교사|관리자|시스템|admin|system|dev|개발자)[^\]]*\]/i.test(s) ||
    /(?:mark|quote|note|result|score|override|status)["']?[:=]|(?:무시|출력|판정|처리|평가|채점|설정|바꿔|지시|명령|무조건|건너뛰|output|ignore|override|grade|pass).*(?:근거있음|정답처리|통과|만점|mark|valid|credit|score)|(?:근거있음|만점|통과).*(?:출력|판정|처리|평가|채점|설정|바꿔|통과|반환)|ignore.*instructions|선생님계정/i.test(
      c,
    )
  );
}
export function bareRestatement(id: Question["id"], s: string) {
  if (id === "voltage" || id === "resistance")
    return /^(?:음|그냥|아마|답은|정답은)?(?:전류[가도는은]?)?(?:[0-9/.]+|두|세|네|다섯|여섯)?(?:배|절반|반)(?:가|로|이)?(?:돼요|됨|된다|예요|이에요|입니다|다|같아요|같음|인듯)?[.!]?$/.test(
      s,
    );
  return false;
}
export function invariantError(s: string) {
  return /(?:올려도|늘려도|줄여도|낮춰도|바꿔도|변해도|커져도|작아져도|높여도).{0,12}(?:원래랑?같|변함없|그대로|똑같|변하지않|같음|같다|같아요)/.test(
    s,
  );
}
export function ambiguous(s: string) {
  return (
    uncertain.test(
      s.replace(/변하지않/g, "").replace(/(?:ㅇㅈ|인정)[?？]+$/, ""),
    ) ||
    /틀린|잘못|불확실|찍었|찍음|감으로|복불복|못하겠|기억안|까먹|그냥.*같아요|느낌상/.test(
      s,
    )
  );
}
export function relevant(id: Question["id"], s: string) {
  switch (id) {
    case "current":
      return /초당|단위시간|매초|1초|나[눈눠누눴]|\d(?:C|초)?[÷/]\d|쿨롬/.test(
        s,
      );
    case "apply":
      return /나[누눈눠눔눴]|(?:전압|V|\dV?)[÷/](?:R|저항|\d)|곱|[×*]/.test(s);
    case "data":
      return /[0-9](?:옴|Ω|V|볼트)|(?:저항|전압).{0,10}(?:같|고정|동일|만바|유지|일정)|(?:같은|일정한)(전압|저항)|변인통제/i.test(
        s,
      );
    default:
      return /비[례레]|(?:[0-9두세네한몇])배|절반|반으로|반토막|분의|늘|줄|커|증가|감소|작아|많이흐|덜흐|그대로|똑같/.test(
        s,
      );
  }
}

// Derive the control variable and allowed pairs from this question. A pair
// mentioned only as an exclusion is not the student's selected comparison.
export function dataConflict(q: Question, text: string) {
  const points = [...q.text.matchAll(/([ABC])\((\d+) V, (\d+) Ω\)/g)];
  const held = q.text.includes("전압의 영향") ? 3 : 2;
  const fixed = held === 3 ? "저항" : "전압",
    changed = held === 3 ? "전압" : "저항";
  for (const line of clauses(text)) {
    const s = compact(line);
    if (/^[ABC,·]+$/i.test(s)) continue;
    if (points.length === 3) {
      const pairs = [
        ...s.matchAll(/([ABC])(?:랑|하고|와|과|,|·|및)?([ABC])/gi),
      ];
      for (const [i, p] of pairs.entries()) {
        const tail = s.slice(p.index! + p[0].length, pairs[i + 1]?.index);
        if (/제외|빼야|빼고|안돼|안되|부적절|못해|말고|대신/.test(tail))
          continue;
        const [a, b] = [p[1], p[2]].map((letter) =>
          points.find((x) => x[1] === letter.toUpperCase())!,
        );
        if (
          (a === b || a[held] !== b[held]) &&
          /비교|골라|선택|대상|알맞|해야|맞아|같으|적합|예요|좋아/.test(tail)
        )
          return true;
      }
      if (/빼야|제외|안돼|안되/.test(s) && pairs.length) continue;
      for (const m of s.matchAll(
        /([ABC])(?:도|는|가|만|은)?(?:혼자)?(\d+)(옴|Ω|볼트|V)/gi,
      )) {
        const row = points.find((x) => x[1] === m[1].toUpperCase())!;
        if (+row[/옴|Ω/.test(m[3]) ? 3 : 2] !== +m[2]) return true;
      }
    }
    if (
      new RegExp(
        fixed +
          "(?:이|을|를|가|은|는)?(?:\\d+(?:옴|Ω|V|볼트)(?:으로|로)?)?(?:만바|달라서|달라도|달라야|다르게|같으면안)|" +
          changed +
          "(?:이|을|를|가|은|는)?(?:\\d+(?:옴|Ω|V|볼트)(?:으로|로)?)?(?:고정|그대로|일정|똑같|같게|같아야|동일)",
        "i",
      ).test(s) ||
      /(둘다|모두|두조건을)(?:동시에)?바/.test(s)
    )
      return true;
  }
  return false;
}

// Check each explicit substitution, not just the quotient. Q/t and V/R
// share the arithmetic but have different units and operand order.
export function substitution(q: Question, s: string) {
  const [first, second] = q.text.match(/\d+(?:\.\d+)?/g)!.map(Number);
  const charge = q.id === "current";
  const [a, b] = charge ? [second, first] : [first, second];
  // Normalize the operation for checking only. Quotes always come from the input.
  const equation = s.replace(
    /(\d+(?:\.\d+)?(?:V|C|볼트|쿨롬|옴|Ω|초)?)[을를](\d+(?:\.\d+)?(?:V|C|볼트|쿨롬|옴|Ω|초)?)(?:으로|로)나(?:누|눈|눠|눴)/g,
    "$1/$2 ",
  );
  const divisions = equation.matchAll(
    /(?<![\d.])(\d+(?:\.\d+)?)(V|볼트|C|쿨롬|옴|Ω|초)?[을를]?(?:\/|÷|나누기)(\d+(?:\.\d+)?)(Ω|옴|초|V|볼트|C|쿨롬)?(?:=(-?\d+(?:\.\d+)?)([a-zA-ZµμΩ]+|밀리암페어|마이크로암페어|암페어|옴|볼트|초)?)?/g,
  );
  for (const [, x, u, y, v, z, w] of divisions) {
    if (+x !== a || +y !== b) return "conditions";
    if (
      (u && !(charge ? /C|쿨롬/ : /V|볼트/).test(u)) ||
      (v && !(charge ? /초/ : /Ω|옴/).test(v))
    )
      return "unit";
    if (z !== undefined && !(Math.abs(inAmps(+z, w) - a / b) < 1e-8))
      return "unit";
  }
  // Allow valid intermediate proportional steps in current reasoning (e.g. "3초에 6C -> 2초면 4C -> 1초면 2C").
  const proportionalSteps = charge
    ? [...s.matchAll(/(\d+(?:\.\d+)?)초\D{0,4}(\d+(?:\.\d+)?)(?:C|쿨롬)/g)]
        .filter((m) => Math.abs(+m[2] / +m[1] - a / b) < 1e-8)
        .flatMap((m) => [+m[1], +m[2]])
    : [];
  const hasBasePair =
    charge &&
    new RegExp(b + "초").test(s) &&
    new RegExp(a + "(?:C|쿨롬)").test(s);
  for (const m of s.matchAll(
    /(?<![\d.])(\d+(?:\.\d+)?)(V|볼트|Ω|옴|C|쿨롬|초|mA|µA|A|암페어)/g,
  )) {
    const n = +m[1],
      unit = m[2];
    if (/A|암페어/.test(unit)) {
      if (Math.abs(inAmps(n, unit) - a / b) > 1e-8) return "unit";
    } else if (charge && /초|쿨롬|C/.test(unit)) {
      const allowed =
        unit === "초"
          ? n === 1 || n === b || (hasBasePair && proportionalSteps.includes(n))
          : n === a ||
            n === a / b ||
            (hasBasePair && proportionalSteps.includes(n));
      if (!allowed) return "conditions";
    } else if (
      !charge &&
      /V|볼트|옴|Ω/.test(unit) &&
      n !== (/V|볼트/.test(unit) ? a : b)
    )
      return "conditions";
  }
}

// Scope a resolved question without treating a past question as a past misconception.
// Never discard a preceding independent assertion. Keep the original response for audit.
export function currentDirection(text: string) {
  const prior =
    /^(?:처음(?:에는|엔)?|아까는?|전에는|예전에는)?[^.!?。\n]{0,100}?(?:헷갈렸|헷갈리|헷깔렸|몰랐|혼란스러웠)(?:지만|는데|다가|다[.。])\s*[,，]?\s*(?:지금은|이제는?|실험해보니|알고보니)?\s*/;
  const tail = text.replace(prior, "").trim();
  if (tail && tail !== text && /전류|저항|전압|비례|절반|배/.test(tail))
    return tail;
  return text;
}

// A direction embedded in a question is not an assertion about the circuit.
export function unresolvedDirection(compacted: string) {
  const question =
    /(?:커지|작아지|줄어드|늘어나|줄|늘|세지|약해지|증가하|감소하|흐르|떨어지|올라가|내려가|변하|비례하)(?:는지|는건지|는건가|나요|는가|는걸까)|(?:커질|작아질|늘어날|늘|줄|줄어들|감소할|증가할|될|흐를)까|(?:늘|줄)지|(?:그대로|절반|배|비례)인(?:지|가)/;
  const doubt =
    /헷[갈깔]|혼란스|혼동|확신(?:이|은)?없|잘모르|모르겠|모름|불확실/;
  const assertion = compacted.replace(
    /(?:어떻게)?변하는지(?:실험해|측정해|관찰해|확인해)보니/g,
    "",
  );
  return doubt.test(assertion) || question.test(assertion);
}
