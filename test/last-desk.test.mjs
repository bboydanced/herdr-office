import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { resolveDesk } from "../mods/office-agents/last-desk.js";

const source = readFileSync(new URL("../mods/office-agents/main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "").replace("export default class Office", "class Office") + "\nOffice";

function fixture(width = 300, glass = false) {
  const desks = ["A", "B", "C"].map(id => ({ pane: "p" + id, terminal: "t" + id, space: "s" + id, tab: "c" + id }));
  const model = {
    ps: desks.map(d => ({ pane: d.pane, terminal: d.terminal, tab: d.tab })),
    live: desks.map(d => ({ ...d, address: d.terminal })),
    terms: desks.map((d, i) => ({ address: d.terminal, state: "live", created_ms: i + 100, pid: 42, program: { key: "claude", agent: true } })),
    sp: desks.map(d => ({ id: d.space, name: d.space, tabs: [{ id: d.tab, name: d.tab }] })),
    machines: [{ name: "remote", layout: "ready" }],
  };
  const calls = [], sidebar = { id: "sidebar", size: { px: width } }, win = { visible: true, active: true };
  let focus = null, button, labels;
  function element() {
    const state = {};
    const el = new Proxy(state, { get(t, k) {
      if (k === "when") return (yes, fn) => yes ? fn(el) : el;
      if (k === "map") return fn => fn(el);
      return value => {
        if (k === "id" && value === "sidebar-back-desk") button = state;
        if (k === "child" && typeof value === "string") labels.push(value);
        state[k] = value; return el;
      };
    }});
    return el;
  }
  const empty = () => [], ignore = () => {}, controls = () => el => el;
  const orders = [];
  const Office = vm.runInNewContext(source, {
    View: class {}, STAFF_CAP: 4, appHome: () => "", resolveDesk, focused: () => focus,
    props: () => ({ aurora: glass }), appWindow: () => win, layout: () => sidebar, theme: () => ({}),
    panelGlass: () => ({ sidebar: { text: {} }, rule: "", reflect: controls }), backings: () => ({}),
    spaces: () => model.sp, panes: () => model.ps, terminals: () => model.terms,
    agents: () => model.live, machines: () => model.machines, run: (cmd, args) => calls.push([cmd, args.pane]),
    v_flex: element, h_flex: element, div: element, officeIcon: element, shared: ignore,
    findBosses: () => ({}), deskJobs: () => new Map(), uniqueFaces: s => s, setAgentOrder: order => orders.push([...order]),
    tabDesks: () => new Map(), officePlan: empty, planGroups: empty, glassControls: () => controls,
    tally: () => ({ working: 0, blocked: 0 }), withAlpha: x => x,
  });
  const office = new Office();
  Object.assign(office, { jobs: {}, groupFolds: { apply: empty }, groups: empty,
    syncEffects: ignore, shareBosses: ignore, bosses: () => ({}), shareTaskBoss: ignore,
    team: () => ({ staff: new Map(), bosses: new Map() }), shareFaces: ignore, wall: element,
  });
  function draw(next = focus) { focus = next; button = null; labels = []; office.render({}); return button; }
  return { office, orders, draw, desks, model, calls, win, sidebar, setFocus: f => { focus = f; }, labels: () => labels };
}

test("fresh equivalent host snapshots reuse the desk model, not stale status or labels", () => {
  const { office, model } = fixture();
  const draw = () => office.deskModel({}, ...structuredClone([model.sp, model.ps, model.live, model.terms]));
  const first = draw();
  assert.equal(draw(), first);
  model.live[0].status = "blocked";
  const blocked = draw();
  assert.notEqual(blocked, first);
  assert.equal(blocked.list[0].status, "blocked");
  model.terms[0].labels = { "office.task": "review" };
  const labelled = draw();
  assert.notEqual(labelled, blocked);
  model.terms[0].labels["office.task"] = "fix";
  const changed = draw();
  assert.notEqual(changed, labelled);
  model.sp[0].tabs[0].settled = true;
  const settled = draw();
  assert.notEqual(settled, changed);
  model.ps.reverse();
  assert.notEqual(draw(), settled);
});

test("role cache ignores status but tracks seating, jobs and boss changes", () => {
  const { office, model, orders } = fixture();
  const [a, b] = model.live;
  const desks = new Map([[a.tab, [{ agent: a }]]]);
  const roles = (bosses = []) => office.deskRoles(model.sp, model.ps, model.live, desks, bosses);
  const first = roles();
  a.status = "blocked";
  assert.equal(roles(), first);
  desks.set(a.tab, [{ agent: b }]);
  const moved = roles();
  assert.notEqual(moved, first);
  office.jobs = { main: "developer" };
  assert.notEqual(roles(), moved);
  assert.equal(roles([a.address]).get(a.address), "manager");
  office.publishOrder([a, b]);
  office.publishOrder([a, { standIn: true }, b]);
  office.publishOrder([b, a]);
  office.publishOrder([]);
  assert.deepEqual(orders, [[a.address, b.address], [b.address, a.address], []]);
});

test("sidebar Back switches to an exact live pane across Spaces, never to a peek or a Files pane", () => {
  for (const [width, glass] of [[44, false], [160, false], [300, true]]) {
    const h = fixture(width, glass), [a,b,c] = h.desks;
    assert.equal(h.draw(a), null);
    const back = h.draw(b);
    assert.match(back.accessibility_label, /sA › cA/);
    assert.equal(h.labels().includes("Back to last desk"), width >= 160);
    // Overlay/Inspect, swapped-agent preview and mod pane cannot replace a desk.
    for (const f of [null, { ...c, pane: null }, { ...c, shown: "tB" }, { ...c, terminal: null }]) {
      assert.equal(h.draw(f).disabled, true);
      back.on_click(); // stale former action while an overlay owns the terminal
    }
    assert.deepEqual(h.calls, []);
    h.draw(b).on_click();
    assert.deepEqual(h.calls, [["pane.focus", a.pane]]);
    // An unsuccessful dispatch isn't history: the host must actually select A.
    assert.match(h.draw(b).tooltip, /sA › cA/);
    const toB = h.draw(a);
    assert.match(toB.tooltip, /sB › cB/);
    toB.on_click();
    assert.deepEqual(h.calls, [["pane.focus", a.pane], ["pane.focus", b.pane]]);
  }
});

test("old controls fail closed on either stale endpoint, offline machines, or an inactive view", () => {
  const changes = [
    h => h.model.ps.shift(), h => { h.model.ps[0].terminal = "replacement"; },
    h => { h.model.terms[0].created_ms++; }, h => { h.model.terms[0].state = "dead"; },
    h => { h.model.terms[1].pid++; }, h => h.model.terms.splice(0,1),
    h => h.model.live.push({ ...h.model.live[0] }), h => h.model.ps.push({ ...h.model.ps[0], pane: "other" }),
    h => { h.model.live[0].standIn = true; }, h => { h.model.terms[0].program.shell = true; },
    h => { h.model.sp[0].tabs = []; }, h => { h.model.machines[0].layout = "loading"; },
    h => { h.setFocus(h.desks[2]); }, h => { h.win.active = false; }, h => { h.sidebar.hidden = true; },
  ];
  for (const change of changes) {
    const h = fixture(), [a,b] = h.desks;
    h.model.sp[0].machine = "remote";
    h.draw(a);
    const click = h.draw(b).on_click;
    change(h); click();
    assert.deepEqual(h.calls, [], String(change));
  }
  const first = fixture(), second = fixture();
  first.draw(first.desks[0]); first.draw(first.desks[1]);
  assert.equal(second.draw(second.desks[2]), null);
});
