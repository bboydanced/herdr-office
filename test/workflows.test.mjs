// Pure-function tests for the office-workflows mod. No Herdr needed:
//
//     node test/workflows.test.mjs

import * as W from "../mods/office-workflows/lib.js";
import { bossBrief, briefFiles } from "../mods/office-workflows/hiring.js";
import { pieceKey, planNotes } from "../mods/office-workflows/plan.js";
import { readFileSync } from "node:fs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

// the templates themselves
ok(W.WORKFLOWS.length === 9, "nine workflows");
ok(W.validateWorkflows().length === 0, `workflows are sound: ${W.validateWorkflows().join("; ")}`);
ok(W.validateWorkflows([{ id: "x", steps: [{ id: "a", role: "wizard", needs: ["b"], gate: "" }] }]).length >= 3, "a bad workflow is caught");
for (const w of W.WORKFLOWS) ok(w.steps.length <= 8, `${w.id} fits the whiteboard`);
const S = (id, role, needs = [], piece = id) => ({ id, piece, role, tier: "fast", needs, gate: "g" });
ok(W.validateWorkflows([{ id: "x", steps: [S("a", "analyst"), S("b", "analyst")] }]).some((e) => e.includes("both analyst")), "two analysts that could work at once are caught (one working hire per role)");
ok(W.validateWorkflows([{ id: "x", steps: [S("a", "analyst"), S("b", "developer", ["a"]), S("c", "analyst", ["b"])] }]).length === 0, "one role twice in a row is fine");
ok(W.validateWorkflows([{ id: "x", steps: [S("a", "analyst", [], "Scope"), S("b", "developer", ["a"], "scope")] }]).some((e) => e.includes("piece")), "a piece twice on one whiteboard is caught");

// choosing one for an issue
const pick = (title) => W.selectWorkflow({ title }).workflow.id;
ok(W.selectWorkflow({ labels: ["bug"] }).workflow.id === "bugfix" && W.selectWorkflow({ labels: ["bug"] }).by === "label", "label bug -> bugfix");
ok(pick("Add export to CSV") === "feature", "keyword add -> feature");
ok(pick("Why is login slow?") === "investigation", "keyword why -> investigation");
ok(W.selectWorkflow({ labels: ["prompt"] }).workflow.id === "prompt", "label prompt -> prompt");
ok(pick("Grill me, then write a prompt for the export job") === "prompt", "keyword grill -> prompt");
ok(pick("Security audit for the API") === "security", "keyword security -> security");
ok(pick("Clean code pass on the mods") === "clean", "keyword clean code -> clean");
ok(pick("Security review of the address form") === "security", "add is not in address");
ok(pick("Refactor the prefix parser") === "refactor", "fix is not in prefix");
ok(pick("Clean code: remove the add-on hacks") === "clean", "the longest keyword wins (clean code over add)");
ok(pick("Optimize the new search query") === "optimize", "on a tie, the earliest keyword wins");
ok(pick("The app keeps crashing") === "bugfix", "a plain ending still matches (crash: crashing)");
ok(pick("Sửa lỗi đăng nhập") === "bugfix" && pick("Sửa lỗi đăng nhập".normalize("NFD")) === "bugfix", "Vietnamese keywords, composed or not");
ok(pick("Tối ưu code trang chủ") === "optimize", "a three-word Vietnamese keyword");
const dflt = W.selectWorkflow({ title: "Something odd" });
ok(dflt.workflow.id === "investigation" && dflt.by === "default", "no signal -> investigation (changes nothing)");

// a run, read from the labels the boss and its hires keep with hc label
const T = (address, labels, extra = {}) => ({ address, name: address, labels, ...extra });
const runOf = (workflow, plan, hires = [], status = {}) => W.readRuns([
  T("t1", { "office.workflow": workflow, "office.plan": plan, "office.space": "s1", "office.request": "the request" }),
  ...hires.map(([address, labels, extra]) => T(address, labels, { parent: "t1", ...(extra ?? {}) })),
], (a) => status[a] ?? null)[0];
const ids = (run, f) => run.steps.filter(f).map((s) => s.id).join();

