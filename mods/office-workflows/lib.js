// Office workflows: the pure parts (no Herdr), so test/workflows.test.mjs can
// check them. The boss's ready-made processes: when an issue arrives the boss
// picks one workflow here and runs its steps as written, instead of inventing
// a process each time. A step names a role (the boss's roles, as in boss.md),
// the steps before it, its gate and the check that proves it. The panel
// (main.js) and the boss both read this one list, so a template is edited in
// one place only.
//
// Nobody calls these functions but the panel: the boss is an agent in a
// terminal and keeps its run where every agent talks, in hc. It labels its
// own terminal (hc label) with office.workflow=<id> and its whiteboard
// office.plan (the steps' pieces, marked :ok, :merged, :skipped or :stuck),
// and labels the hire it sends a piece back to with office.sendbacks and
// office.saw. Each boss carries its own labels, so several bosses never
// overwrite each other; the panel reads them all (readRuns).
import { labelOf, pieceKey, planNotes, staffOf } from "./plan.js";

export const ROLES = ["developer", "designer", "tester", "analyst", "writer", "support", "intern"];
// How strong (and costly) a hire a step deserves, magpie-style: fast for
// quick, cheap work (grill, scope, context), mid for the building, strong
// for the checking (tests, review). The boss matches the tier to the agents
// it has; with only one agent, the tier changes nothing.
export const TIERS = ["fast", "mid", "strong"];
export const STATUSES = ["waiting", "working", "blocked", "review", "ok", "merged", "skipped"];

