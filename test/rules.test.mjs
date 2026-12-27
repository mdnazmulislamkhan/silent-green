import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRule, splitRules } from "../src/rules.mjs";
import { commandName, simpleCommands } from "../src/shell.mjs";

const matches = (rule, command) => parseRule(rule)({ name: "Bash", input: { command } });

test("Bash rules match like --allowedTools", () => {
  assert.ok(matches("Bash(gh pr comment:*)", "gh pr comment 5"));
  assert.ok(matches("Bash(gh pr comment *)", "gh pr comment"));
  assert.ok(matches("Bash(npm test)", "npm test"));
  assert.ok(!matches("Bash(npm test)", "npm test --watch"));
  assert.ok(!matches("Bash(gh pr comment:*)", "gh pr comments"));
});

test("a command is found inside a script", () => {
  const rule = "Bash(gh pr comment:*)";
  assert.ok(matches(rule, "cd /repo && gh pr comment 5 -F body.md"));
  assert.ok(matches(rule, "GH_TOKEN=$T gh pr comment 5 -b 'x'"));
  assert.ok(matches(rule, "if true; then gh pr comment 5 -b x; fi"));
  assert.ok(matches(rule, "# don't forget\ngh pr comment 5 \\\n  -b x"));
  assert.ok(matches(rule, "cat > b.md <<'EOF'\nit's a \"test\nEOF\ngh pr comment 5 -F b.md"));
});

test("text that only mentions a command does not count", () => {
  const rule = "Bash(gh pr comment:*)";
  assert.ok(!matches(rule, "echo 'run\ngh pr comment 5'"));
  assert.ok(!matches(rule, "cat > b.md <<EOF\ngh pr comment 5\nEOF"));
  assert.ok(!matches(rule, "# gh pr comment 5"));
  assert.ok(!matches(rule, "gh pr comment --help"));
});

test("comment covers gh api writes but not reads", () => {
  assert.ok(matches("comment", "gh api repos/o/r/issues/5/comments -f body=x"));
  assert.ok(matches("comment", "gh api --method PATCH repos/o/r/issues/comments/9 -f body=x"));
  assert.ok(matches("comment", "gh pr review 5 --comment -b x"));
  assert.ok(!matches("comment", "gh api repos/o/r/pulls/5/comments"));
  assert.ok(!matches("comment", "gh api repos/o/r/issues/5/comments --jq '.[0]'"));
});

test("tool names, wildcards and whole MCP servers", () => {
  const is = (rule, name) => parseRule(rule)({ name, input: {} });
  assert.ok(is("Write", "Write"));
  assert.ok(!is("Write", "TodoWrite"));
  assert.ok(is("mcp__slack", "mcp__slack__post"));
  assert.ok(is("mcp__slack__*", "mcp__slack__post"));
  assert.ok(!is("mcp__slack", "mcp__slack_admin__post"));
  assert.ok(is("comment", "mcp__github_inline_comment__create_inline_comment"));
});

test("an unreadable rule is an error", () => {
  assert.throws(() => parseRule("Write(src/**)"), /Cannot read the rule/);
  assert.throws(() => parseRule("Bash(gh pr comment"), /Cannot read the rule/);
});

test("rules are split on lines and on commas outside parentheses", () => {
  assert.deepEqual(splitRules("comment, Write\n Bash(a, b:*) ,Edit\n"), ["comment", "Write", "Bash(a, b:*)", "Edit"]);
  assert.deepEqual(splitRules(""), []);
});

test("commands are split and named without arguments", () => {
  assert.deepEqual(simpleCommands("a 'x;y' | b && (c)"), ["a 'x;y'", "b", "c"]);
  assert.equal(commandName("gh pr diff 5"), "gh pr diff");
  assert.equal(commandName("/usr/bin/git push origin"), "git push");
  assert.equal(commandName("mysql hunter2"), "mysql");
  assert.equal(commandName("$TOOL --key x"), "(unnamed)");
});