const pr = runOf("prompt", "grill;gather context;write prompt;pick template");
ok(pr.steps.map((s) => s.id).join() === "grill,context,prompt,route", "prompt steps in order");
ok(ids(pr, (s) => s.ready) === "grill", "the grill starts alone");
ok(ids(runOf("prompt", "grill:ok;gather context;write prompt;pick template"), (s) => s.ready) === "context", "the context waits for the grill answers (one analyst at a time)");
ok(ids(runOf("prompt", "grill:ok;gather context:ok;write prompt;pick template"), (s) => s.ready) === "prompt", "the prompt waits for both");

const run = runOf("bugfix", "reproduce:ok;fix;regression test;review",
  [["t2", { "office.piece": "fix", "office.sendbacks": "2", "office.saw": "302 -> /dashboard" }]], { t2: "working" });
ok(run.workflow === "bugfix" && run.boss === "t1" && run.space === "s1" && run.request === "the request", "a run knows its workflow, boss, space and request");
ok(run.steps.map((s) => s.status).join() === "ok,working,waiting,waiting", "where each step stands");
ok(run.steps[1].hire === "t2" && run.steps[1].sendbacks === 2, "the hire on a step and how often it was sent back");
ok(run.steps[0].tier === "fast" && run.steps[2].tier === "strong" && run.steps[1].gate.length > 0, "a run carries its steps' tiers and gates");
ok(ids(run, (s) => s.ready) === "", "nothing new is ready while the fix is at work");
ok(runOf("bugfix", "reproduce:ok;fix", [["t2", { "office.piece": "fix" }]], { t2: "idle" }).steps[1].status === "review", "a hire done is in review until the boss marks it");
ok(runOf("bugfix", "reproduce:ok;fix", [["t2", { "office.piece": "fix" }]], { t2: "blocked" }).steps[1].status === "blocked", "a hire waiting for the person needs you");
ok(runOf("bugfix", "reproduce:ok;fix:stuck", [["t2", { "office.piece": "fix" }]], { t2: "idle" }).steps[1].status === "blocked", "a stuck piece needs you");
ok(runOf("bugfix", "reproduce:ok;fix", [["t2", {}, { name: "developer-fix" }]], { t2: "working" }).steps[1].status === "working", "a hire without a piece label is found by its name");
ok(runOf("bugfix", "reproduce:ok;fix;regression test;review").steps[1].ready, "the gate opens the next step");
ok(!W.runDone(run) && W.runDone(runOf("bugfix", "reproduce:ok;fix:merged;regression test:ok;review:ok")), "done when every step is");
ok(run.steps[1].terminal === "t2" && run.steps[2].terminal === null, "a step knows its hire's terminal, to open its desk");
ok(JSON.stringify(W.runState(run)) === '{"state":"running","done":1,"total":4}', "a run in progress: running, 1 of 4");
ok(W.runState(runOf("bugfix", "reproduce:ok;fix:stuck")).state === "blocked", "a step that needs you makes the run need you");
ok(W.runState(runOf("feature", "scope:ok;build:ok;ui:skipped;tests:ok;review:ok")).done === 5, "a skipped optional step counts as done");

// the flow the panel draws: stages in order, steps side by side together
const flow = (id) => W.stagesOf(W.WORKFLOWS.find((w) => w.id === id)).map((st) => st.map((s) => s.id).join("|")).join(" > ");
ok(flow("feature") === "scope > build|ui > test > review", "feature: build and ui side by side after scope");
ok(flow("prompt") === "grill > context > prompt > route" && flow("investigation") === "look", "prompt and investigation run in a line");
ok(W.stagesOf(null).length === 0, "no workflow, no stages");