// A step: piece (a few words, as on the whiteboard), role, needs (step ids
// before it), gate (what must be true before the next step starts), area and
// check (slots the boss fills from the issue, in the task it writes).
export const WORKFLOWS = [
  {
    id: "bugfix", title: "Bugfix", labels: ["bug"],
    keywords: ["bug", "error", "crash", "fix", "lỗi", "sửa lỗi", "hỏng"],
    steps: [
      { id: "reproduce", piece: "reproduce", role: "analyst", tier: "fast", needs: [], gate: "The bug is reproduced, or reported as not reproducible; no files changed.", area: "the files the issue names", check: "the failing case from the issue, run as written" },
      { id: "fix", piece: "fix", role: "developer", tier: "mid", needs: ["reproduce"], gate: "The reproduction passes after the change.", area: "the files the reproduction points at", check: "the reproduction, then the project's own check" },
      { id: "regression", piece: "regression test", role: "tester", tier: "strong", needs: ["fix"], gate: "A test covers this bug and passes; it failed before the fix.", area: "the project's tests", check: "the new test, then the whole test run" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["regression"], gate: "The diff is only the fix and its test, and the check passes.", area: "the fix's diff", check: "the project's own check" },
    ],
  },
  {
    id: "feature", title: "Feature", labels: ["feature", "enhancement"],
    keywords: ["feature", "add", "new", "tính năng", "thêm", "làm mới"],
    steps: [
      { id: "scope", piece: "scope", role: "analyst", tier: "fast", needs: [], gate: "The area, the existing patterns and the check are named in a report; no files changed.", area: "the files the issue names and their neighbours", check: "none (a report)" },
      { id: "build", piece: "build", role: "developer", tier: "mid", needs: ["scope"], gate: "The feature works as the issue describes.", area: "the files the scope report names", check: "the project's own check" },
      { id: "ui", piece: "ui", role: "designer", tier: "mid", needs: ["scope"], optional: true, gate: "The screens match the office's look; only run when the feature has a UI.", area: "the UI files the scope report names", check: "the project's own check" },
      { id: "test", piece: "tests", role: "tester", tier: "strong", needs: ["build"], gate: "Tests cover the new behaviour and pass.", area: "the project's tests", check: "the whole test run" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["test", "ui"], gate: "The diff matches the scope report, and the check passes.", area: "the feature's diff", check: "the project's own check" },
    ],
  },
  {
    id: "clean", title: "Clean code", labels: ["maintenance", "clean"],
    keywords: ["clean code", "dọn code", "code quality", "chất lượng code"],
    steps: [
      { id: "scan", piece: "scan", role: "analyst", tier: "fast", needs: [], gate: "A report lists the smells worth fixing, with their files; no files changed.", area: "the whole project, or the area the issue names", check: "none (a report)" },
      { id: "clean", piece: "clean up", role: "developer", tier: "mid", needs: ["scan"], gate: "Only the listed smells are changed and behaviour is unchanged.", area: "the files the scan names", check: "the project's own check" },
      { id: "test", piece: "tests", role: "tester", tier: "strong", needs: ["clean"], gate: "The whole test run passes as it did before the cleanup.", area: "the project's tests", check: "the whole test run" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["test"], gate: "The diff is only the listed cleanups, and the check passes.", area: "the cleanup's diff", check: "the project's own check" },
    ],
  },
  {
    id: "optimize", title: "Optimize code", labels: ["maintenance", "performance"],
    keywords: ["optimize", "optimise", "tối ưu code", "hiệu năng", "performance"],
    steps: [
      { id: "measure", piece: "measure", role: "analyst", tier: "mid", needs: [], gate: "Baseline numbers for the named hot paths are recorded, with the command that made them; no files changed.", area: "the files the issue names", check: "the measurement command, run twice" },
      { id: "optimize", piece: "optimize", role: "developer", tier: "mid", needs: ["measure"], gate: "The change targets the measured hot path only.", area: "the files the baseline names", check: "the project's own check" },
      { id: "verify", piece: "verify", role: "tester", tier: "strong", needs: ["optimize"], gate: "The same measurement improves, or the report says plainly it did not; no check regresses.", area: "the measurement and the project's tests", check: "the measurement command, then the whole test run" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["verify"], gate: "The diff matches the measured hot path, and the numbers are in the report.", area: "the optimization's diff", check: "the whole test run" },
    ],
  },
  {
    id: "security", title: "Security check", labels: ["security", "maintenance"],
    keywords: ["security", "bảo mật", "vulnerability", "security audit"],
    steps: [
      { id: "scan", piece: "scan", role: "analyst", tier: "strong", needs: [], gate: "Findings are listed with a severity each, including secrets and dependency problems; no files changed.", area: "the whole project and its dependency files", check: "the project's security or dependency scan, if it has one" },
      { id: "fix", piece: "fix", role: "developer", tier: "mid", needs: ["scan"], gate: "Every critical and high finding is fixed, or the report says why it cannot be.", area: "the files the scan names", check: "the project's own check" },
      { id: "recheck", piece: "recheck", role: "tester", tier: "strong", needs: ["fix"], gate: "The scan runs again and the fixed findings are gone.", area: "the scan's area", check: "the scan again, then the whole test run" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["recheck"], gate: "The diff fixes findings and nothing else; what remains is listed with its severity.", area: "the fix's diff", check: "the project's own check" },
    ],
  },
  {
    id: "retro", title: "Retro & lessons", labels: ["retro", "maintenance"],
    keywords: ["retro", "lessons", "ôn lỗi", "kinh nghiệm"],
    steps: [
      { id: "collect", piece: "collect errors", role: "analyst", tier: "fast", needs: [], gate: "The errors, bugs and failed checks since the last retro are listed, each with where it is recorded; no files changed.", area: "the git history, the issue list and the recent runs", check: "none (a report)" },
      { id: "lessons", piece: "write lessons", role: "writer", tier: "mid", needs: ["collect"], gate: "Each lesson names the layer that owns it (harness, loop, graph or memory) and lands as a constraint on that layer: a LESSONS.md entry (one short dated rule, then why, duplicates merged, nothing invented), or a structural change proposed to the person — a required check, a split rule, a never-list entry. A lesson that is only advice is rewritten as a constraint or dropped.", area: "LESSONS.md at the project's root", check: "LESSONS.md read back against the collect report" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["lessons"], gate: "Every new lesson traces to a real entry in the collect report.", area: "LESSONS.md and the collect report", check: "none (a report)" },
    ],
  },
  {
    id: "refactor", title: "Refactor", labels: ["refactor"],
    keywords: ["refactor", "cleanup", "clean up", "tái cấu trúc", "dọn"],
    steps: [
      { id: "map", piece: "impact map", role: "analyst", tier: "fast", needs: [], gate: "Every caller and dependent is listed; no files changed.", area: "the files the issue names and everything that uses them", check: "none (a report)" },
      { id: "baseline", piece: "baseline tests", role: "tester", tier: "fast", needs: ["map"], gate: "The current test results are recorded, pass or fail, before anything moves.", area: "the project's tests", check: "the whole test run, recorded" },
      { id: "move", piece: "refactor", role: "developer", tier: "mid", needs: ["baseline"], gate: "The same tests give the same results as the baseline; behaviour unchanged.", area: "the files the impact map names", check: "the whole test run, compared with the baseline" },
      { id: "review", piece: "review", role: "analyst", tier: "strong", needs: ["move"], gate: "The diff moves code without changing behaviour.", area: "the refactor's diff", check: "the whole test run" },
    ],
  },
  {
    id: "prompt", title: "Prompt engineering", labels: ["prompt"],
    keywords: ["prompt engineering", "grill", "viết prompt", "write a prompt", "tối ưu prompt"],
    steps: [
      { id: "grill", piece: "grill", role: "analyst", tier: "fast", needs: [], gate: "The person has answered a short set of pointed questions (asked through the boss, at most five, in one round); what is still unknown is listed, not guessed.", area: "the request as given, nothing else", check: "none (questions for the person)" },
      { id: "context", piece: "gather context", role: "analyst", tier: "fast", needs: ["grill"], gate: "The context comes from the actual project files the request and the grill answers name, each fact with its source; no files changed.", area: "the files the request and the grill answers name and their neighbours", check: "none (a report)" },
      { id: "prompt", piece: "write prompt", role: "writer", tier: "mid", needs: ["grill", "context"], gate: "A short prompt is written: the request, the context, the constraints and the check that proves it done, nothing more.", area: "the context report", check: "the prompt read back against the grill answers" },
      { id: "route", piece: "pick template", role: "analyst", tier: "fast", needs: ["prompt"], gate: "One workflow is named for the prompt, or none fits and a new one is proposed to the person.", area: "the finished prompt", check: "the chosen workflow's labels and keywords" },
    ],
  },
  {
    id: "investigation", title: "Investigation", labels: ["question", "research"],
    keywords: ["research", "investigate", "why", "how", "nghiên cứu", "điều tra", "tại sao", "hỏi"],
    steps: [
      { id: "look", piece: "investigate", role: "analyst", tier: "mid", needs: [], gate: "A report answers the issue from the actual code; no files changed.", area: "the files the issue names", check: "none (a report)" },
    ],
  },
];

