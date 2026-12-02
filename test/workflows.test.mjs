// Pure-function tests for the office-workflows mod. No Herdr needed:
//
//     node test/workflows.test.mjs

import * as W from "../mods/office-workflows/lib.js";
import { readFileSync } from "node:fs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

// the templates themselves
ok(W.WORKFLOWS.length === 5, "five workflows");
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

// the task the boss hands a hire
const task = W.taskFor(bug, run.steps[1], { title: "Login crash" }, "t7");
for (const part of ["Goal:", "Area:", "Don't touch:", "Check:", "Report to: t7", "Rules:", "Finish with:"]) ok(task.includes(part), `task has ${part}`);

// panel wording
ok(W.statusView("blocked").label === "Needs you" && W.statusView("ok").tone === "tick", "statuses read for the person");
ok(W.roleName("analyst") === "Analyst" && W.roleName("wizard") === "Developer", "role names");

// shared drawings stay verbatim copies of the office-agents source, like the
// other mods (see test/lib.test.mjs for card.js).
const agents = (f) => readFileSync(new URL(`../mods/office-agents/${f}`, import.meta.url), "utf8");
for (const f of ["card.js", "figure.js"]) ok(readFileSync(new URL(`../mods/office-workflows/${f}`, import.meta.url), "utf8") === agents(f), `${f} is a verbatim copy`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