// what is not a run
const none = (terms) => W.readRuns(terms).length === 0;
ok(none([T("t1", { "office.plan": "a;b" })]) && none([T("t1", { "office.workflow": "nope" })]), "no workflow label, or an unknown one: no run");
ok(none([T("t1", { "office.workflow": "bugfix" }, { state: "finished" })]), "a finished boss: no run");
ok(W.readRuns([T("t1", ["office.workflow=bugfix", "office.plan=reproduce:ok"])])[0].steps[0].status === "ok", "labels as a list read too");

// several bosses: each run from its own labels, each with its own hires
const two = W.readRuns([
  T("t1", { "office.workflow": "bugfix", "office.plan": "reproduce" }),
  T("t9", { "office.workflow": "feature", "office.plan": "scope" }),
  T("t2", { "office.piece": "reproduce" }, { parent: "t1" }),
  T("t8", { "office.piece": "scope" }, { parent: "t9" }),
], (a) => (a === "t8" ? "working" : null));
ok(two.length === 2 && two[0].workflow === "bugfix" && two[1].workflow === "feature", "two bosses, two runs");
ok(two[0].steps[0].status === "working" && two[1].steps[0].status === "working" && two[0].steps[0].hire === "t2", "each boss's hires stay with it");
ok(W.readRuns([T("vps/t1", { "office.workflow": "bugfix" }), T("vps/t2", { "office.piece": "reproduce" }, { parent: "t1" })])[0].steps[0].hire === "vps/t2", "a remote boss's hires");

// a step that does not apply is skipped, and the gate behind it still opens
const feat = (plan) => runOf("feature", plan);
ok(!feat("scope:ok;build:ok;ui;tests:ok;review").steps.find((s) => s.id === "review").ready, "feature review waits for the ui step too");
ok(feat("scope:ok;build:ok;ui:skipped;tests:ok;review").steps.find((s) => s.id === "review").ready, "a skipped optional step opens the gate behind it");
ok(W.runDone(feat("scope:ok;build:ok;ui:skipped;tests:ok;review:ok")), "a run with a skipped optional step can finish");
const skipped = runOf("bugfix", "reproduce:skipped;fix");
ok(!skipped.steps[1].ready && !W.runDone(skipped), "a required step skipped opens nothing");

// tiers, maintenance, lessons
ok(W.WORKFLOWS.every((w) => w.steps.every((s) => W.TIERS.includes(s.tier))), "every step names a tier");
ok(W.WORKFLOWS.filter((w) => ["clean", "optimize", "security", "retro"].includes(w.id)).length === 4, "the maintenance four");
ok(W.WORKFLOWS.every((w) => !("every" in w)), "no workflow carries a schedule");
ok(W.WORKFLOWS.find((w) => w.id === "retro").steps.find((s) => s.id === "lessons").gate.includes("layer"), "the retro gate names the lesson's layer");

// panel wording
ok(W.statusView("blocked").label === "Needs you" && W.statusView("ok").tone === "done" && W.statusView("working").tone === "working" && W.statusView("review").label === "In review", "statuses read for the person");
ok(W.statusView("waiting", true).label === "Ready" && W.statusView("waiting").label === "Waiting", "a waiting step whose needs are met is ready");
ok(W.roleName("analyst") === "Analyst" && W.roleName("wizard") === "Developer", "role names");

// the request Hire hands the workflow boss
ok(W.workflowRequest("bugfix", "  login crashes\r\n\n\n\nafter logout  ") === "[Workflow bugfix] login crashes\n\nafter logout", "a picked workflow tags the request, cleaned");
ok(W.workflowRequest(null, "add CSV export") === "add CSV export", "no workflow: the request untagged");
ok(W.workflowRequest("bugfix", "   ") === "" && W.workflowRequest(null, null) === "", "no request, nothing to send");

