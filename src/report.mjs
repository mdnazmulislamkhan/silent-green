import { plural } from "./check.mjs";

export function stats({ result, calls }) {
  const parts = [];
  if (result?.num_turns !== undefined) parts.push(plural(result.num_turns, "turn"));
  parts.push(plural(calls.length, "tool call"));
  if (result?.duration_ms !== undefined) parts.push(`${Math.round(result.duration_ms / 1000)}s`);
  if (result?.total_cost_usd !== undefined) parts.push(`$${result.total_cost_usd.toFixed(2)}`);
  return parts.join(", ");
}

export const isFailure = (findings) => findings.some(({ level }) => level === "error");

function headline(findings) {
  if (isFailure(findings)) return "The run did not deliver";
  return findings.length ? "The run passed with warnings" : "The run passed";
}

export function toText(run, findings) {
  const lines = [`${headline(findings)} (${stats(run)})`];
  for (const { level, code, message, hint } of findings) {
    lines.push(`  ${level} ${code}: ${message}`);
    if (hint) lines.push(`    fix: ${hint}`);
  }
  return lines.join("\n");
}

export function toMarkdown(run, findings) {
  const lines = [`### ${headline(findings)}`, "", stats(run), ""];
  for (const { level, code, message, hint } of findings) {
    lines.push(`- **${level}** \`${code}\`: ${message}${hint ? ` Fix: ${hint}` : ""}`);
  }
  return `${lines.join("\n")}\n`;
}

export const escapeData = (text) =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

export function toAnnotations(findings) {
  return findings.map(
    ({ level, code, message, hint }) =>
      `::${level} title=silent-green ${code}::${escapeData(hint ? `${message} Fix: ${hint}` : message)}`,
  );
}
