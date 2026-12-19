#!/usr/bin/env node
import { parseArgs } from "node:util";
import { jobCases } from "./jobs.mjs";
import { jobBaselineAnswer } from "./rules.mjs";
import { grade } from "./grade.mjs";
import general from "./cases.json" with { type: "json" };

const usage = `Usage:
  local-model-evals --demo [--json]
  local-model-evals --model ID --endpoint http://127.0.0.1:PORT/v1 [--suite jobs|general] [--json]

--demo runs the 12 job cases with rules only, offline.
--model sends synthetic prompts to a loopback Chat Completions server.
--suite defaults to jobs. General has 50 questions and no rules baseline.`;

function options() {
  const flag = { type: "boolean" };
  const value = { type: "string" };
  const { values: args } = parseArgs({
    options: { demo: flag, json: flag, help: { ...flag, short: "h" },
      model: value, endpoint: value, suite: { ...value, default: "jobs" } }
  });
  if (args.help) return args;
  if (args.demo) {
    if (args.endpoint !== undefined || args.model !== undefined || args.suite !== "jobs")
      throw Error("Invalid demo options");
    return args;
  }
  if (!args.model?.trim() || !["jobs", "general"].includes(args.suite))
    throw Error("Missing model or invalid suite");
  const url = new URL(args.endpoint);
  if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || !/^\/v1\/?$/.test(url.pathname))
    throw Error("Invalid endpoint");
  return { ...args, url: new URL("/v1/chat/completions", url) };
}

async function ask({ url, model }, item) {
  const response = await fetch(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(120000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 2048,
      messages: [{ role: "user", content: item.prompt + "\nReturn raw JSON only." }] })
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data?.model !== model) throw Error("Missing or mismatched response model ID");
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") return "truncated";
  if (typeof choice?.message?.content !== "string") throw Error("Missing message content");
  return grade(choice.message.content, item.expected, choice.finish_reason);
}

function summarize(rows, key) {
  return { exact: rows.filter(row => row[key] === "pass").length, total: rows.length };
}

async function run(args) {
  const jobs = args.suite === "jobs";
  const rows = [];
  for (const item of jobs ? jobCases : general) {
    const row = { id: item.id, category: item.category };
    if (jobs) {
      const answer = jobBaselineAnswer(item.input);
      row.action = answer.action;
      row.rules = grade(JSON.stringify(answer), item.expected);
    }
    if (!args.demo) {
      try {
        row.model = await ask(args, item);
      } catch (error) {
        const reason = /^(HTTP \d{3}|Missing or mismatched response model ID|Missing message content)$/.test(error.message)
          ? error.message : "Check the local server and its JSON response";
        throw Error(`${item.id}: ${reason}`);
      }
    }
    rows.push(row);
  }
  const result = { suite: args.suite, rows };
  if (jobs) result.rules = summarize(rows, "rules");
  if (!args.demo) result.model = { id: args.model, ...summarize(rows, "model") };
  if (args.json) return console.log(JSON.stringify(result));
  if (args.demo) console.log("Offline demo · no model called");
  if (jobs) console.log(`Rules: ${result.rules.exact}/${rows.length} exact`);
  if (args.demo) {
    for (const row of rows.slice(0, 2)) console.log(`${row.id}  ${row.action}`);
  } else {
    console.log(`Model: ${result.model.exact}/${rows.length} exact`);
    for (const row of rows) if (row.model !== "pass") console.log(row.id, row.model);
  }
}

let args;
try {
  args = options();
} catch {
  console.error(usage);
  process.exitCode = 2;
}
if (args?.help) console.log(usage);
else if (args) {
  try {
    await run(args);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
