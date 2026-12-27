let nextId = 0;

export const init = (servers = []) => ({ type: "system", subtype: "init", mcp_servers: servers });

export const say = (text) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });

/** One tool call with its answer. The outcome is ok, failed or denied. */
export function call(name, input, outcome = "ok") {
  const id = `tool-${nextId++}`;
  const messages = [
    { type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } },
    {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: id, is_error: outcome !== "ok" }] },
    },
  ];
  if (outcome === "denied") {
    messages.push({ type: "system", subtype: "permission_denied", tool_name: name, tool_use_id: id });
  }
  return messages;
}

export const bash = (command, outcome) => call("Bash", { command }, outcome);

export const tasks = (...list) => ({ type: "system", subtype: "background_tasks_changed", tasks: list });

export const done = (fields = {}) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  num_turns: 3,
  duration_ms: 61000,
  total_cost_usd: 0.5,
  result: "Done.",
  permission_denials: [],
  ...fields,
});
