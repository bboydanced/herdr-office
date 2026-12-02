// Pure-function tests for the office-workflows mod. No Herdr needed:
//
//     node test/workflows.test.mjs

import * as W from "../mods/office-workflows/lib.js";
import { readFileSync } from "node:fs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

// the templates themselves
ok(W.WORKFLOWS.length === 9, "nine workflows");
ok(W.validateWorkflows().length === 0, `workflows are sound: ${W.validateWorkflows().join("; ")}`);
ok(W.validateWorkflows([{ id: "x", steps: [{ id: "a", role: "wizard", needs: ["b"], gate: "" }] }]).length >= 3, "a bad workflow is caught");
for (const w of W.WORKFLOWS) ok(w.steps.length <= 8, `${w.id} fits the whiteboard`);

// choosing one for an issue
ok(W.selectWorkflow({ labels: ["bug"] }).workflow.id === "bugfix" && W.selectWorkflow({ labels: ["bug"] }).by === "label", "label bug -> bugfix");
ok(W.selectWorkflow({ title: "Add export to CSV" }).workflow.id === "feature", "keyword add -> feature");
ok(W.selectWorkflow({ title: "Why is login slow?" }).workflow.id === "investigation", "keyword why -> investigation");
ok(W.selectWorkflow({ labels: ["prompt"] }).workflow.id === "prompt", "label prompt -> prompt");
ok(W.selectWorkflow({ title: "Grill me, then write a prompt for the export job" }).workflow.id === "prompt", "keyword grill -> prompt");
const pr = W.expandRun(W.WORKFLOWS.find((w) => w.id === "prompt"), { title: "Make the thing better" });
ok(pr.steps.map((s) => s.id).join() === "grill,context,prompt,route", "prompt steps in order");
ok(W.readySteps(pr).join() === "grill" && W.readySteps(W.markStep(pr, "grill", "ok")).join() === "context", "the grill gate opens context");
const dflt = W.selectWorkflow({ title: "Something odd" });
ok(dflt.workflow.id === "investigation" && dflt.by === "default", "no signal -> investigation (changes nothing)");

// a run: order, gates, the whiteboard line
const bug = W.WORKFLOWS.find((w) => w.id === "bugfix");
const run = W.expandRun(bug, { title: "Fix the login crash!" });
ok(run.topic === "login-crash", "topic from the title");
ok(run.steps.map((s) => s.id).join() === "reproduce,fix,regression,review", "steps in template order");
ok(W.readySteps(run).join() === "reproduce", "only the first step is ready");
ok(W.planLabel(run) === "reproduce;fix;regression test;review", "the whiteboard line");
const run2 = W.markStep(run, "reproduce", "ok");
ok(run.steps[0].status === "waiting" && run2.steps[0].status === "ok", "markStep does not mutate");
ok(W.readySteps(run2).join() === "fix", "the gate opens the next step");
ok(W.planLabel(run2) === "reproduce:ok;fix;regression test;review", "a finished piece is marked :ok");
ok(!W.runDone(run2), "not done yet");
let done = run2;
for (const id of ["fix", "regression", "review"]) done = W.markStep(done, id, "ok");
ok(W.runDone(done), "done when every step is");
ok(W.markStep(run, "fix", "nonsense") === run, "a bad status is ignored");

// tiers, fallback, sticky hires
ok(W.WORKFLOWS.every((w) => w.steps.every((s) => W.TIERS.includes(s.tier))), "every step names a tier");
ok(run.steps[0].tier === "fast" && run.steps[2].tier === "strong", "a run carries its steps' tiers");
const tiers = { strong: ["opus", "sonnet"], fast: ["flash"] };
ok(W.nextAgent(run.steps[2], [], tiers) === "opus" && W.nextAgent(run.steps[2], ["opus"], tiers) === "sonnet", "fallback walks the tier's list in order");
ok(W.nextAgent(run.steps[2], ["opus", "sonnet"], tiers) === null && W.nextAgent(run.steps[0], [], {}) === null, "a used-up tier gives null");
ok(W.reuseFrom(run2, "review") === "reproduce", "the analyst that reproduced reviews (sticky)");
ok(W.reuseFrom(run, "fix") === null && W.reuseFrom(run2, "fix") === null, "no earlier developer to reuse");

// the maintenance four: present, and nothing runs on a schedule
ok(W.WORKFLOWS.filter((w) => ["clean", "optimize", "security", "retro"].includes(w.id)).length === 4, "the maintenance four");
ok(W.WORKFLOWS.every((w) => !("every" in w)), "no workflow carries a schedule");
ok(W.selectWorkflow({ title: "Security audit for the API" }).workflow.id === "security", "keyword security -> security");
ok(W.selectWorkflow({ title: "Clean code pass on the mods" }).workflow.id === "clean", "keyword clean code -> clean");

// the runs registry: one run per boss, keyed by space and boss id
const feat = W.WORKFLOWS.find((w) => w.id === "feature");
const runA = W.expandRun(bug, { title: "Fix the login crash!" }, { space: "web", boss: "t1" });
const runB = W.expandRun(feat, { title: "Add export" }, { space: "web", boss: "t9" });
ok(runA.space === "web" && runA.boss === "t1" && W.runKey("web", "t1") === "web:t1", "a run knows its space and boss");
let reg = W.withRun(W.withRun({}, runA), runB);
ok(W.activeRuns(reg).length === 2 && reg["web:t1"] === runA, "two bosses' runs live side by side");
reg = W.withRun(reg, W.markStep(runA, "reproduce", "ok"));
ok(reg["web:t1"].steps[0].status === "ok" && reg["web:t9"] === runB, "a boss updates only its own entry");
ok(W.otherRuns(reg, "web", "t1").length === 1 && W.otherRuns(reg, "web", "t1")[0].boss === "t9", "otherRuns shows the other boss in the space");
ok(W.otherRuns(reg, "api", "t1").length === 0, "otherRuns is per space");
ok(W.activeRuns(W.withoutRun(reg, "web", "t9")).length === 1, "withoutRun removes one entry");

// the task the boss hands a hire
const task = W.taskFor(bug, run.steps[1], { title: "Login crash" }, "t7");
for (const part of ["Goal:", "Area:", "Don't touch:", "Lessons:", "LESSONS.md", "Check:", "Report to: t7", "Rules:", "Finish with:"]) ok(task.includes(part), `task has ${part}`);

// panel wording
ok(W.statusView("blocked").label === "Needs you" && W.statusView("ok").tone === "tick", "statuses read for the person");
ok(W.roleName("analyst") === "Analyst" && W.roleName("wizard") === "Developer", "role names");

// shared drawings stay verbatim copies of the office-agents source, like the
// other mods (see test/lib.test.mjs for card.js).
const agents = (f) => readFileSync(new URL(`../mods/office-agents/${f}`, import.meta.url), "utf8");
for (const f of ["card.js", "figure.js"]) ok(readFileSync(new URL(`../mods/office-workflows/${f}`, import.meta.url), "utf8") === agents(f), `${f} is a verbatim copy`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
