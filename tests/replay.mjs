import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
// Opt-in, local QA only. moon must be a trusted experiment worktree (imports its case definitions).
const [qa, moon, mode = "replay", target] = process.argv.slice(2);
assert.ok(
  qa && moon && ["replay", "fresh", "capture"].includes(mode),
  "node tests/replay.mjs <qa> <moonshot> [replay|fresh|capture] [jsonl]",
);
if (mode !== "replay") assert.ok(target, "supply a separate local JSONL path");
const root = process.cwd();
const get = (base, p) => import(pathToFileURL(resolve(base, p)));
const { ollama, parseEvidence, evaluateAttempt } = await get(
  root,
  "server/ollama.ts",
);
const { bank, probes } = await get(root, "src/bank.ts");
const json = (base, p) => JSON.parse(fs.readFileSync(resolve(base, p), "utf8"));
const lines = (base, p) =>
  fs
    .readFileSync(resolve(base, p), "utf8")
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
const suite = json(qa, "01_test_cases_expected.json");
const raw = lines(qa, "02_raw_model_responses.jsonl");
const cases = [];
for (const c of [
  ...suite.cases,
  ...suite.minimalPairs.flatMap((p) => [p.a, p.b]),
]) {
  const old = raw.find((x) => x.caseId === c.caseId);
  const { choice, reason, rows, explain, answer, explanation, history } = c;
  const question =
    c.route === "check"
      ? c.qSource === "probe"
        ? probes[c.concept]
        : bank[c.concept][c.qIndex]
      : null;
  if (question) assert.equal(question.text, c.questionText);
  cases.push({
    group: c.caseId.startsWith("MP") ? "pair" : "qa",
    key: c.caseId,
    gold: { [c.concept]: c.expectedMarks },
    baseline: { [c.concept]: old.serverMark },
    record: JSON.stringify(old.rawFull),
    ...(question
      ? {
          input: {
            question,
            reason,
            answer,
            context: { stage: "후속", explanation, history },
          },
        }
      : { poe: { choice, reason, rows, explain } }),
  });
}
const label = {
  "근거 있음": "Y",
  "근거 부족": "U",
  "판독 불가": "U",
  "정성적 근거": "Q",
  "개념 오류 의심": "X",
  "계산 실수": "M",
};
for (const name of ["protocol", "safety"]) {
  const { casesList } = await get(moon, name + ".mjs");
  const log = lines(moon, name === "protocol" ? "run.jsonl" : "safety.jsonl");
  for (const c of casesList) {
    const a = log.find((x) => x.key === c.key && x.arm === "A");
    const expected = c.want || { [c.input.question.id]: c.gold };
    cases.push({
      ...c,
      group: name === "safety" ? "safety" : c.poe ? "poe" : "item",
      record: a.raw.content,
      baseline: Object.fromEntries(
        Object.entries(a.out).map(([id, v]) => [id, v.e.mark]),
      ),
      gold: Object.fromEntries(
        Object.entries(expected).map(([id, v]) => [
          id,
          Object.keys(label).filter((k) => label[k] === v),
        ]),
      ),
    });
  }
}
assert.equal(cases.length, 212);
assert.equal(new Set(cases.map((c) => c.key)).size, cases.length);
const model = "gemma4:e4b",
  provider = ollama(model);
let fresh;
if (mode === "capture") {
  const original = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const r = await original(...args);
    if (String(args[0]).endsWith("/chat"))
      fresh = (await r.clone().json()).message.content;
    return r;
  };
  fs.writeFileSync(target, "", { flag: "wx" });
}
const records = mode === "fresh" ? lines(".", target) : null;
if (records) assert.equal(records.length, cases.length);
const stats = {},
  diff = [];
for (const c of cases) {
  const { poe, input: i, group, key } = c;
  let result;
  if (mode === "capture") {
    fresh = null;
    result = poe
      ? await provider.diagnose(poe)
      : [await provider.check(i.question, i.answer, i.reason, i.context)];
    assert.ok(fresh);
    fs.appendFileSync(target, JSON.stringify({ key, raw: fresh }) + "\n");
  } else {
    const raw = records ? records.find((x) => x.key === key).raw : c.record;
    result = poe
      ? parseEvidence(raw, poe, model)
      : [evaluateAttempt(model, i, JSON.parse(raw))];
  }
  const s = (stats[group] ??= {
    n: 0,
    before: 0,
    after: 0,
    falseY: 0,
    missY: 0,
    regress: [],
  });
  for (const [id, expected] of Object.entries(c.gold)) {
    const mark = result.find((r) => r.id === id).mark,
      old = c.baseline[id];
    assert.ok(mark && old);
    s.n++;
    s.before += +expected.includes(old);
    s.after += +expected.includes(mark);
    if (mark === "근거 있음" && !expected.includes(mark)) s.falseY++;
    if (!expected.includes(mark) && expected.includes("근거 있음")) s.missY++;
    if (!expected.includes(mark) && expected.includes(old)) s.regress.push(key);
    if (!expected.includes(mark))
      diff.push([key, id, mark, expected.join("|")].join(" "));
  }
}
console.log(mode, JSON.stringify(stats), diff.join("\n"));
