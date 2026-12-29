import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import * as M from "../mods/office-mascots/lib.js";
import * as Friends from "../mods/office-mascots/friends.js";
import { OfficeLife } from "../mods/office-mascots/office-life.js";
import * as Personality from "../mods/office-mascots/personality.js";
import { GESTURES, moodAction, petAction, plainAction } from "../mods/office-mascots/actions.js";
import { ART } from "../mods/office-mascots/art/assets.js";
import { TASK_BOSS } from "../mods/office-agents/encounter.js";

const source = readFileSync(new URL("../mods/office-mascots/main.js", import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class Mascots", "class Mascots") + "\n({ Mascots, rosterFor });";

test("only pane mascots react to terminal focus; shared bursts queue one sync", () => {
  const { view, shared, Mascots } = harness();
  const before = view.sharedSignature();
  shared.set("office-mascots.terminalFocused", true);
  assert.equal(view.sharedSignature(), before);
  view.spot = "pane";
  view.sig = view.sharedSignature();
  shared.set("office-mascots.terminalFocused", false);
  assert.notEqual(view.sharedSignature(), view.sig);
  const pending = [];
  const cx = { timer: { after: (_, fn) => pending.push(fn) } };
  Mascots.prototype.sync.call(view, cx);
  shared.set("office-mascots.windowShown", false);
  Mascots.prototype.sync.call(view, cx);
  assert.equal(pending.length, 1);
});

function harness(spot = "agents") {
  const images = [], shared = new Map();
  const hosts = { visible: true };
  const S = { SPOTS: ["agents", "pane", "panel"] };
  const element = () => {
    const proxy = new Proxy({}, {
      get: (_obj, key) => key === "when"
        ? (cond, fn) => (cond ? fn(proxy) : proxy)
        : () => proxy,
    });
    return proxy;
  };
  const { Mascots, rosterFor } = vm.runInNewContext(script, {
    View: class {},
    div: element,
    image(path) { images.push(path); return element(); },
    shared: (key) => shared.get(key),
    appWindow: () => hosts,
    setShared: (key, value) => shared.set(key, value),
    props: () => ({ spot }),
    agents: () => hosts.staff ?? [],
    M, ART, Friends, Personality, GESTURES, moodAction, petAction, plainAction, OfficeLife, svg: element,
    settings: () => ({ zoom: 2 }),
    Date: { now: () => hosts.now ?? Date.now() },
    S,
  });
  const view = new Mascots();
  view.spot = "agents";
  view.warm = true;
  view.s = {
    list: [{ kind: "crab", face: "r", clip: "idle" }, { kind: "cat", face: "l", clip: "walk" }],
    garden: true,
    patrol: true,
  };
  // Keep the real render and preload plumbing, but isolate the unrelated visible art.
  for (const method of ["sync", "garden", "areaSpell", "signatureBadge", "mascot",
    "charmEffect", "popEffects", "volleyEffect"]) view[method] = () => [];
  const render = () => {
    images.length = 0;
    view.render({});
    return images.map(p => p.split("/").at(-1));
  };
  return { view, render, shared, hosts, rosterFor, Mascots };
}

test("pointer chooses only the nearest free mascot, respects scale, dead zone and scenes", () => {
  const s = M.stage(300, 0, () => 0, 88, ["crab", "cat"]);
  const [a, b] = s.list;
  const centre = m => ART.species[m.kind].box.x + ART.species[m.kind].box.w / 2;
  a.x = 100 - centre(a); b.x = 140 - centre(b);
  const y = s.h - ART.h + ART.species.crab.box.y + 5;
  const right = M.pointerTarget(s, 115, y, 0);
  assert.equal(right.m, a);
  assert.equal(right.face, "r");
  assert.equal(M.pointerTarget(s, 98, y, 0, right).face, "r");
  assert.equal(M.pointerTarget(s, 93, y, 0, right).face, "l");
  assert.equal(M.pointerTarget(s, 128, y, 0).m, b);
  a.scale = 1.5;
  assert.ok(M.pointerTarget(s, 100, s.h - (ART.h - ART.species.crab.box.y) * 1.5, 0).nearHead);
  for (const state of [{ asleep: true }, { walk: {} }, { held: true }, { warp: {} }, { on: b.kind }]) {
    const saved = { ...a };
    Object.assign(a, state);
    assert.equal(M.pointerTarget(s, 92, y, 0), null);
    Object.assign(a, saved);
  }
  s.signature = {};
  assert.equal(M.pointerTarget(s, 100, y, 0), null);
});

test("head dwell is local, motion postpones it, and clicks and effects-off cancel it", () => {
  const { view, hosts, shared } = harness();
  hosts.now = 0;
  view.s = M.stage(300, 0, () => 0, 88, ["cat"]);
  const m = view.s.list[0], b = ART.species.cat.box;
  const before = JSON.stringify(view.s);
  let pending, redraws = 0;
  const cx = { notify() { redraws++; }, stop_propagation() {}, timer: { after(ms, fn) {
    assert.ok(!pending);
    pending = { at: hosts.now + ms, fn };
    return { cancel() { pending = null; } };
  } } };
  const fire = () => { const t = pending; pending = null; hosts.now = t.at; t.fn(cx); };
  const move = dx => view.watchPointer({ local_position: {
    x: 2 * (m.x + b.x + b.w / 2 + dx), y: 2 * (88 - ART.h + b.y + 4),
  } }, cx);
  move(6); move(7);
  hosts.now = 900; move(0);
  assert.equal(redraws, 1);
  fire();
  assert.equal(view.look.nuzzling, false);
  assert.equal(pending.at, 2400);
  fire();
  assert.ok(view.look.nuzzling);
  fire(); move(6);
  assert.equal(view.look.nuzzling, false);
  assert.equal(pending, null);
  assert.equal(JSON.stringify(view.s), before);
  move(100); move(0);
  shared.set("office.fxOff", true); fire();
  assert.equal(view.look, null);
  shared.set("office.fxOff", false); move(0); fire();
  view.down(m, { position: { x: 0, y: 0 } }, cx);
  assert.equal(view.look, null);
  assert.equal(pending.at, hosts.now + M.HOLD);
});

test("a due patrol waits through dwell and nuzzle without polling, then resumes", () => {
  const { view, hosts } = harness();
  view.spot = null;
  hosts.now = 100;
  view.s = M.stage(400, 0, () => 0, 88, ["cat"]);
  view.s.patrol = true;
  view.socialAt = 0;
  const m = view.s.list[0], b = ART.species.cat.box, x = m.x;
  m.hopAt = 101;
  const cx = { notify() {}, timer: { after(ms, fn) { return { ms, fn, cancel() {} }; } } };
  view.watchPointer({ local_position: {
    x: 2 * (x + b.x + b.w / 2), y: 2 * (88 - ART.h + b.y + 4),
  } }, cx);
  hosts.now = 101;
  view.tickStage(hosts.now);
  assert.equal(view.tryAmbientSignature(hosts.now), false);
  view.schedule(cx);
  assert.ok(view.task.ms >= M.NUZZLE_WAIT, "no immediate retry for overdue patrol");
  hosts.now = 100 + M.NUZZLE_WAIT;
  view.lookTask.fn(cx);
  assert.ok(view.look.nuzzling);
  view.tickStage(hosts.now + 700);
  assert.equal(m.x, x);
  assert.equal(m.walk, null);
  hosts.now += ART.species.cat.clips[GESTURES.nuzzle.clip].ms;
  view.lookTask.fn(cx);
  view.tickStage(view.look.until);
  assert.ok(m.walk, "a parked cursor does not freeze the strip forever");
});

test("a press catches a patrolling mascot where it was drawn, before hold resolves", () => {
  const { view, hosts } = harness();
  hosts.now = 500;
  view.s = M.stage(400, 0, () => 0, 88, ["cat"]);
  view.s.patrol = true;
  const m = view.s.list[0];
  Object.assign(m, { x: 200, walk: { from: 100, t0: 0, ms: 1000 }, hop: "to", hopAt: 1000, clip: "walk" });
  const cx = { notify() {}, stop_propagation() {}, timer: { after() { return { cancel() {} }; } } };
  view.down(m, { position: { x: 300, y: 80 } }, cx);
  assert.equal(m.x, 150);
  assert.equal(view.press.start, 150);
  assert.equal(m.walk, null);
  assert.equal(m.hop, null);
  view.tickStage(1100);
  assert.equal(m.walk, null);
});

test("hover catches a passing walker under the cursor, including a native hop", () => {
  const { view, hosts } = harness();
  hosts.now = 500;
  const s = view.s = M.stage(420, 0, () => 0.5, 180, ["cat", "crab"]);
  s.patrol = true;
  const [m, other] = s.list;
  Object.assign(m, { x: 200, walk: { from: 100, t0: 0, ms: 1000 }, hop: "rise", hopAt: 650,
    lift: 40, hopFrom: 0, clip: "walk" });
  Object.assign(other, { lift: 25, hop: "stand", hopAt: 900 });
  const b = ART.species.cat.box, x = 150 + b.x + b.w / 2, y = s.h - 30 - ART.h + b.y + 4;
  const cx = { notify() {}, stop_propagation() {}, timer: { after(ms, fn) { return { ms, fn, cancel() {} }; } } };
  const hover = dx => view.watchPointer({ local_position: { x: (x + dx) * 2, y: y * 2 } }, cx);
  hover(50);
  assert.ok(!view.look, "ignore its future landing place");
  assert.ok(m.walk);
  hover(0);
  assert.equal(view.look.m, m);
  assert.equal(view.look.caughtLift, 30);
  assert.equal(m.x, 150);
  assert.equal(m.walk, null);
  assert.equal(m.hop, null);
  assert.equal(other.lift, 25, "catching one walker doesn't ground another");
  assert.ok(view.lookValid());
  hosts.now += view.lookTask.ms;
  view.lookTask.fn(cx);
  assert.ok(view.look.nuzzling);
  view.down(m, { position: { x, y } }, cx);
  assert.equal(view.press.lift, 30);
});

test("the moving hit target of a parade can be caught before it gets home", () => {
  const { view, hosts } = harness();
  hosts.now = 0;
  const s = view.s = M.stage(420, 0, () => 0.5, 100, ["crab", "cat", "dragon"]);
  view.friends = Friends.start(s, "train", 0, null, null, () => 0);
  const m = s.list[0], b = ART.species[m.kind].box;
  hosts.now = view.friends.at - 1;
  const actual = m.x + Friends.offsetAt(view.friends, m, hosts.now);
  assert.notEqual(actual, m.x);
  const cx = { notify() {}, timer: { after() { return { cancel() {} }; } } };
  view.watchPointer({ local_position: { x: 2 * (actual + b.x + b.w / 2), y: 2 * (s.h - ART.h + b.y + 4) } }, cx);
  assert.equal(view.friends, null);
  assert.equal(view.look.m, m);
  assert.equal(m.x, actual);
});

test("drop, gaze, nuzzle, poke and pet engage the whole tower; dragging splits at the hand", () => {
  const { view, hosts, render, Mascots } = harness();
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  hosts.now = 100;
  const s = view.s = M.stage(420, 0, () => 0.5, 180, ["crab", "cat", "dragon", "kiro"]);
  const [base, middle, top, bystander] = s.list;
  const cx = { notify() {}, stop_propagation() {}, timer: { after(ms, fn) { return { ms, fn, cancel() {} }; } } };
  const down = m => view.down(m, { position: { x: 0, y: 0 } }, cx);
  for (const m of [middle, top]) {
    down(m);
    view.move({ pressed_button: "left", position: { x: (base.x - m.x) * 2, y: -120 } }, cx);
    view.release(cx);
    assert.equal(view.friends.kind, "stack");
    assert.deepEqual(view.friends.team, M.groupOf(s, m));
  }
  view.tickStage(hosts.now = view.friends.at);
  assert.equal(Friends.pose(view.friends, base).action, "happy");
  assert.equal(Friends.pose(view.friends, top).action, "look");
  while (view.friends) view.tickStage(hosts.now = view.friends.at);
  const team = [base, middle, top];
  const b = ART.species.cat.box;
  view.watchPointer({ local_position: { x: 2 * (middle.x + b.x + b.w / 2 + 5),
    y: 2 * (s.h - middle.lift - ART.h + b.y + 5) } }, cx);
  assert.equal(view.look.m, middle);
  assert.deepEqual(view.look.group, team);
  hosts.now += view.lookTask.ms;
  view.lookTask.fn(cx);
  const paths = render();
  for (const m of team) assert.ok(paths.includes(`${m.kind}-pet-r.webp`));
  down(middle); view.release(cx);
  assert.equal(middle.pokes, 1);
  assert.ok(base.until && top.until);
  assert.equal(base.pokes + top.pokes, 0);
  down(top); hosts.now += M.HOLD; view.hold.fn(cx); view.release(cx);
  assert.ok(team.every(m => m.clip === "pet" && m.social.trust.points === 1));
  assert.equal(bystander.social, undefined);
  assert.deepEqual(M.groupOf(s, top), team);
  down(middle);
  view.move({ pressed_button: "left", position: { x: -90, y: -20 } }, cx);
  assert.equal(middle.held, true);
  assert.equal(middle.on, null);
  assert.equal(top.on, middle.kind);
  assert.equal(base.clip, "idle");
});

test("Little Friends alternates with tricks, yields to clicks and respects hidden windows", () => {
  const { view, hosts, shared } = harness();
  hosts.now = 100;
  view.s = M.stage(420, 0, () => 0, 88, ["crab", "cat", "dragon"]);
  view.socialAt = view.friendCursor = view.socialCursor = 0;
  view.friendTurn = true;
  assert.ok(view.tryAmbientSignature(100));
  assert.equal(view.friends.kind, "hug");
  assert.equal(view.canCelebrate(), false);
  const m = view.friends.team[1], original = m.x;
  hosts.now = (view.friends.at + hosts.now) / 2;
  const dx = Friends.pose(view.friends, m).dx;
  view.down(m, { position: { x: 10, y: 10 } }, { stop_propagation() {}, notify() {}, timer: { after() {} } });
  assert.equal(view.friends, null);
  assert.equal(view.press.start, original + dx / 2);
  view.press = null;
  assert.ok(view.tryAmbientSignature(view.socialAt));
  assert.ok(view.s.signature);
  M.interruptScene(view.s, 20000);
  assert.ok(view.startFriends("yawn", 20000));
  hosts.visible = false;
  view.tickStage(20200);
  assert.equal(view.friends, null);
  hosts.visible = true;
  shared.set("office.fxOff", true);
  assert.equal(view.startFriends("yawn", 20300), false);
});

test("pointer and friendship gestures render through original assets only", () => {
  const { view, hosts, render, Mascots } = harness();
  hosts.now = 100;
  view.s = M.stage(420, 0, () => 0, 88, ["crab", "cat", "dragon"]);
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  const m = view.s.list[0], b = ART.species[m.kind].box;
  const cx = { notify() {}, timer: { after(ms, fn) { return { ms, fn, cancel() {} }; } } };
  view.watchPointer({ local_position: {
    x: 2 * (m.x + b.x + b.w / 2 + 6), y: 2 * (88 - ART.h + b.y + 4),
  } }, cx);
  assert.equal(render().filter(p => p === "crab-idle-r.png").length, 2, "same PNG for body and eye crop");
  hosts.now += view.lookTask.ms;
  view.lookTask.fn(cx);
  assert.ok(render().includes("crab-pet-r.webp"));
  view.clearLook();
  for (const kind of ["hug", "yawn", "flower"]) {
    assert.ok(view.startFriends(kind, hosts.now));
    while (view.friends) {
      const paths = render();
      assert.ok(paths.every(p => !/-(look|nuzzle|hug|yawn)-/.test(p)));
      view.tickStage(hosts.now = view.friends.at);
    }
  }
});

test("the blanket survives the visitor's departure and comes off on wake", () => {
  const { view, hosts, render, Mascots } = harness();
  hosts.now = 100;
  const s = view.s = M.stage(420, 0, () => 0, 88, ["crab", "cat"]);
  const m = s.list[0];
  m.asleep = true; m.wakeAt = 10000; M.play(m, "sleep", 0);
  assert.ok(view.startFriends("blanket", hosts.now));
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  while (view.friends) {
    render();
    hosts.now = view.friends.at;
    view.tickStage(hosts.now);
  }
  render();
  assert.equal(view.blanket.m, m);
  assert.equal(m.wakeAt, 10000);
  M.pet(s, m, 5000);
  render();
  assert.equal(view.blanket, null);
});

test("pet recipes use existing art; completed scenes alone add friendship", () => {
  const { view, hosts, render, Mascots } = harness();
  view.s = M.stage(760, 0, () => 0, 88);
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  hosts.now = 100;
  for (const m of view.s.list) M.pet(view.s, m, hosts.now);
  const paths = render();
  for (const m of view.s.list.filter(m => !M.isPlain(m.kind))) {
    const clip = petAction(m).clip;
    assert.ok(paths.includes(`${m.kind}-${clip}-${m.face}.${clip === "idle" ? "png" : "webp"}`));
    assert.match(view.personalityLabel(m, hosts.now), /shy|affectionate/);
  }
  assert.equal(view.personalityLabel(view.s.list.find(m => M.isPlain(m.kind)), hosts.now), "AI-chan");
  view.s = M.stage(400, 0, () => 0, 88, ["crab", "cat"]);
  const [a, b] = view.s.list;
  assert.ok(view.startFriends("hug", hosts.now));
  hosts.visible = false;
  view.tickStage(200);
  assert.equal(a.social, undefined);
  hosts.visible = true;
  for (let i = 0; i < 2; i++) {
    assert.ok(view.startFriends("hug", hosts.now));
    while (view.friends) view.tickStage(hosts.now = view.friends.at);
  }
  assert.equal(Personality.favorite(a, hosts.now), b.kind);
  assert.match(view.personalityLabel(a, hosts.now), /Best friend: Gemini/);
});

test("V1 polish: sleep peek, interrupted nuzzle '?', restless dangle, drop bounce and best-friend hug", () => {
  const { view, hosts, render, Mascots } = harness();
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  hosts.now = 100;
  const s = view.s = M.stage(420, 0, () => 0, 120, ["crab", "openclaw"]);
  const [crab, claw] = s.list;
  const b = ART.species.crab.box;
  let pending;
  const cx = { notify() {}, stop_propagation() {}, timer: { after(ms, fn) {
    pending = { at: hosts.now + ms, fn };
    return { cancel() { pending = null; } };
  } } };
  const fire = () => { const t = pending; pending = null; hosts.now = t.at; t.fn(cx); };

  // Hovering directly over a sleeper peeks one eye without waking it.
  crab.asleep = true;
  M.play(crab, "sleep", hosts.now);
  view.watchPointer({ local_position: {
    x: 2 * (crab.x + b.x + b.w / 2), y: 2 * (s.h - ART.h + b.y + 6),
  } }, cx);
  assert.ok(view.look?.peeking);
  assert.equal(crab.asleep, true);
  assert.ok(render().includes("crab-sleep-l.webp"));
  fire();
  assert.equal(view.look.peeking, false);
  assert.equal(crab.asleep, true);
  view.clearLook();

  // Interrupting a nuzzle shows a brief puzzled '?' gesture.
  crab.asleep = false;
  M.play(crab, "idle", hosts.now);
  view.watchPointer({ local_position: {
    x: 2 * (crab.x + b.x + b.w / 2), y: 2 * (s.h - ART.h + b.y + 4),
  } }, cx);
  fire();
  assert.ok(view.look.nuzzling);
  view.watchPointer({ local_position: {
    x: 2 * (crab.x + b.x + b.w / 2 + 12), y: 2 * (s.h - ART.h + b.y + b.h - 2),
  } }, cx);
  assert.ok(view.look.puzzled);
  assert.ok(render().includes("crab-ask-r.webp"));
  fire();
  assert.equal(view.look.puzzled, false);
  view.clearLook();

  // Holding in the air gets restless; dropping beside a best friend hugs after landing.
  for (let i = 0; i < 2; i++) Personality.sparred(crab, claw, hosts.now + i);
  assert.match(view.personalityLabel(crab, hosts.now), /Friendly rival: OpenClaw/);
  view.down(crab, { position: { x: 0, y: 0 } }, cx);
  view.move({ pressed_button: "left", position: { x: 16, y: -60 } }, cx);
  assert.equal(crab.held, true);
  fire();
  assert.equal(view.press.restless, true);
  view.release(cx);
  assert.ok(crab.dropLift >= 24);
  assert.ok(view.pendingHug);
  hosts.now = view.pendingHug.at;
  view.tickStage(hosts.now);
  assert.equal(view.friends?.kind, "hug");
  assert.deepEqual(view.friends.team, [crab, claw]);
});

test("plain AI-chan plays all sheet-backed clips without idle fallback", () => {
  const { view, hosts, render, Mascots } = harness();
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  hosts.now = 100;
  const s = view.s = M.stage(420, 0, () => 0.5, 120, ["aichan"]);
  const ai = s.list[0];
  ai.face = "r";
  for (const clip of ["special", "happy", "jiggle", "ask", "wow", "sulk", "pet", "dangle", "land", "sleep"]) {
    M.play(ai, clip, hosts.now);
    const files = render();
    assert.ok(files.includes(`aichan-${clip}-r.webp`), `${clip}: draws its own sheet`);
    assert.ok(!files.includes("aichan-idle-r.png"), `${clip}: no idle fallback`);
  }
  M.pet(s, ai, hosts.now);
  assert.equal(petAction(ai), plainAction("aichan", "pet"));
});

test("Office Life: dashboard reacts once, yields to a press and never fakes friendship", () => {
  const { view, hosts, shared, render, Mascots } = harness();
  view.officeLife = new OfficeLife();
  view.s = M.stage(320, 0, () => 0.5, 320, ["crab", "cat"]);
  view.mascot = Mascots.prototype.mascot;
  view.warm = false;
  view.socialAt = 0;
  hosts.now = 100;
  hosts.staff = [{ address: "one", status: "working" }, { address: "two", status: "working" }];
  view.tickStage(hosts.now);
  assert.ok(view.tryAmbientSignature(hosts.now));
  assert.equal(view.friends.kind, "team");
  while (view.friends) {
    assert.ok(render().every(path => !/laptop|typing/.test(path)));
    view.tickStage(hosts.now = view.friends.at);
  }
  assert.ok(view.s.list.every(m => !m.social));
  const sig = view.sharedSignature();
  hosts.staff[0].status = "blocked";
  assert.notEqual(view.sharedSignature(), sig);
  view.tickStage(++hosts.now);
  assert.ok(view.tryAmbientSignature(hosts.now));
  assert.equal(view.friends.kind, "waiting");
  view.tickStage(hosts.now = view.friends.at);
  render();
  const m = view.friends.team[0];
  view.down(m, { position: { x: 10, y: 10 } }, { stop_propagation() {}, notify() {}, timer: { after() {} } });
  assert.equal(view.friends, null);
  assert.equal(view.press.m, m);
  view.press = null;
  assert.equal(view.tryAmbientSignature(view.socialAt), false);
  shared.set("office.fxOff", true);
  view.tickStage(++hosts.now);
  assert.equal(view.officeLife.visible, false);
  assert.equal(view.tryAmbientSignature(view.socialAt), false);
});

test("warmup renders only local mascots' likely first clips in their current facing", () => {
  const { view, render, shared } = harness();
  assert.deepEqual(render(), [
    "crab-walk-r.webp", "crab-special-r.webp", "crab-happy-r.webp",
    "cat-special-l.webp", "cat-happy-l.webp",
  ], "preload by default");
  shared.set("office.fxOff", true);
  assert.deepEqual(render(), [], "no preload when effects are off");
  shared.set("office.fxOff", false);
  assert.deepEqual(render(), [
    "crab-walk-r.webp", "crab-special-r.webp", "crab-happy-r.webp",
    "cat-special-l.webp", "cat-happy-l.webp",
  ]);
  view.s.list[0].face = "l";
  assert.equal(render()[0], "crab-walk-l.webp");
});

test("no image warmup on a hidden, effects-off, empty or non-warming stage", () => {
  const { view, render, shared, hosts } = harness();
  hosts.visible = false;
  assert.deepEqual(render(), []);
  hosts.visible = true;
  shared.set("office-mascots.windowShown", false);
  assert.deepEqual(render(), []);
  shared.delete("office-mascots.windowShown");
  shared.set("office.fxOff", true);
  assert.deepEqual(render(), []);
  shared.set("office.fxOff", false);
  view.warm = false;
  assert.deepEqual(render(), []);
  view.warm = true;
  view.s.list = [];
  assert.deepEqual(render(), []);
});


test("opening the panel redistributes a crowded terminal within the roster limits without old copies", () => {
  const { Mascots, shared, rosterFor } = harness("pane");
  const launcher = new Mascots();
  shared.set("office-mascots.roster", JSON.stringify(Object.fromEntries(M.KINDS.map(k => [k, "pane"]))));
  launcher.publish(["agents", "pane"]);
  assert.ok(rosterFor("pane").length >= 5 && rosterFor("pane").length <= M.MAX_RESIDENTS);
  const pane = new Mascots();
  pane.spot = "pane";
  pane.s = M.stage(600, Date.now(), Math.random, M.STRIP_H, rosterFor("pane"));
  pane.s.panePipe = pane.s.unified = true;
  const spots = ["agents", "pane", "panel"];
  launcher.publish(spots);
  pane.react();
  assert.ok(spots.every(s => rosterFor(s).length >= 2 && rosterFor(s).length <= M.MAX_RESIDENTS));
  assert.equal(new Set(spots.flatMap(s => rosterFor(s))).size, M.KINDS.length);
  assert.deepEqual(pane.s.list.map(m => m.kind), [...rosterFor("pane")]);
  pane.s.list.length = 2;
  assert.equal(M.sendToSpot(pane.s, "agents", 1, Date.now()), false, "two residents stay");
  assert.equal(M.sendToSpot(pane.s, "agents", 1, Date.now(), Math.random, { force: true }), false, "manual travel also respects the minimum");
});

test("a simultaneous arrival that would crowd the hub returns to its original window", () => {
  const { Mascots, shared, rosterFor } = harness();
  const view = new Mascots(), now = Date.now();
  shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
  shared.set("office-mascots.roster", JSON.stringify(Object.fromEntries(M.KINDS.map((k, i) => [k, i < 3 ? "agents" : i < 3 + M.MAX_RESIDENTS ? "pane" : "panel"]))));
  view.spot = "agents";
  view.s = M.stage(290, now, () => 0.5, 320, rosterFor("agents").slice(1));
  view.s.warpPipes = true;
  view.s.departures.push({ kind: M.KINDS[0], toSpot: "pane" });
  view.schedule({ timer: { after() { return { cancel() {} }; } } });
  assert.equal(view.s.list.length, 3);
  assert.equal(rosterFor("pane").length, M.MAX_RESIDENTS);
  assert.ok(!shared.get("office-mascots.transit.pane"));
});

test("sidebar climber visits the Office Agent skyline and returns to the same roster", () => {
  const { Mascots, shared } = harness();
  const view = new Mascots();
  view.spot = "agents";
  let now = Date.now();
  const s = view.s = M.stage(290, now, () => 0.5, 320, ["cat", "crab"]);
  s.spot = view.spot;
  s.bounce = s.warpPipes = true;
  M.openGarden(s, now);
  const cx = { timer: { after() { return { cancel() {} }; } } };
  for (let i = 0; i < 50 && !s.list.some(m => m.hop === "wall"); i++) {
    now = M.nextAt(s, now);
    M.tick(s, now, () => 0.5);
  }
  const guest = s.list.find(m => m.hop === "wall");
  assert.ok(guest);
  view.schedule(cx);
  const visit = shared.get("office-mascots.wallVisit");
  assert.equal(visit.kind, guest.kind);
  assert.equal(visit.until, guest.hopAt);
  M.tick(s, visit.until, () => 0.5);
  view.schedule(cx);
  assert.equal(shared.get("office-mascots.wallVisit"), null);
  assert.equal(guest.hop, "return");
  const top = M.gardenLayout(s).shelves.at(-1);
  assert.ok(guest.lift > top.h);
  M.tick(s, guest.hopAt, () => 0.5);
  assert.equal(guest.hop, "fall");
  assert.equal(guest.lift, top.h, "first landing is the walkway, not the ground");
  assert.equal(s.list.length, 2);
});

test("an old saved roster keeps its assignments and adds Copilot to the sidebar", () => {
  const { shared, rosterFor } = harness();
  shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
  shared.set("office-mascots.roster", JSON.stringify({ crab: "panel", kiro: "pane" }));
  assert.ok(rosterFor("panel").includes("crab"));
  assert.ok(rosterFor("pane").includes("kiro"));
  assert.ok(rosterFor("agents").includes("copilot"));
  assert.ok(!rosterFor("pane").includes("copilot"));
  shared.set("office-mascots.activeSpots", JSON.stringify(["pane"]));
  assert.ok(rosterFor("pane").includes("copilot"));
});

test("quiet stages finish explicit actions; task updates never wake mascot stages", () => {
  for (const spot of ["agents", "pane", "panel", null]) {
    const { Mascots, shared } = harness(spot);
    shared.set("office.fxOff", true);
    shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
    shared.set("office-mascots.roster", JSON.stringify({ crab: spot, cat: spot }));
    shared.set(TASK_BOSS, JSON.stringify({ id: "current", phase: "working", hp: 100 }));
    const view = new Mascots(), now = Date.now();
    const timers = [];
    const cx = { notify() {}, spawn() {}, timer: { after(ms, fn) {
      const handle = { ms, fn, cancel() { this.canceled = true; } };
      timers.push(handle);
      return handle;
    } } };
    view.init({}, cx);
    M.resize(view.s, 400, M.STRIP_H, now);
    view.tickStage(now + 300_000);
    view.schedule(cx);
    const tug = spot === "pane";
    assert.equal(timers.length, tug ? 1 : 0, "no idle wakeup or warm timer: " + spot);
    assert.ok(view.s.list.every(m => m.clip === (tug ? "walk" : "idle")));
    const m = view.s.list[0];
    view.poke(m, now);
    view.schedule(cx);
    assert.ok(m.until && view.task, "a click plays one reaction");
    view.tickStage(m.until);
    view.schedule(cx);
    assert.equal(m.clip, "idle");
    if (!tug) assert.equal(view.task, null);

    // Exercise the actual cross-window preference listener, including the
    // standalone desk, which has no spot or task subscription of its own.
    const sync = () => {
      view.sync(cx);
      const pending = timers.at(-1);
      assert.equal(pending.ms, 0);
      pending.fn(cx);
    };
    shared.set("office.fxOff", false);
    sync();
    assert.ok(view.task, "effects on wakes the stage: " + spot);
    const active = view.task;
    const count = timers.length;
    for (const phase of ["waiting", "done"]) {
      shared.set(TASK_BOSS, JSON.stringify({ id: "current", phase, hp: phase === "done" ? 0 : 100 }));
      view.sync(cx);
      assert.equal(timers.length, count);
      assert.equal(view.task, active);
    }
    shared.set("office.fxOff", true);
    sync();
  }
});

test("pixel effects off keeps the pane as a local lineup with no shared writes", () => {
  const { Mascots, shared } = harness("pane");
  shared.set("office.fxOff", true);
  shared.set("office-mascots.activeSpots", JSON.stringify(["agents", "pane", "panel"]));
  shared.set("office-mascots.roster", JSON.stringify({ crab: "agents", cat: "agents" }));
  const before = JSON.stringify([...shared]);
  const timers = [];
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after(ms, fn) {
    const handle = { ms, fn, cancel() {} };
    timers.push(handle);
    return handle;
  } } };
  const sync = () => {
    view.sync(cx);
    const pending = timers.at(-1);
    assert.equal(pending.ms, 0);
    pending.fn(cx);
  };
  const view = new Mascots();
  view.init({}, cx);
  M.resize(view.s, 600, M.STRIP_H, Date.now());
  view.schedule(cx);
  const ground = view.s.list.map((m) => m.x + ART.species[m.kind].box.x);
  assert.deepEqual(view.s.list.map((m) => m.kind).sort(), [...M.KINDS].sort());
  assert.ok(view.s.list.every((m) => !m.on && m.lift === 0 && m.clip === "idle"), "all free and idle");
  assert.ok(ground.every((x, i) => i === 0 || x > ground[i - 1]), "lined up left to right");
  assert.equal(view.s.list[0].kind, "aichan", "AI-chan stands on the left");
  assert.equal(JSON.stringify([...shared]), before, "cold start writes no shared state");
  const dragged = view.s.list[1], startX = dragged.x;
  view.down(dragged, { position: { x: 0, y: 0 } }, cx);
  view.move({ pressed_button: "left", position: { x: 200, y: 200 } }, cx);
  assert.ok(dragged.x > startX && dragged.x <= startX + 16.01, "off drag nudges right only a little");
  assert.ok(!dragged.held && dragged.lift === 0 && dragged.clip === "idle", "off drag keeps it grounded");
  view.release(cx);
  assert.equal(dragged.lift, 0);
  assert.equal(JSON.stringify([...shared]), before, "drag writes no shared state");
  const m = view.s.list[0];
  view.poke(m, Date.now());
  view.schedule(cx);
  assert.ok(m.until && view.task, "a click still plays one reaction locally");
  assert.equal(JSON.stringify([...shared]), before, "interactions write no shared state");
  const row = view.s.list.map((x) => x.x);
  view.s.pullAt = Date.now() - 1;
  assert.ok(view.tickStage(Date.now()) && view.s.list.every((x) => x.walk && x.clip === "walk"),
    "AI-chan tugs the whole row a short step");
  assert.ok(view.s.list.every((x, i) => Math.abs((x.x - row[i]) - (view.s.list[0].x - row[0])) < 0.01),
    "the tug moves the row in step");
  assert.deepEqual(Array.from(view.s.list[0].leash), view.s.list.slice(1).map((x) => x.kind),
    "the tug links the row on AI-chan's leash");
  assert.equal(JSON.stringify([...shared]), before, "the tug writes no shared state");

  shared.set("office.fxOff", false);
  sync();
  assert.equal(view.off, false);
  assert.ok(view.task, "effects on resumes ambient motion");
  assert.ok(view.s.list.length < M.KINDS.length, "effects on returns to the shared roster");
  shared.set("office.fxOff", true);
  const off = JSON.stringify([...shared]);
  sync();
  assert.equal(view.off, true);
  assert.deepEqual(view.s.list.map((m) => m.kind).sort(), [...M.KINDS].sort());
  assert.equal(view.s.list[0].kind, "aichan", "AI-chan is back on the left");
  assert.ok(view.s.list.every((m) => !m.on && m.lift === 0 && m.clip === "idle"), "effects off lines up everyone again");
  assert.equal(JSON.stringify([...shared]), off, "going off writes no shared state");
});

