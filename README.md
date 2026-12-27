# silent-green

A Claude Code job in CI can end with a green check without posting its review: the comment was denied, or the session stopped while its background agents were still working.
silent-green reads the log that the run leaves behind and fails the job when the work was not delivered.

People have reported this in [#944](https://github.com/anthropics/claude-code-action/issues/944), [#1087](https://github.com/anthropics/claude-code-action/issues/1087), [#1523](https://github.com/anthropics/claude-code-action/issues/1523) and [#1646](https://github.com/anthropics/claude-code-action/issues/1646) of claude-code-action. One of them counted four green runs on the same pull request that cost up to $15.20 each and posted nothing.

## Use it in a workflow

Add one step after the Claude step:

```yaml
      - uses: anthropics/claude-code-action@v1
        id: claude
        with:
          # your settings

      - uses: mdnazmulislamkhan/silent-green@v1
        if: ${{ !cancelled() }}
        with:
          execution-file: ${{ steps.claude.outputs.execution_file }}
          expect: comment
```

`expect` names the tool calls that count as delivery, one per line, and at least one of them has to succeed. The word `comment` covers the usual ways to post on GitHub: `gh pr comment`, `gh pr review`, `gh issue comment`, writes with `gh api`, and the comment tools of the action and of the GitHub MCP server. For other jobs, use the syntax of `--allowedTools`:

```yaml
          expect: |
            Bash(gh pr create:*)
            mcp__slack
```

| Input | Meaning |
|---|---|
| `execution-file` | The `execution_file` output of the Claude step (required) |
| `expect` | Tool calls of which one must succeed. Without it, only the other checks run |
| `max-denials` | Fail when more tool calls than this were denied |
| `require-run` | `true` fails the job when Claude never started. The default is a warning |

Results appear as annotations and in the job summary.

## Use it on a saved log

You need Node.js 20 or newer. There are no dependencies.

```
claude -p "Review PR 5 and post a comment" --output-format stream-json --verbose > run.jsonl
npx github:mdnazmulislamkhan/silent-green --expect comment run.jsonl
```

This is the output for a real recorded session, cut at its first result message because that is where the action stops reading:

```
$ silent-green background-work.json
The run did not deliver (2 turns, 1 tool call, $0.00)
  error abandoned-agents: The run ended while 1 background agent still worked. Their findings were lost.
    fix: Pass settings: '{"env": {"CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1"}}' to the action.
```

The exit code is 0 when the run delivered, 1 when it did not, and 2 when the arguments or the file cannot be read.

## What it checks

| Code | Level | Meaning |
|---|---|---|
| `nothing-delivered` | error | No expected tool call succeeded. The message says how many were denied or failed |
| `abandoned-agents` | error | Background agents were still working when the run ended |
| `run-error`, `no-result` | error | Claude Code reported an error, or stopped without a result |
| `denied-tools` | warning | Which tools were denied, and how often. An error above `max-denials` |
| `empty-result` | warning | The final message is empty and nothing was delivered |
| `abandoned-tasks` | warning | A shell or another task was still running |
| `no-tools`, `mcp-down`, `not-run` | warning | Claude used no tool, an MCP server did not connect, or Claude never started |

The action hides Claude's full output because it can hold secrets. silent-green follows that: it prints tool names and short command names such as `gh pr diff`, and never prints arguments or message text.

## Tested on

89 public logs from one project that commits its execution files. In 15 review runs silent-green found a posted comment, and each of those pull requests on GitHub does have comments from Claude. For 74 other runs I asked whether the run opened a pull request, and the answer matched Claude's own final report every time.

## Limits

- It trusts the tool result. `gh pr comment ... || true` counts as delivered even when the comment failed.
- A run that rightly has nothing to say also fails with `expect`. Tell Claude to always post a short summary.
- With `track_progress`, an update of the progress comment counts as a comment, even if the review in it is unfinished.
- `abandoned-agents` needs the `background_tasks_changed` events that recent Claude Code versions write.
- A file from `--output-format json` holds only the final result, so `expect` cannot be checked there.

## Similar tools

- [claude-denied-tools](https://github.com/koki-develop/claude-denied-tools) reports the denied tools of a claude-code-action run. Use it if that list is all you need. It does not check whether anything was posted or whether agents were left behind.
- [permwhy](https://github.com/GillMacedo/permwhy) explains permission prompts and checks the rules in your `settings.json`. It helps you fix a denial that silent-green found.
- Several projects have a few lines of `jq` in their workflow for one of these cases. A [comment in #1646](https://github.com/anthropics/claude-code-action/issues/1646#issuecomment-5471170760) shows a good one for abandoned agents.

## License

MIT
