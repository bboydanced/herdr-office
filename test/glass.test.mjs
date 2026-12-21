import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-agents/glass.js", import.meta.url), "utf8")
  .replace(/^import .*;$/gm, "").replaceAll("export function", "function");
function mockDiv() {
  const el = {};
  for (const key of ["absolute", "top", "left", "right", "bottom", "h", "w", "rounded", "bg"])
    el[key] = () => el;
  return el;
}
function controls(style, zoom, view) {
  return vm.runInNewContext(`${source}\nglassControls`, {
    div: mockDiv, PathBuilder: {}, Background: {},
    layoutOptions: () => ({ office_style: style }), settings: () => ({ zoom }),
  })(view);
}
test("glass inputs follow keyboard focus even when the previous blur arrives late", () => {
  const { watchFields, panelGlass } = vm.runInNewContext(`${source}\n({watchFields, panelGlass})`, {
    layoutOptions: () => ({ office_style: "glass" }), settings: () => ({ zoom: 1 }),
  });
  const input = () => ({ on(name, fn) { this[name] = fn; } });
  const a = input(), b = input(), view = {}, cx = { notify() {} };
  watchFields(view, a, b);
  const glass = panelGlass(view);
  const ring = state => glass.field({ rounded() { return this; }, border() { return this; },
    border_color(color) { this.color = color; return this; }, bg() { return this; }, hover() { return this; } }, state).color;
  a.focus(null, cx);
  assert.equal(ring(a), glass.focus);
  b.focus(null, cx);
  a.blur(null, cx);
  assert.equal(ring(a), glass.edge);
  assert.equal(ring(b), glass.focus);
  b.blur(null, cx);
  assert.equal(ring(b), glass.edge);
});

function row() {
  return {
    relative() { return this; }, overflow_hidden() { return this; }, active() { return this; }, child() { return this; },
    on_mouse_move(fn) { this.move = fn; return this; }, on_hover(fn) { this.hover = fn; return this; },
    when() { return this; },
  };
}

test("sidebar glint tracks zoom, preserves drag and hover, and clears only its own row", () => {
  for (const zoom of [1, 1.5, 2]) {
    const view = {}, reflect = controls("glass", zoom, view);
    let renders = 0, drags = 0;
    const events = [], cx = { notify: () => renders++ };
    const first = reflect("room", { hover: over => events.push(over), move: e => { if (e.pressed_button) drags++; } })(row());
    const second = reflect("new")(row());
    const e = { bounds: { width: 240 * zoom }, local_position: { x: 60 * zoom } };
    first.hover(true, cx);
    first.move(e, cx);
    first.move(e, cx);
    first.move({ ...e, pressed_button: "left", local_position: { x: 1 } }, cx);
    assert.equal(drags, 1);
    assert.equal(view.glint.x, 60);
    assert.equal(renders, 1);
    second.move({ ...e, bounds: { width: 26 * zoom } }, cx);
    first.hover(false, cx);
    assert.deepEqual(events, [true, false]);
    assert.equal(view.glint.id, "new");
    assert.ok(view.glint.x < 26);
    second.hover(false, cx);
    assert.equal(view.glint, null);
  }
});

test("overlay windows fall back to the saved Office style", () => {
  const run = style => vm.runInNewContext(`${source}\npanelGlass`, {
    div: mockDiv, PathBuilder: {}, Background: {},
    layoutOptions: () => ({}), shared: () => "office",
    settings: () => ({ zoom: 1, layouts: { office: { office_style: style } } }),
  })({ glint: null });
  assert.ok(run("glass"));
});

test("deskPanelStyle matches the Office panel glass tint and disables on non-glass", () => {
  const run = (opts, saved) => structuredClone(vm.runInNewContext(`${source}\ndeskPanelStyle`, {
    div: mockDiv, PathBuilder: {}, Background: {},
    layoutOptions: () => opts, shared: () => "office",
    settings: () => ({ zoom: 1, layouts: { office: saved } }),
  })());
  assert.deepEqual(run({ office_style: "glass" }, {}), {
    background: { gradient: ["#242033e6", "#12101cf0"], angle: 155 },
    radius: 18,
    shadow: "lg",
    border: { width: 1, color: "#ffffff36" },
  });
  assert.deepEqual(run({ office_style: "glass", glass_tint: "light" }, {}).background,
    { gradient: ["#262235d9", "#141120e6"], angle: 155 });
  assert.deepEqual(run({}, { office_style: "glass", glass_tint: "dark" }).background,
    { gradient: ["#151220f2", "#0c0a13f7"], angle: 155 });
  assert.deepEqual(run({ office_style: "solid" }, {}), {});
});

test("non-glass styles pass through original handlers without pointer effects", () => {
  for (const style of ["solid"]) {
    const view = { glint: { id: "room" } }, hover = () => {}, move = () => {};
    const item = controls(style, 1, view)("room", { hover, move })(row());
    assert.equal(item.hover, hover);
    assert.equal(item.move, move);
    assert.equal(view.glint, null);
  }
});

