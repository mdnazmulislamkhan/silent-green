import { simpleCommands } from "./shell.mjs";

const POSTING_RULES = [
  "Bash(gh pr comment:*)",
  "Bash(gh pr review:*)",
  "Bash(gh issue comment:*)",
  "mcp__github_inline_comment__create_inline_comment",
  "mcp__github_comment__update_claude_comment",
  "mcp__github__add_issue_comment",
  "mcp__github__create_and_submit_pull_request_review",
  "mcp__github__submit_pending_pull_request_review",
  "mcp__github__pull_request_review_write",
];

function postsWithGhApi(command) {
  return (
    /^gh\s+api\s/.test(command) &&
    /\/(comments|reviews|replies)\b/.test(command) &&
    /\s(-[fF]|--(raw-)?field|--input|(-X|--method)[ =]?(POST|PATCH|PUT))\b/.test(command)
  );
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const body = escaped.replace(/ \*$/, "( .*)?").replaceAll("*", ".*");
  return new RegExp(`^${body}$`, "s");
}

function bashRule(pattern) {
  const regex = globToRegExp(pattern.replace(/:\*$/, " *"));
  return (command) => regex.test(command) && !/\s--help\b/.test(command);
}

function onBash(test) {
  return (call) =>
    call.name === "Bash" && simpleCommands(String(call.input?.command ?? "")).some(test);
}

/**
 * Turn one rule into a test for a tool call. The syntax is the one Claude Code
 * uses in --allowedTools, plus the word "comment" for every known way to post
 * a comment or a review on GitHub.
 */
export function parseRule(rule) {
  if (rule === "comment") {
    const tests = [...POSTING_RULES.map(parseRule), onBash(postsWithGhApi)];
    return (call) => tests.some((test) => test(call));
  }
  const bash = rule.match(/^Bash\((.+)\)$/s);
  if (bash) return onBash(bashRule(bash[1]));
  if (!/^[\w*-]+$/.test(rule)) {
    throw new Error(
      `Cannot read the rule "${rule}". Use a tool name, Bash(command:*) or the word comment.`,
    );
  }
  const regex = globToRegExp(rule);
  const wholeServer = /^mcp__((?!__).)+$/.test(rule);
  return (call) => regex.test(call.name) || (wholeServer && call.name.startsWith(`${rule}__`));
}

/** Split a list of rules on new lines and on commas outside parentheses. */
export function splitRules(text) {
  return text
    .split(/\n|,(?![^(\n]*\))/)
    .map((rule) => rule.trim())
    .filter(Boolean);
}
