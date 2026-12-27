/** Parse a run saved as a JSON array, as JSON lines, or as one result object. */
export function parseMessages(text) {
  const whole = tryParse(text);
  const found = whole === undefined ? text.split("\n").map(tryParse) : [whole].flat();
  const messages = found.filter((item) => typeof item?.type === "string");
  if (messages.length === 0) throw new Error("no Claude Code messages in it");
  return messages;
}

function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const blocks = (message) =>
  Array.isArray(message.message?.content) ? message.message.content : [];

/** Collect the facts the checks need from the messages of one run. */
export function readRun(messages) {
  const calls = new Map();
  const texts = [];
  const refused = new Map();
  let result;
  let init;
  let liveTasks = [];

  for (const message of messages) {
    if (message.type === "assistant") {
      for (const block of blocks(message)) {
        if (block.type === "tool_use") {
          calls.set(block.id, { name: block.name, input: block.input, outcome: "unanswered" });
        } else if (block.type === "text" && !message.parent_tool_use_id) {
          texts.push(block.text);
        }
      }
    } else if (message.type === "user") {
      for (const block of blocks(message)) {
        const call = block.type === "tool_result" && calls.get(block.tool_use_id);
        if (call) call.outcome = block.is_error ? "failed" : "ok";
      }
    } else if (message.type === "result") {
      result = message;
      for (const denial of message.permission_denials ?? []) {
        refused.set(denial.tool_use_id, { name: denial.tool_name, input: denial.tool_input });
      }
    } else if (message.subtype === "init") {
      init = message;
    } else if (message.subtype === "permission_denied") {
      const known = calls.get(message.tool_use_id);
      refused.set(message.tool_use_id, { name: message.tool_name, input: known?.input });
    } else if (message.subtype === "background_tasks_changed") {
      liveTasks = (message.tasks ?? []).filter((task) => !task.ambient);
    }
  }

  for (const id of refused.keys()) {
    if (calls.has(id)) calls.get(id).outcome = "denied";
  }

  return {
    result,
    calls: [...calls.values()],
    denials: [...refused.values()],
    liveTasks,
    texts,
    failedServers: (init?.mcp_servers ?? [])
      .filter((server) => ["failed", "needs-auth"].includes(server.status))
      .map((server) => server.name),
    hasTranscript: messages.some((message) => message.type === "assistant"),
  };
}
