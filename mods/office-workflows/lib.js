// Office workflows: the pure parts (no Herdr), so test/workflows.test.mjs can
// check them. The boss's ready-made processes: when an issue arrives the boss
// picks one workflow here and runs its steps as written, instead of inventing
// a process each time. A step names a role (the boss's roles, as in boss.md),
// the steps before it, its gate and the check that proves it. The panel
// (main.js) and the boss both read this one list, so a template is edited in
// one place only.

// The shared value holding every live run, one per boss: a map from
// "<space>:<boss terminal id>" to that boss's run, so several bosses — in
// different spaces, or in one space on different workflows — run side by
// side without overwriting each other. A boss writes only its own entry;
// the panel reads them all.
// A run: { workflow, title, topic, space, boss, steps: [{ piece, status }] }.
export const RUNS = "office-workflows.runs";
export const FORMAT = 2;
export const runKey = (space, boss) => `${space ?? ""}:${boss ?? ""}`;
export const ROLES = ["developer", "designer", "tester", "analyst", "writer", "support", "intern"];
// How strong (and costly) a hire a step deserves, magpie-style: fast for
// quick, cheap work (grill, scope, context), mid for the building, strong
// for the checking (tests, review). The boss matches the tier to the agents
// it has; with only one agent, the tier changes nothing.
export const TIERS = ["fast", "mid", "strong"];
export const STATUSES = ["waiting", "working", "blocked", "ok", "merged", "skipped"];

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
      { id: "grill", piece: "grill", role: "analyst", tier: "fast", needs: [], gate: "The person has answered a short set of pointed questions (asked through the boss, at most five, in one round); what is still unknown is listed, not guessed.", area: "the goal as given, nothing else", check: "none (questions for the person)" },
      { id: "context", piece: "gather context", role: "analyst", tier: "fast", needs: [], gate: "The context comes from the actual project files — starting with the ones the goal names, widened by the grill answers when they land — each fact with its source; no files changed.", area: "the files the goal and the grill answers name and their neighbours", check: "none (a report)" },
      { id: "prompt", piece: "write prompt", role: "writer", tier: "mid", needs: ["grill", "context"], gate: "A short prompt is written: the goal, the context, the constraints and the check that proves it done, nothing more.", area: "the context report", check: "the prompt read back against the grill answers" },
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
// limit of 8 pieces). -> a list of problems, empty when the list is sound.
export function validateWorkflows(list = WORKFLOWS) {
  const errs = [];
  const ids = new Set();
  for (const w of list ?? []) {
    if (!w?.id || ids.has(w.id)) errs.push(`workflow id missing or duplicated: ${w?.id ?? "?"}`);
    ids.add(w?.id);
    if (!Array.isArray(w?.steps) || !w.steps.length) errs.push(`${w?.id}: no steps`);
    if ((w?.steps?.length ?? 0) > 8) errs.push(`${w?.id}: more than 8 steps (the whiteboard's limit)`);
    const seen = new Set();
    for (const s of w?.steps ?? []) {
      if (!s.id || seen.has(s.id)) errs.push(`${w.id}: step id missing or duplicated: ${s.id ?? "?"}`);
      if (!ROLES.includes(s.role)) errs.push(`${w.id}/${s.id}: unknown role ${s.role}`);
      if (!TIERS.includes(s.tier)) errs.push(`${w.id}/${s.id}: unknown tier ${s.tier}`);
      for (const n of s.needs ?? []) if (!seen.has(n)) errs.push(`${w.id}/${s.id}: needs ${n}, which is not an earlier step`);
      if (!s.gate) errs.push(`${w.id}/${s.id}: no gate`);
      seen.add(s.id);
    }
  }
  return errs;
}

const norm = (s) => String(s ?? "").toLowerCase().trim();

