import { amps, type Evidence, type Poe } from "./engine.ts";

export type Calculation = {
  formula: boolean;
  checks: {
    expression: string;
    expected: number | null;
    correct: boolean;
    context: "recorded" | "new" | "unmatched";
  }[];
};
type Finding = Pick<
  Evidence,
  "response" | "mark" | "correct" | "note" | "calculation"
>;
const matches = (actual: number, expected: number) =>
  Math.abs(actual - expected) < 1e-9 || actual === Number(expected.toFixed(3));

// Case matters for SI prefixes. Never silently drop an unfamiliar suffix.
export function inAmps(value: number, unit = "A") {
  if (["A", "a", "암페어"].includes(unit)) return value;
  if (["mA", "ma", "밀리암페어"].includes(unit)) return value / 1000;
  if (["µA", "μA", "uA", "마이크로암페어"].includes(unit)) return value / 1e6;
  return NaN;
}

// Only evaluate explicit divisions. A bare denominator is not evidence that
// the student intentionally chose a different resistance.
export function application(p: Poe): Finding | undefined {
  const text = p.explain;
  const formula = text.match(
    /\bI\s*=\s*V\s*[÷/]\s*R\b|전류\s*=\s*전압\s*[÷/]\s*저항|전압을?\s*저항으로\s*나[눈누눠]/i,
  );
  const arithmetic = [
    ...text.matchAll(
      /(?<![\d.\-])(\d+(?:\.\d+)?)\s*(?:V|볼트)?\s*[÷/]\s*(\d+(?:\.\d+)?)\s*(?:Ω|옴)?\s*=\s*(-?\d+(?:\.\d+)?)(?:\s*([a-zµμ]+|마이크로암페어|밀리암페어|암페어|옴|볼트|Ω))?/gi,
    ),
  ];
  if (!arithmetic.length) {
    // An explicit V, R and I triplet can show transfer without a written
    // division. Ignore ambiguous statements with multiple possible pairings.
    const units = [
      ...text.matchAll(
        /(?<![.\d-])(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴|[µμum]?A|마이크로암페어|밀리암페어|암페어)/gi,
      ),
    ];
    const volt = units.find((u) => /V|볼트/i.test(u[2]));
    const ohm = units.find((u) => /Ω|옴/i.test(u[2]));
    const amp = units.find((u) => /A|암페어/i.test(u[2]));
    if (
      units.length === 3 &&
      volt &&
      ohm &&
      amp &&
      +ohm[1] > 0 &&
      !/모르|아니|않|틀렸|잘못|[?？]/.test(text)
    ) {
      const v = +volt[1],
        r = +ohm[1];
      const recorded = p.rows.some((row) => row.v === v && row.r === r);
      const distinct =
        !p.rows.some((row) => row.v === v) ||
        /다른|새로운|바꾸|바꾼|만약/.test(text);
      const response = text.slice(
        units[0].index,
        units[2].index + units[2][0].length,
      );
      if (
        !recorded &&
        distinct &&
        !/[.!?。](?!\d)/.test(response) &&
        matches(inAmps(+amp[1], amp[2]), amps(v, r))
      )
        return {
          response,
          mark: "근거 있음",
          correct: true,
          note: "별도로 제시한 전압·저항에 대한 전류가 일치합니다.",
          calculation: { formula: !!formula, checks: [] },
        };
    }
    if (!formula) return;
  }
  // Do not pair a voltage from one sentence with a resistance in another.
  const contexts = text.split(/(?<!\d)\.|\.(?!\d)|[!?。\n]/);

  const checks: Calculation["checks"] = arithmetic.map((m) => {
    const v = +m[1],
      r = +m[2],
      expected = r > 0 ? amps(v, r) : null;
    const explicit = contexts.some((line) => {
      if (!line.includes(m[0].trim()) || /아니|않|모르|잘못/.test(line))
        return false;
      if (
        p.rows.some((row) => row.v === v) &&
        !/다른|새로운|바꾸|바꾼|만약/.test(line)
      )
        return false;
      const values = [...line.matchAll(/(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴)/gi)];
      return (
        values.some((x) => +x[1] === v && /V|볼트/i.test(x[2])) &&
        values.some((x) => +x[1] === r && /Ω|옴/.test(x[2]))
      );
    });
    return {
      expression: m[0],
      expected,
      correct: expected !== null && matches(inAmps(+m[3], m[4]), expected),
      context: p.rows.some((row) => row.v === v && row.r === r)
        ? "recorded"
        : explicit
          ? "new"
          : "unmatched",
    };
  });
  const wrong = checks.some((c) => !c.correct);
  const transfer =
    checks.length > 0 &&
    !wrong &&
    checks.some((c) => c.context === "new") &&
    checks.every((c) => c.context !== "unmatched");
  const note = [
    formula ? "전류 공식 I = V/R을 제시했습니다." : "",
    ...checks.map((c, i) => {
      const context =
        c.context === "recorded"
          ? "기록된 회로와 일치"
          : c.context === "new"
            ? "별도로 명시한 전압·저항 조건"
            : `대입 조건이 측정 기록과 다릅니다(기록 저항 ${[...new Set(p.rows.map((row) => row.r))].join(", ")} Ω). 별도 조건인지 확인하세요`;
      const m = arithmetic[i];
      const result =
        c.expected === null
          ? "0으로 나눌 수 없습니다"
          : `${m[1]}/${m[2]} = ${Number(c.expected.toFixed(6))} A${c.correct ? " (계산 일치)" : " (계산 불일치 · 단위 확인)"}`;
      return result + ". " + context + ".";
    }),
    transfer
      ? "새 조건에서 전류 계산을 확인했습니다."
      : "새 상황에 대한 올바른 적용은 추가 확인이 필요합니다.",
  ]
    .filter(Boolean)
    .join(" ");
  const first = Math.min(
    formula?.index ?? Infinity,
    arithmetic[0]?.index ?? Infinity,
  );
  const last = arithmetic.at(-1);
  const end = Math.max(
    last ? last.index + last[0].length : 0,
    formula ? formula.index! + formula[0].length : 0,
  );
  const response = text.slice(first, end);
  return {
    response,
    mark: wrong ? "계산 실수" : transfer ? "근거 있음" : "근거 부족",
    correct: wrong ? false : transfer ? true : null,
    note,
    calculation: { formula: !!formula, checks },
  };
}
