const HEREDOC = /(?<!<)<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n[\s\S]*?\n?[ \t]*\2(?=\s|\)|$)/g;
const PREFIX = /^(?:(?:if|then|else|elif|do|while|until|time|!|\{)\s+|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+)+/;

/**
 * Split a Bash script into its simple commands. Text inside quotes, comments
 * and heredocs is never mistaken for a command.
 */
export function simpleCommands(script) {
  const text = script.replace(HEREDOC, "<<$2$3\n");
  const commands = [];
  let current = "";
  let quote = "";

  const flush = () => {
    const command = current.trim().replace(PREFIX, "");
    if (command) commands.push(command);
    current = "";
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\" && quote !== "'") {
      current += text[i + 1] === "\n" ? " " : char + (text[i + 1] ?? "");
      i++;
    } else if (quote) {
      current += char;
      if (char === quote) quote = "";
    } else if (char === "'" || char === '"') {
      current += char;
      quote = char;
    } else if (char === "#" && /(^|\s)$/.test(current)) {
      while (i + 1 < text.length && text[i + 1] !== "\n") i++;
    } else if (";&|()\n".includes(char)) {
      flush();
    } else {
      current += char;
    }
  }
  flush();
  return commands;
}

const SUBCOMMAND_WORDS = { gh: 2, git: 1, npm: 1, pnpm: 1, yarn: 1, bun: 1, docker: 1, cargo: 1, go: 1 };

/** Name a command without its arguments, which may hold secrets. */
export function commandName(command) {
  const words = command.split(/\s+/);
  const program = words[0].split("/").pop();
  const isWord = (word) => /^[a-z][a-z-]*$/.test(word);
  if (!/^[\w.-]+$/.test(program)) return "(unnamed)";
  const name = [program];
  for (const word of words.slice(1, 1 + (SUBCOMMAND_WORDS[program] ?? 0))) {
    if (!isWord(word)) break;
    name.push(word);
  }
  return name.join(" ");
}
