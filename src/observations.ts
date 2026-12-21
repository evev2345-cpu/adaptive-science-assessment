import { inAmps } from "./calculation.ts";
import { amps, type Poe } from "./engine.ts";

// Compare only pairs actually mentioned by the student. The table alone is
// never an explanation. Keep the original offsets, including decimal points.

export function observations({ rows, explain }: Poe) {
  const readings = [
    ...explain.matchAll(
      /(?<![\d.-])(\d+(?:\.\d+)?)\s*(V|볼트|Ω|옴)[^\d.!?\n-]{0,16}(?:→|->)?\s*(\d+(?:\.\d+)?)\s*([µμum]?A|마이크로암페어|밀리암페어|암페어)/gi,
    ),
  ];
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
  const axes = [...verified.keys()];
  return {
    axes,
    axis: axes.at(0),
    quote: verified.values().next().value ?? "",
    invalid,
    verified,
  };
}
