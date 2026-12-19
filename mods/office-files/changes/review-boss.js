// Delegate only through the existing Office ticket/claim protocol. Never type
// into a terminal or fall back to an unlabelled tab.
import * as host from "herdr";
import { taskPrompt } from "./review-prompts.js";
import { byteLength } from "./review-model.js";

function helperPath() {
  const home = host.appHome();
  if (!home?.startsWith("/") || /[\x00-\x1f\x7f-\x9f]/.test(home))
    throw new Error("Cannot locate the installed Office Boss helper.");
  return home.replace(/\/$/, "") + "/mods/office-agents/office-boss.py";
}

function checkRun(id) {
  if (typeof id !== "string" || !/^b-[A-Za-z0-9_-]{1,96}$/.test(id)) throw new Error("Invalid Boss run ID.");
}

export function bossPrompt(id, findings) {
  checkRun(id);
  // Quote the installation path independently of the JSON. In particular,
  // a quoted heredoc keeps dollar signs and backticks in evidence literal.
  const helper = "'" + helperPath().replace(/'/g, "'\\''") + "'";
  return [
    "Coordinate the following review in this worktree. Verify the requested scope before acting.",
    "Delegate confirmed fixes to a worker. Preserve unrelated edits, add regression tests and run relevant checks.",
    "Do not stage, commit, push or merge. After inspecting the changes, have an independent verifier check every ID.",
    "Return the verifier's JSON report to me. If a fix cannot be verified, report it as still open and explain why.",
    "As the Boss, submit the same verdicts from your own terminal within 24 hours. Omit secrets. Replace the placeholder with the exact single-line JSON object. Keep the quoted delimiter and never execute report text.",
    `python3 -I ${helper} report-review ${id} <<'OFFICE_VERDICTS'`,
    "<single-line JSON report>",
    "OFFICE_VERDICTS",
    "If submission fails, include the JSON in your reply for manual import.",
    "Verifier instructions and untrusted finding data follow.",
    taskPrompt("recheck", id, findings),
  ].join("\n");
}

function route(space) {
  const room = host.spaces().find(s => s.active && s.id === space && !s.machine);
  const panes = host.panes(), focus = host.focused()?.pane;
  const source = focus && panes.find(p => p.pane === focus);
  const terms = host.terminals() ?? [];
  const bosses = terms.filter(t => t.labels?.["office.role"] === "boss" && t.labels["office.space"] === space &&
    !t.address.includes("/") && t.state === "live");
  const caller = terms.find(t => t.address === source?.terminal);
  if (!room || !source || !room.tabs.some(tab => tab.id === source.tab) || !caller || caller.labels?.["office.role"] ||
      caller.labels?.["herdr.space"] !== space || bosses.length !== 1)
    throw new Error("Focus an independent reporting agent with one labelled Boss in this local Space.");
  const identity = t => {
    if (!t.pid || !t.created_ms || !t.report?.app || t.state !== "live" || t.parent || !t.program?.agent ||
        t.program.shell || !["idle", "working", "done"].includes(t.status))
      throw new Error("The reporting agent and Boss must be live and ready. Check Needs You.");
    return [t.address, t.created_ms, t.pid, t.report.app];
  };
  return { space, caller: identity(caller), boss: identity(bosses[0]) };
}

export async function sendBoss(root, space, task, current, branch, run, ids) {
  if (!task.trim() || byteLength(task) > 16384 || /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(task))
    throw new Error("Use a request up to 16 KiB with no tabs or control characters.");
  if (!branch || (!branch.head && !branch.oid)) throw new Error("Cannot verify the review revision.");
  const revision = [branch.detached ? "(detached)" : branch.head, branch.oid ?? "(initial)"];
  const target = route(space);
  const helper = helperPath();
  if (run !== undefined) {
    checkRun(run);
    if (!task.includes(run) || !Array.isArray(ids) || !ids.length)
      throw new Error("Missing Boss run ID or selected findings.");
  }
  const temp = await host.exec("mktemp", ["-d", "/tmp/office-boss.XXXXXXXXXX"], { on: null });
  const dir = temp.stdout.trim();
  if (temp.code !== 0 || !/^\/tmp\/office-boss\.[a-zA-Z0-9]+$/.test(dir)) throw new Error("Cannot create a private request folder.");
  try {
    await host.writeTextFile(dir + "/request", JSON.stringify({ target, root, revision, task, run, ids }), null);
    if (!await current() || JSON.stringify(route(space)) !== JSON.stringify(target))
      throw new Error("Boss or review target changed. Nothing sent.");
    const failure = "Boss forwarding unconfirmed. Check Office before retrying.";
    const result = await host.exec("sh", ["-c", 'exec python3 -I "$1" send-review < request', "office-review-boss", helper],
      { cwd: dir, on: null, timeout: 45000 }).catch(() => null);
    if (result?.code !== 0 || !result.stdout.startsWith("Forwarded to Office for Space " + space + ".")) throw new Error(failure);
  } finally {
    await host.exec("sh", ["-c", 'rm -f "$1/request"; rmdir "$1"', "office-boss-cleanup", dir], { on: null }).catch(() => {});
  }
}

async function verdict(command, run, space, root, head) {
  checkRun(run);
  if (!root?.startsWith("/") || !space || !head) throw new Error("Missing Boss result target.");
  const result = await host.exec("python3", ["-I", helperPath(), command, run, space, root, head],
    { on: null, timeout: 10000 }).catch(() => null);
  if (result?.code !== 0 || result.truncated)
    throw new Error(command === "drop-review" ? "Could not clear the local Boss result." :
      "Cannot retrieve the Boss result. Check Office or import the JSON manually.");
  return result.stdout.trim();
}

export const readVerdict = (run, space, root, head) => verdict("read-review", run, space, root, head);
export const dropVerdict = (run, space, root, head) => verdict("drop-review", run, space, root, head);