// Pick the workflow for an issue ({ labels, title, body }): a label wins,
// then a keyword in the title or body, else investigation — the one workflow
// that changes nothing, so a wrong guess costs a report, not a bad edit.
// -> { workflow, by: "label" | "keyword" | "default" }.
export function selectWorkflow(issue, list = WORKFLOWS) {
  const labels = (issue?.labels ?? []).map(norm);
  for (const w of list) if ((w.labels ?? []).some((l) => labels.includes(norm(l)))) return { workflow: w, by: "label" };
  const text = norm(`${issue?.title ?? ""}\n${issue?.body ?? ""}`);
  for (const w of list) if ((w.keywords ?? []).some((k) => text.includes(norm(k)))) return { workflow: w, by: "keyword" };
  return { workflow: list.find((w) => w.id === "investigation") ?? list[0], by: "default" };
}

// A short topic from a title: "Fix the login crash!" -> "login-crash".
export function topicOf(title) {
  const t = norm(title).replace(/[^a-z0-9à-ỹ\s-]/gi, "").split(/\s+/).filter(Boolean)
    .filter((w) => !["the", "a", "an", "fix", "please"].includes(w)).slice(0, 3).join("-");
  return t || "issue";
}

// Start a run of a workflow for an issue: every step waiting, in order.
// The owner ({ space, boss }) says whose run it is in the registry.
// -> { workflow, title, topic, space, boss, steps: [{ id, piece, role, needs, gate, status }] }.
export function expandRun(workflow, issue, owner = {}) {
  return {
    workflow: workflow.id, title: workflow.title, topic: topicOf(issue?.title),
    space: owner?.space ?? null, boss: owner?.boss ?? null,
    steps: workflow.steps.map((s) => ({ id: s.id, piece: s.piece, role: s.role, tier: s.tier, needs: [...(s.needs ?? [])], gate: s.gate, area: s.area, optional: s.optional === true, saws: [], status: "waiting" })),
  };
}

// The registry with one boss's run set (its own entry only; the map is not
// mutated). -> a new runs map.
export function withRun(runs, run) {
  return { ...(runs ?? {}), [runKey(run?.space, run?.boss)]: run };
}

// The registry with one boss's run removed. -> a new runs map.
export function withoutRun(runs, space, boss) {
  const next = { ...(runs ?? {}) };
  delete next[runKey(space, boss)];
  return next;
}

// Every well-formed run in the registry, in key order.
export function activeRuns(runs) {
  return Object.keys(runs ?? {}).sort().map((k) => runs[k]).filter((r) => Array.isArray(r?.steps));
}

// The other bosses' runs in one space: what a boss checks before hiring,
// so two runs in one project do not edit the same area at the same time.
export function otherRuns(runs, space, boss) {
  return activeRuns(runs).filter((r) => r.space === space && r.boss !== boss);
}

// The whiteboard line for a run, as boss.md writes office.plan: pieces in
// order, a finished one marked :ok, a merged one :merged.
export function planLabel(run) {
  return (run?.steps ?? []).map((s) => s.status === "merged" ? `${s.piece}:merged` : s.status === "ok" ? `${s.piece}:ok` : s.piece).join(";");
}

// The steps that may start now: waiting, and every step they need is met —
// ok (or merged), or an optional step that was skipped because it did not
// apply to this run. -> a list of step ids.
export function readySteps(run) {
  const byId = new Map((run?.steps ?? []).map((s) => [s.id, s]));
  const met = (n) => { const d = byId.get(n); return ["ok", "merged"].includes(d?.status) || (d?.optional && d?.status === "skipped"); };
  return (run?.steps ?? []).filter((s) => s.status === "waiting" && (s.needs ?? []).every(met)).map((s) => s.id);
}

// A run with one step's status set (the run is not mutated). Unknown pieces
// or statuses leave the run as it is.
export function markStep(run, stepId, status) {
  if (!run || !STATUSES.includes(status)) return run;
  return { ...run, steps: run.steps.map((s) => (s.id === stepId ? { ...s, status } : s)) };
}

// A step done is ok or merged; a run is done when every step is done, an
// optional step counting as done when it was skipped.
export const stepDone = (s) => ["ok", "merged"].includes(s?.status);
export const runDone = (run) => Boolean(run?.steps?.length) && run.steps.every((s) => stepDone(s) || (s.optional && s.status === "skipped"));

