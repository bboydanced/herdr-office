// The shared Boss/Swarm Needs You entry points. No real terminals or sends.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parsePrompt, screenLines } from "../mods/office-agents/prompts.js";

const source = readFileSync(new URL("../mods/office-agents/approval.js", import.meta.url), "utf8")
  .replace(/^import .*;$/gm, "").replace("export class Approval", "class Approval") + "\nApproval";

function fixture() {
  const terminals = ["A", "B"].map((address, pid) => ({ address, created_ms: 100, pid: pid + 1, state: "live", status: "blocked" }));
  const H = { terminals, screen: "What title?", sent: [], blurs: 0 };
  const hooks = {}, buttons = new Map(), jobs = [];
  let text = "";
  const cx = { notify() {}, spawn(fn) { jobs.push(fn); }, timer: { after() {} } };
  const input = { value: () => text, set_value(v) { text = v; }, on(name, fn) { hooks[name] = fn; },
    blur() { H.blurs++; hooks.blur({}, cx); } };
  function node() {
    let id;
    const el = new Proxy({}, { get(_, prop) {
      if (prop === "when") return (truthy, fn) => truthy ? fn(el) : el;
      if (prop === "id") return value => { id = value; return el; };
      if (prop === "on_click") return fn => { buttons.set(id, () => fn({}, cx)); return el; };
      return () => el;
    } });
    return el;
  }
  const Approval = vm.runInNewContext(source, {
    parsePrompt, screenLines, InputState: { new: () => input }, Input: { new: node },
    h_flex: node, v_flex: node, div: node, officeIcon: node, terminals: () => terminals,
    hc: async args => {
      if (args[0] === "read") return H.onRead ? H.onRead() : { code: 0, stdout: JSON.stringify({ text: H.screen }) };
      H.sent.push([...args]); return H.onSend ? H.onSend() : { code: 0 };
    },
  });
  const card = new Approval();
  const select = address => card.select(address ? [address] : [], a => a);
  const poll = async () => { card.poll(cx); while (jobs.length) await jobs.shift()(cx); };
  const press = () => {
    buttons.clear();
    card.body({ accent: "#abcdef", fg: "#ffffff" });
    return buttons.get("ask-send");
  };
  return { H, card, select, poll, press, input, cx, jobs,
    type(v) { input.set_value(v); hooks.change({}, cx); }, focus() { hooks.focus({}, cx); }, enter() { hooks.submit({}, cx); } };
}

test("A repaint or failed read keeps the draft; a changed question needs explicit reuse and send", async () => {
  const { H, select, poll, press, type, input, focus, enter, jobs, cx } = fixture();
  select("A"); await poll(); focus(); type("my title");
  const stale = press();
  H.screen = "Changed question?"; await poll();
  assert.equal(input.value(), "my title");
  assert.equal(H.blurs, 0);
  stale(); enter(); assert.equal(jobs.length, 0);
  H.onRead = () => ({ code: 1 }); await poll(); assert.equal(press(), undefined);
  H.onRead = null; await poll();
  const reuse = press(); reuse(); reuse(); assert.equal(jobs.length, 0);
  assert.deepEqual(H.sent, []);
  press()(); await jobs.shift()(cx);
  assert.deepEqual(H.sent, [["send", "A", "--force", "--", "my title"]]);
  assert.equal(input.value(), "");
});

test("A late send does not clear a later edit, even if the text returns to its original value", async () => {
  const { H, select, poll, press, type, input, focus, jobs, cx } = fixture();
  select("A"); await poll(); focus(); type("original");
  H.onSend = () => { type("edited"); type("original"); return { code: 0 }; };
  press()(); await jobs.shift()(cx);
  assert.equal(H.sent.length, 1);
  assert.equal(input.value(), "original");
  assert.equal(H.blurs, 0);
});

test("Drafts are isolated across navigation and address reuse; stale UI never dispatches", async () => {
  const { H, select, poll, press, type, input, jobs, cx } = fixture();
  select("A"); await poll(); type("for A");
  const a = press();
  select("B"); await poll(); assert.equal(input.value(), ""); type("for B");
  a(); assert.equal(jobs.length, 0);
  select("A"); await poll(); assert.equal(input.value(), "for A");
  H.onSend = () => { select("B"); return { code: 0 }; };
  press()(); await jobs.shift()(cx);
  assert.equal(input.value(), "for B");
  select("A"); await poll(); assert.equal(input.value(), "");
  type("for old session");
  press()(); H.terminals[0].created_ms++; await jobs.shift()(cx);
  assert.deepEqual(H.sent.map(s => s.at(-1)), ["for A"]);
  assert.equal(input.value(), "", "replacement process at the same address never sees the draft");
});

test("No inherited draft for an ambiguous or address-only terminal; errors never send", async () => {
  const { H, select, poll, type, press, input } = fixture();
  delete H.terminals[0].created_ms; delete H.terminals[0].pid;
  select("A"); await poll(); type("private");
  select(null); select("A"); await poll(); assert.equal(input.value(), "");
  type("still private");
  H.terminals.push({ ...H.terminals[0] }); await poll();
  assert.equal(press(), undefined);
  assert.equal(input.value(), "");
  assert.deepEqual(H.sent, []);
});

test("A matching menu tail cannot mask changed context; a resumed session needs a new decision", async () => {
  const { H, select, poll, type, press, input, enter, jobs } = fixture();
  const tail = "\ncontext 1\ncontext 2\nProceed?\n1. Yes\n2. No";
  H.screen = "Project A" + tail;
  select("A"); await poll(); type("old project");
  H.screen = "Project B" + tail; await poll(); enter();
  assert.equal(jobs.length, 0, "same parsed menu is not proof the prompt is unchanged");
  press()(); // rebind, not send
  H.terminals[0].status = "working"; await poll();
  H.terminals[0].status = "blocked"; await poll(); enter();
  assert.equal(jobs.length, 0, "do not inherit a decision across an observed non-waiting interval");
  assert.equal(input.value(), "old project");
  assert.deepEqual(H.sent, []);
});