// the steps the workflow boss's brief carries
for (const w of W.WORKFLOWS) {
  const line = W.workflowSteps(w);
  const plan = /office\.plan="([^"]*)"/.exec(line)?.[1] ?? "";
  ok(!line.includes("\n") && line.startsWith(`Steps of ${w.title} (${w.id}):`), `${w.id}: steps on one line`);
  ok(plan === w.steps.map((s) => s.piece).join(";") && planNotes(plan, []).map((n) => pieceKey(n.piece)).join() === w.steps.map((s) => pieceKey(s.piece)).join(), `${w.id}: its office.plan is every piece, in order, as the panel matches them`);
  ok(w.steps.every((s) => line.includes(`"${s.piece}": ${s.role}, ${s.tier} tier`) && line.includes(s.gate)), `${w.id}: each step's role, tier and gate`);
}
const featureSteps = W.workflowSteps(W.WORKFLOWS.find((w) => w.id === "feature"));
ok(featureSteps.includes('"ui": designer, mid tier, optional (mark it :skipped') && featureSteps.includes('after "tests" and "ui"') && featureSteps.includes('"scope": analyst, fast tier; after nothing'), "feature: optional ui, real dependencies by piece");
ok(W.workflowSteps(null) === "" && W.workflowSteps({ steps: [] }) === "", "no workflow, no steps");
const wbrief = bossBrief({ request: "[Workflow bugfix] login fails", argv: ["claude"], workflow: "bugfix", steps: W.workflowSteps(W.WORKFLOWS[0]) });
ok(!wbrief.includes("\n") && wbrief.includes('Whiteboard: office.plan="reproduce;fix;regression test;review"') && wbrief.includes("never switch to another workflow") && wbrief.includes("--piece set to its piece exactly")
  && !wbrief.includes('office.plan="<piece>;<piece>"') && wbrief.endsWith("Request: [Workflow bugfix] login fails"), "brief: a workflow boss gets its steps and exact pieces");
ok(!bossBrief({ request: "x", steps: W.workflowSteps(W.WORKFLOWS[0]) }).includes("Steps of") && bossBrief({ request: "x", workflow: "bugfix" }).includes('office.plan="<piece>;<piece>"'), "brief: steps only for a workflow boss; without them the plan is its own");

// what Hire hands a workflow boss: its playbook, hire.sh and the hires' templates
const execs = [];
const io = (files) => ({
  readTextFile: async (f) => { if (files[f.split("/").pop()]) return files[f.split("/").pop()]; throw new Error("missing"); },
  exec: async (cmd, args, opts) => { execs.push(opts?.on ?? null); return { code: 0, stdout: `/home/u/${args[3]}` }; },
});
const here = await briefFiles(null, [["claude"], ["pi"]], "/app", io({ "boss.md": "play", "hire.sh": "#!/bin/sh" }));
ok(here.playbook === "/app/mods/office-agents/boss.md" && here.hire === "/app/mods/office-agents/hire.sh", "here: the playbook and hire.sh where they are");
ok(here.templates["claude --dangerously-skip-permissions"] === "office-claude" && here.templates.pi === "office-pi" && execs.length === 1 && execs[0] === null, "here: a template per agent, written on this machine");
execs.length = 0;
const there = await briefFiles("vps", [["claude"]], "/app", io({ "boss.md": "play" }));
ok(there.playbook === "/home/u/.config/herdr-office/boss.md" && there.hire === null && execs.every((on) => on === "vps"), "another machine: copies there; no hire.sh, none");

// shared files stay verbatim copies of the office-agents source, like the
// other mods (see test/lib.test.mjs for card.js).
const agents = (f) => readFileSync(new URL(`../mods/office-agents/${f}`, import.meta.url), "utf8");
for (const f of ["card.js", "figure.js", "plan.js", "neon.js", "hiring.js", "fireworks.js"]) ok(readFileSync(new URL(`../mods/office-workflows/${f}`, import.meta.url), "utf8") === agents(f), `${f} is a verbatim copy`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