// Structural errors in a workflow list (ids, roles, order, the whiteboard's
// limit of 8 pieces, one working hire per role). -> a list of problems, empty
// when the list is sound.
export function validateWorkflows(list = WORKFLOWS) {
  const errs = [];
  const ids = new Set();
  for (const w of list ?? []) {
    if (!w?.id || ids.has(w.id)) errs.push(`workflow id missing or duplicated: ${w?.id ?? "?"}`);
    ids.add(w?.id);
    if (!Array.isArray(w?.steps) || !w.steps.length) errs.push(`${w?.id}: no steps`);
    if ((w?.steps?.length ?? 0) > 8) errs.push(`${w?.id}: more than 8 steps (the whiteboard's limit)`);
    const seen = new Set();
    const pieces = new Set();
    const before = new Map(); // step id -> every step it waits on, directly or not
    for (const s of w?.steps ?? []) {
      if (!s.id || seen.has(s.id)) errs.push(`${w.id}: step id missing or duplicated: ${s.id ?? "?"}`);
      // The panel finds a step by its piece on the whiteboard (office.plan).
      if (!s.piece || pieces.has(pieceKey(s.piece))) errs.push(`${w.id}/${s.id}: piece missing or duplicated: ${s.piece ?? "?"}`);
      pieces.add(pieceKey(s.piece));
      if (!ROLES.includes(s.role)) errs.push(`${w.id}/${s.id}: unknown role ${s.role}`);
      if (!TIERS.includes(s.tier)) errs.push(`${w.id}/${s.id}: unknown tier ${s.tier}`);
      const waits = new Set();
      for (const n of s.needs ?? []) {
        if (!seen.has(n)) errs.push(`${w.id}/${s.id}: needs ${n}, which is not an earlier step`);
        waits.add(n);
        for (const a of before.get(n) ?? []) waits.add(a);
      }
      // Two steps of one role that could be ready together would need two
      // working hires of that role, which the boss's rules forbid.
      for (const o of (w.steps ?? []).filter((x) => seen.has(x.id) && x.role === s.role)) {
        if (!waits.has(o.id)) errs.push(`${w.id}: ${o.id} and ${s.id} are both ${s.role} and could work at once`);
      }
      if (!s.gate) errs.push(`${w.id}/${s.id}: no gate`);
      before.set(s.id, waits);
      seen.add(s.id);
    }
  }
  return errs;
}

