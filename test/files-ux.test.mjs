import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function makeElement() {
  const node = { kids: [] };
  const el = new Proxy(node, {
    get(target, key) {
      if (key === "raw") return target;
      if (key === "child") return child => { target.kids.push(child); return el; };
      if (key === "children") return children => { target.kids.push(...children); return el; };
      if (key === "when") return (on, fn) => on ? fn(el) : el;
      if (key === "map") return fn => fn(el);
      return (...args) => { target[key] = args[0]; return el; };
    },
  });
  return el;
}

const walk = el => el?.raw ? [el.raw, ...el.raw.kids.flatMap(walk)] : [el];
const find = (tree, id) => walk(tree).find(n => n?.id === id);

test("Files button shows dirty file count badge in Glass, non-Glass, normal and compact modes", () => {
  const source = readFileSync(new URL("../mods/office-tabs/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "")
    .replace("export default class OfficeTabs", "class OfficeTabs") + "\nOfficeTabs;";
  const state = { style: "glass", dirty: null, spaceId: "sp-1" };
  const OfficeTabs = vm.runInNewContext(source, {
    View: class {},
    div: makeElement,
    svg: makeElement,
    image: makeElement,
    h_flex: makeElement,
    ScrollHandle: { new: () => ({ scroll_to_item() {} }) },
    agents: () => [],
    spaces: () => [{ id: state.spaceId, active: true, tabs: [] }],
    panes: () => [],
    run: () => {},
    openOverlay: () => {},
    theme: () => ({
      foreground: "#fff", muted: "#aaa", dim: "#777", accent: "#7fe3f0",
      chrome: "#111", raised: "#222", hover: "#333", selected: "#444",
    }),
    window: () => ({ platform: "linux" }),
    shared: key => key === "office.dirtyCount" ? state.dirty : key === "workspace.panels" ? ["files", "changes"] : null,
    layout: () => ({ id: "root", children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }] }),
    layoutOptions: () => ({ office_style: state.style }),
    settings: () => ({ zoom: 1 }),
    appHome: () => "/tmp",
    readTextFile: async () => "{}",
    exec: async () => ({ code: 0 }),
    deskJobs: () => new Map(),
    portraitPath: () => null,
    tabDesks: () => new Map(),
    NEON: "#f0c06e",
    neonFrame: () => [],
    neonSign: (id, label) => makeElement().id(id).child(label),
    glassControls: () => () => el => el,
    lobbyTabs: () => new Set(),
    localStorage: { getItem: () => null, setItem: () => {} },
  });
  const view = new OfficeTabs();
  view.init({}, { spawn() {} });

  // Clean or mismatched space: no badge.
  for (const dirty of [null, { spaceId: "sp-1", count: 0 }, { spaceId: "other", count: 4 }]) {
    state.dirty = dirty;
    const tree = view.render();
    assert.equal(find(tree, "panel-files-badge"), undefined);
  }

  // Dirty active space: badge shown in Glass & non-Glass, normal & compact.
  state.dirty = { spaceId: "sp-1", count: 5 };
  for (const style of ["glass", "aurora", "solid"]) {
    state.style = style;
    for (const compact of [false, true]) {
      view.compact = compact;
      const tree = view.render();
      const badge = find(tree, "panel-files-badge");
      assert.ok(badge, `expected badge for ${style} compact=${compact}`);
      assert.deepEqual(badge.kids, ["5"]);
      assert.match(find(tree, "panel-files").tooltip, /5 changed/);
    }
  }

  // Counts above 99 clamp to 99+.
  state.dirty = { spaceId: "sp-1", count: 142 };
  const clamped = find(view.render(), "panel-files-badge");
  assert.deepEqual(clamped.kids, ["99+"]);
});

test("layouts/office.json defines mascot_floor option before office_style", () => {
  const root = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
  const opt = root.options.mascot_floor;
  assert.ok(opt, "mascot_floor option should exist");
  assert.equal(opt.kind, "choice");
  assert.equal(opt.default, "show");
  assert.deepEqual(opt.choices.map(c => c.value), ["show", "hide"]);
  assert.deepEqual(opt.set.hide, { "panel-mascot-floor": { hidden: true } });
  assert.equal(Object.keys(root.options).at(-1), "office_style");
});
