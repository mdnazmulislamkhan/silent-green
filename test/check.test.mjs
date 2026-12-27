import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRun } from "../src/check.mjs";
import { readRun } from "../src/run.mjs";
import { bash, call, done, init, say, tasks } from "./helpers.mjs";

const check = (messages, options) => checkRun(readRun(messages.flat()), options);
const codes = (messages, options) => check(messages, options).map(({ level, code }) => `${level} ${code}`);
const expectComment = { expect: ["comment"] };

test("a run that posted its comment passes", () => {
  assert.deepEqual(codes([init(), bash("gh pr comment 5 --body ok"), done()], expectComment), []);
});

test("a run that never tried to post fails", () => {
  const [finding] = check([init(), bash("gh pr diff 5"), done()], expectComment);
  assert.equal(finding.code, "nothing-delivered");
  assert.match(finding.message, /never tried/);
});

test("denied and failed attempts are counted", () => {
  const messages = [bash("gh pr comment 5", "denied"), bash("gh pr comment 5", "failed"), done()];
  const [finding] = check(messages, expectComment);
  assert.match(finding.message, /tried 2 times: 1 denied, 1 failed/);
});

test("a retry that works after a denial is a delivery", () => {
  const messages = [bash("gh pr comment 5 -b x", "denied"), bash("gh pr comment 5 -b x"), done()];
  assert.deepEqual(codes(messages, expectComment), ["warning denied-tools"]);
});

test("a denial that appears both in the stream and in the result is counted once", () => {
  const messages = bash("gh pr diff 5 | head", "denied");
  const denial = { tool_name: "Bash", tool_use_id: messages[2].tool_use_id, tool_input: { command: "gh pr diff 5 | head" } };
  const [finding] = check([messages, done({ permission_denials: [denial] })]);
  assert.equal(finding.message, "1 tool call denied: Bash: gh pr diff, in a compound command.");
});

test("max-denials turns denials into a failure", () => {
  const messages = [bash("ls", "denied"), bash("ls", "denied"), done()];
  assert.deepEqual(codes(messages, { maxDenials: 2 }), ["warning denied-tools"]);
  assert.deepEqual(codes(messages, { maxDenials: 1 }), ["error denied-tools"]);
});

test("command arguments never reach the message", () => {
  const [finding] = check([bash("curl -H 'Authorization: hunter2' https://x.test", "denied"), done()]);
  assert.equal(finding.message, "1 tool call denied: Bash: curl.");
});

test("agents that still ran at the end fail the run", () => {
  const messages = [call("Agent", {}), tasks({ task_type: "local_agent" }), done()];
  assert.deepEqual(codes(messages), ["error abandoned-agents"]);
});

test("agents that finished before the end do not matter", () => {
  const messages = [call("Agent", {}), tasks({ task_type: "local_agent" }), tasks(), done()];
  assert.deepEqual(codes(messages), []);
});

test("a shell left running is a warning and an ambient task is ignored", () => {
  const live = tasks({ task_type: "local_bash" }, { task_type: "local_agent", ambient: true });
  assert.deepEqual(codes([call("Read", {}), live, done()]), ["warning abandoned-tasks"]);
});

test("an error result and a missing result fail the run", () => {
  assert.deepEqual(codes([call("Read", {}), done({ subtype: "error_max_turns", is_error: true })]), ["error run-error"]);
  assert.deepEqual(codes([call("Read", {}), done({ is_error: true })]), ["error run-error"]);
  assert.deepEqual(codes([call("Read", {})]), ["error no-result"]);
});

test("an empty final message is reported, with the length of the lost text", () => {
  const messages = [say("a long review"), call("TodoWrite", {}), done({ result: "" })];
  const [finding] = check(messages);
  assert.equal(finding.code, "empty-result");
  assert.match(finding.message, /13 characters/);
  assert.deepEqual(codes([call("Read", {}), done({ result: undefined })]), ["warning empty-result"]);
});

test("an empty final message does not matter after a delivery", () => {
  assert.deepEqual(codes([bash("gh pr comment 5 -b x"), done({ result: "" })], expectComment), []);
});

test("no tools and failed MCP servers are warnings, a pending server is not", () => {
  const servers = [
    { name: "docs", status: "failed" },
    { name: "github", status: "pending" },
  ];
  const findings = check([init(servers), say("hi"), done()]);
  assert.deepEqual(findings.map(({ code }) => code), ["no-tools", "mcp-down"]);
  assert.match(findings[1].message, /: docs\.$/);
});
