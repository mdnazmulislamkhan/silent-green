#!/usr/bin/env node
import { parseArgs } from "node:util";
import { inspectFile, parseCount } from "../src/main.mjs";
import { isFailure, toText } from "../src/report.mjs";
import { splitRules } from "../src/rules.mjs";

const USAGE = `Usage: silent-green [options] <file>...

Checks saved Claude Code runs: the execution_file of claude-code-action, or the
output of claude -p --output-format stream-json --verbose.

  --expect <rule>     a tool call that must succeed, such as "Bash(gh pr comment:*)",
                      or "comment" for any GitHub comment or review (repeatable;
                      one match is enough)
  --max-denials <n>   fail when more than n tool calls were denied
  --help              show this text

Exit codes: 0 delivered, 1 not delivered, 2 bad arguments or an unreadable file`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      expect: { type: "string", multiple: true, default: [] },
      "max-denials": { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(USAGE);
  } else {
    if (positionals.length === 0) throw new Error(`No file given.\n\n${USAGE}`);
    const maxDenials = values["max-denials"];
    const options = {
      expect: values.expect.flatMap(splitRules),
      maxDenials: maxDenials === undefined ? undefined : parseCount(maxDenials, "--max-denials"),
    };
    for (const path of positionals) {
      const outcome = inspectFile(path, options);
      if (!outcome) throw new Error(`${path} does not exist.`);
      const text = toText(outcome.run, outcome.findings);
      console.log(positionals.length > 1 ? `${path}\n${text}\n` : text);
      if (isFailure(outcome.findings)) process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