test("sidebar mascot stairs and pipes switch to translucent glass only in glass mode", () => {
  const mascotSrc = readFileSync(new URL("../mods/office-mascots/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "").replace("export default class Mascots", "class Mascots") + "\nMascots;";
  const run = style => {
    const nodes = [];
    const makeEl = () => {
      const rec = { id: null, bg: null, border: null, borderColor: null, children: [] };
      const proxy = new Proxy(rec, {
        get(t, k) {
          if (k === "__rec") return t;
          if (k === "when") return (c, fn) => (c ? fn(proxy) || proxy : proxy);
          if (k === "id") return v => { t.id = v; return proxy; };
          if (k === "bg") return v => { t.bg = v; return proxy; };
          if (k === "border") return v => { t.border = v; return proxy; };
          if (k === "border_color") return v => { t.borderColor = v; return proxy; };
          if (k === "child") return c => { if (c) t.children.push(c.__rec ?? c); return proxy; };
          if (k === "children") return list => { if (Array.isArray(list)) t.children.push(...list.map(c => c.__rec ?? c)); return proxy; };
          return () => proxy;
        },
      });
      nodes.push(rec);
      return proxy;
    };
    const Mascots = vm.runInNewContext(mascotSrc, {
      View: class {},
      div: makeEl,
      svg: makeEl,
      image: makeEl,
      officeStyle: () => style,
      M: {
        floorHeight: () => 304,
        PROP: 14,
        gardenLayout: () => ({ shelves: [{ from: 10, to: 80, h: 20 }, { from: 90, to: 180, h: 44 }], crate: { x: 40, h: 50 }, pickup: 60 }),
      },
      P: {
        PIPE_W: 26, H_PIPE_LEN: 26, PIPE_MIN_W: 120, FIELD_H: 320, SIDEBAR_PORTAL_PORT: 1,
        stagePorts: () => [{ x: 18, h: 28, base: 0 }, { x: 214, h: 26, base: 0, horizontal: "r", len: 26 }],
      },
      SPELLS: {
        "arcane-missiles": { icon: "a", color: "#fff", core: "#fff", glow: "#fff" },
        "chain-lightning": { icon: "b", color: "#fff", core: "#fff", glow: "#fff" },
        "ice-lance-throw": { icon: "c", color: "#fff", core: "#fff", glow: "#fff" },
      },
    });
    const view = new Mascots();
    view.s = { width: 240, h: 320, list: [], garden: { crateAt: 0, mushroomAt: 0 }, peerSpot: "pane" };
    view.incomingPorts = new Set();
    view.garden();
    view.warpPipes();
    return nodes;
  };
  const glassNodes = run("glass");
  const solidNodes = run("solid");
  const byId = (list, id) => list.find(n => n.id === id);
  assert.equal(byId(glassNodes, "garden-floor").bg, "#ffffff30");
  assert.equal(byId(solidNodes, "garden-floor").bg, "#58978a");
  assert.equal(byId(glassNodes, "garden-shelf-0").bg, "#1c192b66");
  assert.equal(byId(solidNodes, "garden-shelf-0").bg, "#24423f");
  assert.equal(byId(glassNodes, "garden-shelf-1").bg, "#221e387a");
  assert.equal(byId(glassNodes, "garden-crate").bg, "#f7ca8333");
  assert.equal(byId(solidNodes, "garden-crate").bg, "#604923");
  const glassPipe = byId(glassNodes, "mascot-warp-pipe-0");
  const solidPipe = byId(solidNodes, "mascot-warp-pipe-0");
  assert.equal(glassPipe.children[1].bg, "#14b8662e");
  assert.equal(solidPipe.children[1].bg, "#0c6b3a");
  assert.equal(glassPipe.children[2].border, 1);
  assert.equal(solidPipe.children[2].border, 2);
});

test("Glass defaults and style overrides keep static and animated backgrounds separate", () => {
  const root = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
  assert.equal(root.options.office_style.default, "glass");
  assert.equal(root.terminal_opacity, 0);
  const find = (node, id) => node.id === id ? node : node.children?.map(child => find(child, id)).find(Boolean);
  assert.equal(find(root, "terminal-stage").background, "#00000000");
  const glass = root.options.glass_terminal;
  assert.equal(glass.default, "70");
  for (const { value } of glass.choices) {
    const pane = (glass.set[value]?.main ?? find(root, "main")).content.pane;
    assert.equal(parseInt(pane.background.slice(7), 16), Math.round(Number(value) / 100 * 255));
  }
  assert.ok(readFileSync(new URL(`../${root.background.image}`, import.meta.url)).length);
  // Herdr applies option patches in declaration order; style must win over tint and image.
  assert.equal(Object.keys(root.options).at(-1), "office_style");
  const solid = root.options.office_style.set.solid;
  assert.equal(solid.root.background, "canvas");
  assert.equal(solid.main.content.pane.background, "canvas");
  assert.equal(solid.root.terminal_opacity, 1);
  for (const id of ["sidebar", "tabs", "panel", "status", "terminal-stage"]) {
    assert.ok(["chrome", "canvas"].includes(solid[id].background));
  }
});