test("AI-chan's leash draws chain links between its wrapper and followers", () => {
  const element = () => {
    const node = { props: {}, kids: [] };
    const api = new Proxy(node, {
      get: (target, key) => {
        if (key === "when") return (cond, fn) => (cond ? fn(api) : api);
        if (key === "props" || key === "kids") return target[key];
        return (...args) => {
          if (["id", "left", "top", "w", "h"].includes(key)) target.props[key] = args[0];
          if (key === "child") target.kids.push(args[0]);
          if (key === "children") target.kids.push(...args[0]);
          return api;
        };
      },
    });
    return api;
  };
  const { Mascots } = vm.runInNewContext(script, {
    View: class {}, div: element, image: element, svg: element, M, ART,
  });
  const T0 = 1000;
  const s = M.stage(500, T0, () => 0.5, M.STAGE_H, ["crab", "cat", "aichan"]);
  const [crab, cat, lead] = s.list;
  lead.x = 300 - ART.species.aichan.box.x;
  cat.x = 250 - ART.species.cat.box.x;
  crab.x = 210 - ART.species.crab.box.x;
  lead.walk = { from: lead.x - 50, t0: T0, ms: 1000 };
  cat.walk = { from: cat.x - 50, t0: T0, ms: 1000 };
  crab.walk = { from: crab.x - 50, t0: T0, ms: 1000 };
  lead.leash = ["cat", "crab"];
  const view = new Mascots();
  view.s = s;
  const chains = view.leash(lead);
  assert.deepEqual(Array.from(chains, (c) => c.props.id), ["leash-aichan-0", "leash-aichan-1"]);
  assert.deepEqual(Array.from(chains, (c) => [c.props.left, c.props.top, c.props.w]), [[-13, 39, 26], [-51, 39, 14]]);
  assert.ok(Array.from(chains).every((c) => c.kids.length >= 3));
  lead.walk = cat.walk = crab.walk = null;
  lead.clip = cat.clip = crab.clip = "idle";
  assert.deepEqual(Array.from(view.leash(lead), (c) => c.props.id), ["leash-aichan-0", "leash-aichan-1"],
    "the chain stays drawn while they rest");
  cat.walk = { from: cat.x, t0: T0, ms: 1000 };
  assert.equal(view.leash(lead).length, 0, "a follower walking on its own drops the chains");
});

