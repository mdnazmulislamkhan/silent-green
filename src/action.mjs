import { appendFileSync } from "node:fs";
import { inspectFile, parseCount } from "./main.mjs";
import { escapeData, isFailure, stats, toAnnotations, toMarkdown } from "./report.mjs";
import { splitRules } from "./rules.mjs";

const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

try {
  const maxDenials = input("max-denials");
  const outcome = inspectFile(input("execution-file"), {
    expect: splitRules(input("expect")),
    maxDenials: maxDenials ? parseCount(maxDenials, "max-denials") : undefined,
  });

  if (outcome) {
    const { run, findings } = outcome;
    console.log(stats(run));
    toAnnotations(findings).forEach((line) => console.log(line));
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, toMarkdown(run, findings));
    }
    if (isFailure(findings)) process.exitCode = 1;
  } else {
    const required = input("require-run") === "true";
    console.log(
      `::${required ? "error" : "warning"} title=silent-green not-run::` +
        "There is no execution file, so Claude never started. The trigger may not have matched, " +
        "or this workflow file differs from the one on the default branch.",
    );
    if (required) process.exitCode = 1;
  }
} catch (error) {
  console.log(`::error title=silent-green::${escapeData(error.message)}`);
  process.exitCode = 2;
}
