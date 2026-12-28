import { inAmps } from "./calculation.ts";
import { amps, type Poe } from "./engine.ts";

// Compare only pairs actually mentioned by the student. The table alone is
// never an explanation. Keep the original offsets, including decimal points.

export function observations({ rows, explain }: Poe, allowOrderedPairs = false) {
  const readings = [
    ...explain.matchAll(
      /(?<![\d.-])(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴)[^\d.!?\n-]{0,16}(?:→|->)?\s*(\d+(?:\.\d+)?)\s*([µμum]?A|마이크로암페어|밀리암페어|암페어)/gi,
    ),
  ].filter((match) => !allowOrderedPairs || !match[0].includes("각각"));
  const points = readings.map((match) => {
    const axis = /V|볼트/i.test(match[2]) ? "v" : "r";
    const row = rows.find(
      (p) =>
        p[axis] === +match[1] &&
        Number(amps(p.v, p.r).toFixed(3)) === inAmps(+match[3], match[4]),
    );
    return { match, row, axis } as const;
  });
  const invalid = points.some((o) => !o.row);
  const verified = new Map<"v" | "r", string>();
  if (!invalid) {
    for (const a of points)
      for (const b of points) {
        if (
          !a.row ||
          !b.row ||
          a.match.index >= b.match.index ||
          verified.has(a.axis) ||
          a.axis !== b.axis
        )
          continue;
        const fixed = a.axis === "v" ? "r" : "v";
        if (a.row[fixed] !== b.row[fixed] || a.row[a.axis] === b.row[b.axis])
          continue;
        const quote = explain.slice(
          a.match.index,
          b.match.index + b.match[0].length,
        );
        // A denial may precede the first number or follow the last one.
        const left =
          explain
            .slice(0, a.match.index)
            // Scope negation to the reported measurement, not a prior prediction.
            .split(
              /(?:줄\s*알았|생각했|예상했|예측했)(?:는데|지만)|(?:그런데|하지만|실제로는|관찰해\s*보니)/,
            )
            .at(-1)!
            .split(/[!?。\n]|\.(?!\d)/)
            .at(-1) ?? "";
        const right = explain
          .slice(b.match.index + b.match[0].length)
          .split(/[!?。\n]|\.(?!\d)/)[0];
        if (
          /모르|아니|아님|않|틀리|틀린|틀렸|잘못|오류|거짓|부정확|맞지\s*않/.test(
            left + quote + right,
          )
        )
          continue;
        verified.set(a.axis, quote);
      }
  }
  if (allowOrderedPairs && !invalid) {
    // Explicit "respectively" links the two conditions to the two currents.
    const lists = explain.matchAll(/(?<![\d.-])(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴)\s*(?:와|과|,)\s*(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴)\s*(?:에서는|에서|일\s*때)?\s*(?:전류(?:가|는)\s*)?각각\s*(\d+(?:\.\d+)?)\s*([µμum]?A|마이크로암페어|밀리암페어|암페어)\s*(?:와|과|,)\s*(\d+(?:\.\d+)?)\s*([µμum]?A|마이크로암페어|밀리암페어|암페어)/gi);
    for (const m of lists) {
      const axis = /V|볼트/i.test(m[2]) ? "v" : "r";
      const secondAxis = /V|볼트/i.test(m[4]) ? "v" : "r";
      if (axis !== secondAxis || +m[1] === +m[3] || verified.has(axis)) continue;
      const left = explain.slice(0, m.index).split(/[!?。\n]|\.(?!\d)/).at(-1) ?? "";
      const right = explain.slice(m.index + m[0].length).split(/[!?。\n]|\.(?!\d)/)[0];
      if (/모르|아니|않|틀리|틀린|틀렸|잘못|오류|거짓|부정확|예상했|예측했|것\s*같|인\s*줄|아마/.test(left + right)) continue;
      const fixed = axis === "v" ? "r" : "v";
      const agrees = (p: Poe["rows"][number], value: string, current: string, unit: string) =>
        p[axis] === Number(value) && Number(amps(p.v, p.r).toFixed(3)) === inAmps(Number(current), unit);
      if (rows.some((a) => agrees(a, m[1], m[5], m[6]) &&
          rows.some((b) => a[fixed] === b[fixed] && agrees(b, m[3], m[7], m[8]))))
        verified.set(axis, m[0]);
    }
  }
  const axes = [...verified.keys()];
  return {
    axes,
    axis: axes.at(0),
    quote: verified.values().next().value ?? "",
    invalid,
    verified,
  };
}