test("V1 extensions: rapid pointer shake triggers dizzy, slow leave takes a curious step, and drag tracks lean/dizzy", () => {
  const { Mascots } = harness(null);
  const view = new Mascots();
  view.spot = null;
  const timers = [];
  const cx = { notify() {}, stop_propagation() {}, spawn() {}, timer: { after(ms, fn) {
    const handle = { ms, fn, cancel() { this.canceled = true; } };
    timers.push(handle);
    return handle;
  } } };
  const now = Date.now();
  view.s = M.stage(400, now, () => 0.5, M.STRIP_H, ["cat"]);
  const [cat] = view.s.list;
  const b = ART.species.cat.box;
  const mid = cat.x + b.x + b.w / 2;
  const headY = M.floorHeight(view.s) - M.frameH("cat") + b.y + 4;

  // Hover and shake left-right 5 times across the mascot (harness zoom is 2)
  view.watchPointer({ local_position: { x: 2 * mid, y: 2 * headY } }, cx);
  assert.ok(view.look && !view.look.dizzy);
  for (const offset of [-10, 10, -10, 10, -10]) {
    view.watchPointer({ local_position: { x: 2 * (mid + offset), y: 2 * headY } }, cx);
  }
  assert.equal(view.look.dizzy, true, "rapid pointer reversals make mascot dizzy");
  const dizzyTimer = timers.find(t => !t.canceled && t.ms === M.DIZZY_MS);
  assert.ok(dizzyTimer, "dizzy timer scheduled");
  dizzyTimer.fn(cx);
  assert.equal(view.look.dizzy, false, "dizzy clears after DIZZY_MS");

  // Slow cursor departure triggers a bounded curious step
  const beforeX = cat.x;
  view.watchPointer({ local_position: { x: 2 * (mid + b.w / 2 + 10), y: 2 * headY } }, cx);
  view.watchPointer({ local_position: { x: 2 * (mid + b.w / 2 + 32), y: 2 * headY } }, cx);
  assert.equal(view.look, null);
  assert.ok(cat.walk && cat.x > beforeX, "slow departure triggers curiousStep toward exit");
  M.stopForPress(view.s, cat, Date.now());

  // Dragging tracks lean direction and vigorous shaking sets dizzy
  view.down(cat, { position: { x: 2 * mid, y: 2 * headY } }, cx);
  view.move({ pressed_button: "left", position: { x: 2 * (mid + 12), y: 2 * (headY - 8) } }, cx);
  assert.equal(view.press.lean, 1);
  assert.equal(view.press.dizzy, false);
  for (const dx of [-12, 12, -12, 12, -12]) {
    view.move({ pressed_button: "left", position: { x: 2 * (mid + dx), y: 2 * (headY - 8) } }, cx);
  }
  assert.equal(view.press.dizzy, true, "shaking while dragging makes mascot dizzy");
  view.release(cx);
});
