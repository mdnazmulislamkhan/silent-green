import { parseRule } from "./rules.mjs";
import { commandName, simpleCommands } from "./shell.mjs";

const AGENT_TASKS = ["local_agent", "local_workflow"];

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function describeDenial({ name, input }) {
  if (name !== "Bash" || !input?.command) return name;
  const commands = simpleCommands(String(input.command));
  if (commands.length === 0) return name;
  const suffix = commands.length > 1 ? ", in a compound command" : "";
  return `${name}: ${commandName(commands[0])}${suffix}`;
}

function tally(items) {
  const counts = new Map();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([item, count]) => (count > 1 ? `${item} (x${count})` : item));
}

function checkDelivery(run, expect) {
  const tests = expect.map(parseRule);
  const attempts = run.calls.filter((call) => tests.some((test) => test(call)));
  if (attempts.some((call) => call.outcome === "ok")) return [];

  const wanted = expect.join(" or ");
  const count = (outcome) => attempts.filter((call) => call.outcome === outcome).length;
  const outcomes = ["denied", "failed", "unanswered"]
    .filter((outcome) => count(outcome) > 0)
    .map((outcome) => `${count(outcome)} ${outcome}`);
  return [
    {
      level: "error",
      code: "nothing-delivered",
      message: attempts.length
        ? `No successful call to ${wanted}. Claude tried ${plural(attempts.length, "time")}: ${outcomes.join(", ")}.`
        : `No successful call to ${wanted}. Claude never tried.`,
      hint: count("denied")
        ? "Allow the tool in --allowedTools. A Bash rule may still refuse pipes, $(...) and redirects."
        : count("failed")
          ? "Check that the job token may write, for example pull-requests: write."
          : "Tell Claude in the prompt to do this in every run, even when it finds nothing.",
    },
  ];
}

function checkResult(result) {
  if (!result) {
    return [{ level: "error", code: "no-result", message: "The run stopped before a result message." }];
  }
  if (result.subtype === "success" && !result.is_error) return [];
  return [
    {
      level: "error",
      code: "run-error",
      message: `Claude Code reported ${result.subtype === "success" ? "an error" : result.subtype}.`,
    },
  ];
}

function checkBackground(liveTasks) {
  const agents = liveTasks.filter((task) => AGENT_TASKS.includes(task.task_type));
  const others = liveTasks.length - agents.length;
  const findings = [];
  if (agents.length) {
    findings.push({
      level: "error",
      code: "abandoned-agents",
      message: `The run ended while ${plural(agents.length, "background agent")} still worked. Their findings were lost.`,
      hint: 'Pass settings: \'{"env": {"CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1"}}\' to the action.',
    });
  }
  if (others) {
    findings.push({
      level: "warning",
      code: "abandoned-tasks",
      message: `The run ended while ${plural(others, "other background task")} still ran.`,
    });
  }
  return findings;
}

function checkDenials(denials, maxDenials) {
  if (denials.length === 0) return [];
  return [
    {
      level: denials.length > maxDenials ? "error" : "warning",
      code: "denied-tools",
      message: `${plural(denials.length, "tool call")} denied: ${tally(denials.map(describeDenial)).join("; ")}.`,
    },
  ];
}

function checkFinalMessage(run) {
  if (!run.result || run.result.is_error || run.result.result?.trim()) return [];
  if (run.result.structured_output) return [];
  const longest = Math.max(0, ...run.texts.map((text) => text.length));
  return [
    {
      level: "warning",
      code: "empty-result",
      message: `The final message is empty.${longest ? ` The longest earlier message has ${longest} characters.` : ""}`,
    },
  ];
}

/** Check one run and list what went wrong, worst first. */
export function checkRun(run, { expect = [], maxDenials = Infinity } = {}) {
  const undelivered = expect.length ? checkDelivery(run, expect) : [];
  const delivered = expect.length > 0 && undelivered.length === 0;
  const findings = [
    ...checkResult(run.result),
    ...undelivered,
    ...checkBackground(run.liveTasks),
    ...checkDenials(run.denials, maxDenials),
    ...(delivered ? [] : checkFinalMessage(run)),
  ];
  if (run.hasTranscript && run.calls.length === 0) {
    findings.push({ level: "warning", code: "no-tools", message: "Claude did not use any tool." });
  }
  if (run.failedServers.length) {
    findings.push({
      level: "warning",
      code: "mcp-down",
      message: `MCP servers that did not connect: ${run.failedServers.join(", ")}.`,
    });
  }
  return findings.sort((a, b) => a.level.localeCompare(b.level));
}