// The agent to try next for a step: the first in its tier's ordered list
// that has not been tried for this piece yet, or null when the list is used
// up — the boss then reports to the person instead of retrying forever.
// Fallback is for a hire that cannot start or dies (quota, rate limit,
// model down), never for work the review sent back.
export function nextAgent(step, tried, agentsByTier) {
  const list = agentsByTier?.[step?.tier ?? "mid"] ?? [];
  return list.find((a) => !(tried ?? []).includes(a)) ?? null;
}

// An earlier step in the same run, same role, already done: its hire still
// holds the context, so the boss sends it the new piece instead of hiring
// again (sticky). -> the earlier step's id, or null.
export function reuseFrom(run, stepId) {
  const steps = run?.steps ?? [];
  const at = steps.findIndex((s) => s.id === stepId);
  if (at < 0) return null;
  const earlier = steps.slice(0, at).find((s) => s.role === steps[at].role && stepDone(s));
  return earlier?.id ?? null;
}

// Record what the boss actually saw when a step's check failed (the SAW).
// The same SAW twice on one step means the loop has stopped teaching
// anything: the boss escalates to the person instead of sending the piece
// back again. -> { run, repeated } (the run is not mutated).
export function noteSaw(run, stepId, saw) {
  let repeated = false;
  const steps = (run?.steps ?? []).map((s) => {
    if (s.id !== stepId) return s;
    const saws = [...(s.saws ?? []), saw];
    repeated = saws.filter((x) => x === saw).length >= 2;
    return { ...s, saws };
  });
  return { run: { ...run, steps }, repeated };
}

// The feedback the boss sends a piece back with: not "wrong", but wrong
// here, in this way, inside this fence, and these ways are already dead.
// The fence defaults to the step's own area. -> one message string.
export function feedbackFor(step, { check, expected, saw, deadEnds } = {}) {
  const lines = [`FAILED ${check ?? step?.check ?? "the check"}`];
  if (expected != null) lines.push(`EXPECTED ${expected}`);
  if (saw != null) lines.push(`SAW ${saw}`);
  if (step?.area) lines.push(`FENCE ${step.area} — stay inside it`);
  if (deadEnds?.length) lines.push(`DEAD ENDS ${deadEnds.join("; ")}`);
  return lines.join("\n");
}

// The task the boss hands the hire for one step, in boss.md's own format.
export function taskFor(workflow, step, issue, bossId) {
  const full = workflow.steps.find((s) => s.id === step.id) ?? step;
  return [
    `Goal: ${step.piece} for "${String(issue?.title ?? "the issue").trim()}" — ${full.gate}`,
    `Area: ${full.area ?? "the files the issue names"}`,
    "Don't touch: anything outside Area; files another step owns",
    "Lessons: if the project has a LESSONS.md at its root, read it before you start and follow it.",
    `Check: ${full.check ?? "the project's own check"}`,
    `Report to: ${bossId} (hc send ${bossId} "<summary>" when done or stuck)`,
    "Rules: never push, install packages, delete files or start other agents, subagents or hc terminals unless this task says so. If you are unsure, stop and ask: your question reaches the person.",
    "Finish with: a short summary - what changed (files), how you checked it, anything left.",
  ].join("\n");
}

// How a status reads and colours in the panel: working in lamp amber, blocked
// in red, done with a tick. -> { label, tone: "dim" | "lamp" | "red" | "tick" | "text" }.
export function statusView(status) {
  switch (status) {
    case "working": return { label: "Working", tone: "lamp" };
    case "blocked": return { label: "Needs you", tone: "red" };
    case "ok": return { label: "Done", tone: "tick" };
    case "merged": return { label: "Merged", tone: "tick" };
    case "skipped": return { label: "Skipped", tone: "dim" };
    default: return { label: "Waiting", tone: "dim" };
  }
}

// A role as the panel names it: "analyst" -> "Analyst".
export const roleName = (role) => (ROLES.includes(role) || role === "manager" ? role[0].toUpperCase() + role.slice(1) : "Developer");
