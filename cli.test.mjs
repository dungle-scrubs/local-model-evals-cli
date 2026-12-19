import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./cli.mjs", import.meta.url));

function run(...args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function startMock() {
  const requests = [];
  let active = 0;
  let maxActive = 0;
  const server = createServer((req, res) => {
    active++;
    maxActive = Math.max(maxActive, active);
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, body: JSON.parse(body) });
      active--;
      res.end(
        JSON.stringify({
          model: "example",
          choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        }),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    requests,
    maxActive: () => maxActive,
    url: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function assertChatRequests(requests, count) {
  assert.equal(requests.length, count);
  for (const { method, url, body } of requests) {
    assert.equal(method, "POST");
    assert.equal(url, "/v1/chat/completions");
    assert.equal(body.model, "example");
    assert.ok(Array.isArray(body.messages) && body.messages.length > 0);
    assert.equal(body.messages[0].role, "user");
    assert.equal(typeof body.messages[0].content, "string");
  }
}

test("--demo --json reports the offline rules baseline", async () => {
  const { code, stdout } = await run("--demo", "--json");
  assert.equal(code, 0);
  const result = JSON.parse(stdout);
  assert.equal(result.suite, "jobs");
  assert.deepEqual(result.rules, { exact: 12, total: 12 });
});

test("missing arguments, remote endpoint and unknown flag exit 2", async () => {
  const invocations = [
    [],
    ["--model", "example", "--endpoint", "http://example.com/v1", "--json"],
    ["--demo", "--bogus"],
  ];
  for (const args of invocations) {
    const { code, stderr } = await run(...args);
    assert.equal(code, 2, JSON.stringify(args));
    assert.ok(stderr.length > 0, JSON.stringify(args));
  }
});

test("jobs suite: 12 sequential requests to the loopback mock", { timeout: 120_000 }, async () => {
  const mock = await startMock();
  try {
    const { code, stdout } = await run("--model", "example", "--endpoint", mock.url, "--json");
    assert.equal(code, 0);
    const result = JSON.parse(stdout);
    assert.deepEqual(result.model, { id: "example", exact: 0, total: 12 });
    assert.deepEqual(result.rules, { exact: 12, total: 12 });
    assertChatRequests(mock.requests, 12);
    assert.equal(mock.maxActive(), 1, "requests must be sequential");
  } finally {
    await mock.close();
  }
});

test("general suite: 50 requests, no rules baseline", { timeout: 120_000 }, async () => {
  const mock = await startMock();
  try {
    const { code, stdout } = await run(
      "--model", "example", "--endpoint", mock.url, "--suite", "general", "--json",
    );
    assert.equal(code, 0);
    const result = JSON.parse(stdout);
    assert.equal(result.suite, "general");
    assert.deepEqual(result.model, { id: "example", exact: 0, total: 50 });
    assert.equal(result.rules, undefined);
    assertChatRequests(mock.requests, 50);
    assert.equal(mock.maxActive(), 1, "requests must be sequential");
  } finally {
    await mock.close();
  }
});
