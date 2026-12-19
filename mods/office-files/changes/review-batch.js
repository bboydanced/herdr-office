// Non-interactive reviewers only. Never copy the user's interactive CLI flags.
// The caller supplies the full visible task and validates the run ID on return.
import { exec, writeTextFile } from "herdr";
import { byteLength } from "./review-model.js";

const options = {
  codex: ["exec", "--ephemeral", "--ignore-user-config", "--sandbox", "read-only",
    "-c", 'approval_policy="never"', "-c", 'web_search="disabled"', "--disable", "apps",
    "--disable", "plugins", "--disable", "hooks", "-"],
  claude: ["--tools", "Read,Glob,Grep", "--permission-mode", "dontAsk", "--strict-mcp-config",
    "--setting-sources", "", "--no-session-persistence", "-p"],
  pi: ["--no-approve", "--no-session", "--no-extensions", "--no-mcp", "--no-skills",
    "--no-context-files", "--no-prompt-templates", "--tools", "read,grep,find,ls", "-p"],
};

export function supportsBatch(agent) {
  const file = agent?.run?.[0], key = agent?.key;
  return typeof key === "string" && Array.isArray(options[key]) && typeof file === "string" &&
    (file === key || (file.startsWith("/") && file.endsWith("/" + key)));
}

const bounded = text => typeof text === "string" && text.length <= 65536 &&
  !!text.trim() && !text.includes("\0") && byteLength(text) <= 65536;
const run = 'input=$1; shift; exec "$@" < "$input"';
const clean = 'rm -f "$1/prompt.txt"; rmdir "$1"';

export async function collect(agent, task, root, current) {
  if (!supportsBatch(agent)) throw new Error("Choose a supported reviewer.");
  if (!bounded(task)) throw new Error("Review prompt must be nonempty text up to 64 KiB.");
  if (!root?.startsWith("/") || !current) throw new Error("No local review target.");
  const argv = [agent.run[0], ...options[agent.key]];
  const temp = await exec("mktemp", ["-d", "/tmp/office-review.XXXXXXXXXX"], { on: null });
  const dir = temp.stdout?.trim();
  if (temp.code !== 0 || !/^\/tmp\/office-review\.[a-zA-Z0-9]+$/.test(dir))
    throw new Error("Cannot create a private prompt folder.");

  const file = dir + "/prompt.txt";
  try {
    await writeTextFile(file, task, null);
    if (!await current()) throw new Error("Review target changed. No prompt was sent.");
    const reply = await exec("sh", ["-c", run, "office-review-batch", file, ...argv],
      { cwd: root, on: null, timeout: 180000 });
    if (reply.code !== 0) throw new Error("Review failed. Check CLI installation, sign-in and quota.");
    if (!bounded(reply.stdout) || reply.truncated) throw new Error("Expected a complete review report up to 64 KiB.");
    return reply.stdout.trim();
  } finally {
    await exec("sh", ["-c", clean, "office-review-cleanup", dir], { on: null }).catch(() => {});
  }
}
