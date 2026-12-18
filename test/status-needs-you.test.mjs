import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-chrome/main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class WorkspaceChrome", "class WorkspaceChrome") + "\nWorkspaceChrome";

function renderStatus({ blocked = [], style = "glass" } = {}) {
  const runs = [];
  function element() {
    const data = { _kids: [] };
    const proxy = new Proxy(data, {
      get(obj, key) {
        if (key in obj) return obj[key];
        if (key === "child") return child => { obj._kids.push(child); return proxy; };
        if (key === "children") return kids => { obj._kids.push(...kids); return proxy; };
        if (key === "map") return fn => fn(proxy);
        if (key === "when") return (yes, then) => (yes ? then(proxy) : proxy);
        if (["id", "on_click", "tooltip", "accessibility_label", "rounded", "bg", "border_color", "text_color"].includes(key)) {
          return v => { obj[key] = v; return proxy; };
        }
        return () => proxy;
      },
    });
    return proxy;
  }
  const nodes = function* (node) {
    yield node;
    if (node && Array.isArray(node._kids)) for (const child of node._kids) yield* nodes(child);
  };
  const Chrome = vm.runInNewContext(source, {
    View: class {}, div: element, h_flex: element, v_flex: element, image: element, svg: element,
    props: () => ({ usage: true }),
    theme: () => ({ blocked: "#ff6b5a", muted: "#888", dim: "#666", foreground: "#eee", hover: "#222", accent: "#fab", done: "#8f8" }),
    layoutOptions: () => ({ office_style: style }),
    shared: () => null,
    setShared() {},
    updates: () => ({ app: {} }),
    layout: () => null,
    window: () => ({}),
    openOverlay() {},
    glassControls: () => () => el => el,
    SEGMENT_W: 7,
    TASK_BOSS: "office.taskBoss",
    taskBossStatus: () => null,
    agents: () => blocked,
    run: (op, args) => runs.push([op, args]),
  });
  const view = new Chrome();
  const cx = { timer: { after: () => ({ cancel() {} }) }, notify() {} };
  const tree = [...nodes(view.render(cx))];
  return { view, tree, runs, nodes };
}

test("status bar hides Needs you pill when no agent is blocked", () => {
  const { tree } = renderStatus({ blocked: [{ address: "t1", status: "working" }] });
  assert.equal(tree.find(n => n?.id === "status-needs-you"), undefined);
});

test("status bar Needs you pill renders across styles and cycles blocked agents", () => {
  const blocked = [
    { address: "t1", status: "blocked", title: "Alpha" },
    { address: "t2", status: "blocked", title: "Beta" },
  ];
  for (const style of ["glass", "aurora", "solid"]) {
    const { tree, runs, nodes } = renderStatus({ blocked, style });
    const pill = tree.find(n => n?.id === "status-needs-you");
    assert.ok(pill, `pill missing in ${style}`);
    assert.equal(pill.rounded, style === "glass" ? 10 : 5);
    const texts = [...nodes(pill)].filter(n => typeof n === "string");
    assert.ok(texts.includes("Needs you"));
    assert.ok(texts.includes("2"));
    pill.on_click();
    pill.on_click();
    pill.on_click();
    assert.deepEqual(structuredClone(runs), [
      ["agent.focus", { terminal: "t1" }],
      ["agent.focus", { terminal: "t2" }],
      ["agent.focus", { terminal: "t1" }],
    ]);
  }
});