const norm = (s) => String(s ?? "").normalize("NFC").toLowerCase().trim();
const words = (s) => norm(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
// A word of the text matches a keyword's word as itself or with a plain
// English ending (crash: crashes, crashing; optimize: optimizing), never as a
// piece of another word (add is not in address, fix is not in prefix).
const ENDING = /^(?:s|es|d|ed|ing|er|ers)$/;
const sameWord = (w, k) => w === k
  || (w.startsWith(k) && ENDING.test(w.slice(k.length)))
  || (k.endsWith("e") && w.startsWith(k.slice(0, -1)) && ENDING.test(w.slice(k.length - 1)));
// Where a keyword (a word or several in a row) first appears in `text` (its
// words), or -1.
function keywordAt(text, keyword) {
  const k = words(keyword);
  if (!k.length) return -1;
  for (let i = 0; i + k.length <= text.length; i++) if (k.every((x, j) => sameWord(text[i + j], x))) return i;
  return -1;
}

// Pick the workflow for an issue ({ labels, title, body }): a label wins,
// then a keyword in the title or body — the longest one found (clean code
// beats add), then the earliest (optimize the new query is optimize) — else
// investigation, the one workflow that changes nothing, so a wrong guess
// costs a report, not a bad edit.
// -> { workflow, by: "label" | "keyword" | "default" }.
export function selectWorkflow(issue, list = WORKFLOWS) {
  const labels = (issue?.labels ?? []).map(norm);
  for (const w of list) if ((w.labels ?? []).some((l) => labels.includes(norm(l)))) return { workflow: w, by: "label" };
  const text = words(`${issue?.title ?? ""}\n${issue?.body ?? ""}`);
  let best = null;
  for (const w of list) {
    for (const k of w.keywords ?? []) {
      const at = keywordAt(text, k);
      const size = words(k).length;
      if (at >= 0 && (!best || size > best.size || (size === best.size && at < best.at))) best = { workflow: w, size, at };
    }
  }
  if (best) return { workflow: best.workflow, by: "keyword" };
  return { workflow: list.find((w) => w.id === "investigation") ?? list[0], by: "default" };
}

// Where a step stands, from its whiteboard note (planNotes): its hire at work
// or waiting for you, done and waiting for the boss's review, or the boss's
// mark; a piece nobody is on yet is waiting.
const FROM_NOTE = { todo: "waiting", hired: "working", working: "working", blocked: "blocked", done: "review", ok: "ok", merged: "merged", skipped: "skipped" };

// Every run in the office, read from the bosses' labels: a live terminal whose
// office.workflow names a workflow is a boss running it; its office.plan and
// its hires (office.piece, office.sendbacks, their status) say where each step
// stands. statusOf(address) -> an agent's status (working, blocked, idle,
// done) or null. -> [{ workflow, title, boss, name, space, request,
// steps: [{ id, piece, role, tier, gate, needs, optional, status, ready, hire,
// terminal, sendbacks }] }] (hire: its name to show; terminal: its address).
export function readRuns(terminals, statusOf = () => null, list = WORKFLOWS) {
  const live = (terminals ?? []).filter((t) => t && typeof t.address === "string" && t.state !== "finished");
  const byAddress = new Map(live.map((t) => [t.address, t]));
  const runs = [];
  for (const t of live) {
    const w = list.find((x) => x.id === labelOf(t, "office.workflow"));
    if (!w) continue;
    const hires = staffOf(live, t.address).map((address) => {
      const h = byAddress.get(address);
      return {
        address, name: typeof h?.name === "string" ? h.name : "",
        piece: labelOf(h, "office.piece"), task: labelOf(h, "office.task"),
        status: statusOf(address) ?? null,
        sendbacks: Math.max(0, Number.parseInt(labelOf(h, "office.sendbacks"), 10) || 0),
      };
    });
    const notes = planNotes(labelOf(t, "office.plan", 400), hires);
    const steps = w.steps.map((s) => {
      const n = notes.find((x) => pieceKey(x.piece) === pieceKey(s.piece));
      return {
        id: s.id, piece: s.piece, role: s.role, tier: s.tier, gate: s.gate, needs: [...(s.needs ?? [])], optional: s.optional === true,
        status: FROM_NOTE[n?.state] ?? "waiting", hire: n?.hire?.name || n?.hire?.address || null, terminal: n?.hire?.address ?? null,
        sendbacks: n?.hire?.sendbacks ?? 0,
      };
    });
    const ready = new Set(readySteps({ steps }));
    runs.push({
      workflow: w.id, title: w.title, boss: t.address, name: typeof t.name === "string" ? t.name : "",
      space: labelOf(t, "office.space") || null, request: labelOf(t, "office.request", 200),
      steps: steps.map((s) => ({ ...s, ready: ready.has(s.id) })),
    });
  }
  return runs;
}

// The steps that may start now: waiting, and every step they need is met —
// ok (or merged), or an optional step that was skipped because it did not
// apply to this run. -> a list of step ids.
export function readySteps(run) {
  const byId = new Map((run?.steps ?? []).map((s) => [s.id, s]));
  const met = (n) => { const d = byId.get(n); return ["ok", "merged"].includes(d?.status) || (d?.optional && d?.status === "skipped"); };
  return (run?.steps ?? []).filter((s) => s.status === "waiting" && (s.needs ?? []).every(met)).map((s) => s.id);
}

// A step is done when it is ok or merged, an optional step too when it was
// skipped; a run is done when every step is.
const stepDone = (s) => ["ok", "merged"].includes(s?.status) || (s?.optional && s?.status === "skipped");
export const runDone = (run) => Boolean(run?.steps?.length) && run.steps.every(stepDone);

// Where a run stands as a whole: needs you while any step does, done when
// every step is, else running; with how many of its steps are done.
// -> { state: "running" | "blocked" | "done", done, total }.
export function runState(run) {
  const steps = run?.steps ?? [];
  const state = steps.some((s) => s.status === "blocked") ? "blocked" : runDone(run) ? "done" : "running";
  return { state, done: steps.filter(stepDone).length, total: steps.length };
}

// The order a workflow's steps run in: stages, each holding the steps whose
// needs all sit in earlier stages, so steps that may work side by side share
// one (a feature's build and ui, both after scope). -> [[step, ...], ...].
export function stagesOf(workflow) {
  const level = new Map();
  const out = [];
  for (const s of workflow?.steps ?? []) {
    const at = Math.max(-1, ...(s.needs ?? []).map((n) => level.get(n) ?? -1)) + 1;
    level.set(s.id, at);
    (out[at] ??= []).push(s);
  }
  return out.filter(Boolean);
}

// How a step reads and colours in the panel, in the theme's status colours
// as the Office panel uses them; a waiting step whose needs are met is ready
// for its hire. -> { label, tone: "working" | "blocked" | "done" | "text" | "dim" }.
export function statusView(status, ready = false) {
  switch (status) {
    case "working": return { label: "Working", tone: "working" };
    case "blocked": return { label: "Needs you", tone: "blocked" };
    case "review": return { label: "In review", tone: "text" };
    case "ok": return { label: "Done", tone: "done" };
    case "merged": return { label: "Merged", tone: "done" };
    case "skipped": return { label: "Skipped", tone: "dim" };
    default: return ready ? { label: "Ready", tone: "text" } : { label: "Waiting", tone: "dim" };
  }
}

// What the Workflows panel sends the boss: the request tagged with the workflow
// the person picked ("[Workflow bugfix] …", boss.md runs that one), or
// untagged when the boss is to pick. "" without a request.
export function workflowRequest(id, request) {
  const text = String(request ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  return text && id ? `[Workflow ${id}] ${text}` : text;
}

// A workflow's steps as the boss's brief carries them (bossBrief's `steps`):
// one line, each step's piece exactly as the panel matches it, its role, tier,
// the steps it comes after, area, check and gate, then the office.plan that
// puts every piece on the whiteboard. "" for no workflow.
export function workflowSteps(w) {
  if (!Array.isArray(w?.steps) || !w.steps.length) return "";
  const pieceOf = new Map(w.steps.map((s) => [s.id, s.piece]));
  const steps = w.steps.map((s, i) => {
    const after = (s.needs ?? []).map((n) => `"${pieceOf.get(n) ?? n}"`).join(" and ") || "nothing";
    return [
      `${i + 1}. "${s.piece}": ${s.role}, ${s.tier} tier${s.optional ? ", optional (mark it :skipped when it does not apply)" : ""}`,
      `after ${after}`,
      s.area ? `area: ${s.area}` : "",
      s.check ? `check: ${s.check}` : "",
      `gate: ${s.gate}`,
    ].filter(Boolean).join("; ");
  });
  return `Steps of ${w.title} (${w.id}): ${steps.join(" ")} Whiteboard: office.plan="${w.steps.map((s) => s.piece).join(";")}".`.replace(/\s+/g, " ");
}

// A role as the panel names it: "analyst" -> "Analyst".
export const roleName = (role) => (ROLES.includes(role) || role === "manager" ? role[0].toUpperCase() + role.slice(1) : "Developer");
