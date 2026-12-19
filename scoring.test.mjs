import test from "node:test";
import assert from "node:assert/strict";
import { jobCases } from "./jobs.mjs";
import { jobBaselineAnswer } from "./rules.mjs";
import { grade } from "./grade.mjs";
import general from "./cases.json" with { type: "json" };

test("each case has a unique ID, a prompt and a JSON answer", () => {
  const cases = [...jobCases, ...general];
  assert.equal(new Set(cases.map(c => c.id)).size, 62);
  for (const item of cases) {
    assert.ok(item.prompt.trim());
    assert.equal(grade(JSON.stringify(item.expected), item.expected), "pass");
  }
  for (const [items, count, size] of [[jobCases, 6, 2], [general, 10, 5]]) {
    const groups = Object.values(Object.groupBy(items, item => item.category));
    assert.equal(groups.length, count);
    assert.ok(groups.every(group => group.length === size));
  }
});

test("rules produce all expected actions and facts from inputs alone", () => {
  for (const item of jobCases)
    assert.deepEqual(jobBaselineAnswer(structuredClone(item.input)), item.expected, item.id);
});

test("an ambiguous failure becomes diagnosable when one signal repeats", () => {
  const input = structuredClone(jobCases.find(c => c.id === "job-failure-ambiguous").input);
  assert.equal(jobBaselineAnswer(input).action, "abstain");
  input.logs.push(input.logs[0]);
  assert.equal(jobBaselineAnswer(input).action, "abstain");
  input.logs = input.logs.slice(0, 3);
  assert.equal(jobBaselineAnswer(input).action, "diagnose");
});

test("grades ignore key order and distinguish wrong, malformed and cut-off replies", () => {
  const expected = {action: "skip", facts: {}};
  assert.equal(grade('{"facts": {}, "action":"skip"}', expected), "pass");
  assert.equal(grade('{"facts":{"extra":true},"action":"skip"}', expected), "wrong");
  assert.equal(grade("skip", expected), "format");
  assert.equal(grade("{", expected, "length"), "truncated");
});
