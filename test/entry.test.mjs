import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { bash, done } from "./helpers.mjs";

const root = join(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "silent-green-"));
after(() => rmSync(dir, { recursive: true }));

function save(name, content) {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

const posted = [...bash("gh pr comment 5 -b x"), done()];
const idle = [...bash("gh pr diff 5"), done()];
const good = save("good.json", JSON.stringify(posted));
const bad = save("bad.jsonl", idle.map((message) => JSON.stringify(message)).join("\n"));

const cli = (...args) =>
  spawnSync(process.execPath, [join(root, "bin/silent-green.mjs"), ...args], { encoding: "utf8" });

const action = (inputs) => {
  const summary = save("summary.md", "");
  const env = { GITHUB_STEP_SUMMARY: summary };
  for (const [name, value] of Object.entries(inputs)) env[`INPUT_${name.toUpperCase()}`] = value;
  const run = spawnSync(process.execPath, [join(root, "src/action.mjs")], { encoding: "utf8", env });
  return { ...run, summary: readFileSync(summary, "utf8") };
};

test("the command reads both formats and sets the exit code", () => {
  assert.equal(cli("--expect", "comment", good).status, 0);
  const failed = cli("--expect", "comment", good, bad);
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /error nothing-delivered/);
});

test("bad input exits with 2 and a clear message", () => {
  const cases = [
    [[], /No file given/],
    [[join(dir, "missing.json")], /does not exist/],
    [[save("empty.json", "")], /no Claude Code messages/],
    [[save("other.json", '{"a": 1}')], /no Claude Code messages/],
    [["--max-denials", "few", good], /whole number/],
    [["--expect", "Write(x)", good], /Cannot read the rule/],
    [["--nope", good], /Unknown option/],
    [["--expect", "comment", save("result.json", JSON.stringify(done()))], /only the final result/],
  ];
  for (const [args, message] of cases) {
    const run = cli(...args);
    assert.equal(run.status, 2, args.join(" "));
    assert.match(run.stderr, message);
  }
});

test("a single result object can be checked without expect", () => {
  assert.equal(cli(save("single.json", JSON.stringify(done()))).status, 0);
});

test("the action annotates, writes the summary and fails the job", () => {
  const run = action({ "execution-file": bad, expect: "comment\nBash(gh pr create:*)" });
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^::error title=silent-green nothing-delivered::/m);
  assert.match(run.summary, /### The run did not deliver/);
  assert.equal(action({ "execution-file": good, expect: "comment" }).status, 0);
});

test("a step that never started warns, and fails only when asked", () => {
  const warned = action({ "execution-file": "", expect: "comment" });
  assert.equal(warned.status, 0);
  assert.match(warned.stdout, /^::warning title=silent-green not-run::/m);
  assert.equal(action({ "execution-file": "", "require-run": "true" }).status, 1);
});

test("a rule the action cannot read is one escaped annotation", () => {
  const run = action({ "execution-file": good, expect: "100%(" });
  assert.equal(run.status, 2);
  assert.match(run.stdout, /^::error title=silent-green::Cannot read the rule "100%25\("[^\n]*\n$/);
});
