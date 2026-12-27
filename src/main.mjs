import { existsSync, readFileSync } from "node:fs";
import { checkRun } from "./check.mjs";
import { parseRule } from "./rules.mjs";
import { parseMessages, readRun } from "./run.mjs";

/**
 * Read and check one saved run. Returns undefined when there is no file, which
 * means the Claude step did not start a session.
 */
export function inspectFile(path, { expect = [], maxDenials } = {}) {
  expect.forEach(parseRule);
  if (!path || !existsSync(path)) return undefined;

  let run;
  try {
    run = readRun(parseMessages(readFileSync(path, "utf8")));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error.message}`);
  }
  if (expect.length && !run.hasTranscript && run.result) {
    throw new Error(
      `${path} holds only the final result, so expect cannot be checked. ` +
        "Save the run with --output-format stream-json --verbose.",
    );
  }
  return { run, findings: checkRun(run, { expect, maxDenials }) };
}

export function parseCount(text, name) {
  if (!/^\d+$/.test(text)) throw new Error(`${name} must be a whole number, not "${text}".`);
  return Number(text);
}
