import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-usage-bar/main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class UsageBar", "class UsageBar") + "\nUsageBar";

const barData = {
  label: "TOTAL · TODAY",
  total: { text: "75M · $12.50", tip: "Today's total" },
  items: [
    { quota: { label: "87.97", tag: "5h", tone: "ok" }, tip: "Claude" },
    { text: "35M", tip: "Codex" },
  ],
};

function renderBar(style = "glass") {
  const overlays = [];
  function element() {
    const data = { _kids: [] };
    const proxy = new Proxy(data, {
      get(obj, key) {
        if (key in obj) return obj[key];
        if (key === "child") return child => { obj._kids.push(child); return proxy; };
        if (key === "children") return kids => { obj._kids.push(...kids); return proxy; };
        if (key === "map") return fn => fn(proxy);
        if (key === "when") return (yes, then) => (yes ? then(proxy) : proxy);
        if (key === "on_click") return fn => { obj.on_click = fn; return proxy; };
        if (["id", "tooltip"].includes(key)) return v => { obj[key] = v; return proxy; };
        return () => proxy;
      },
    });
    return proxy;
  }
  const Bar = vm.runInNewContext(source, {
    View: class {}, div: element, image: element, h_flex: element,
    theme: () => ({ blocked: "#f66", accent: "#fb9", done: "#8f8", dim: "#666", foreground: "#eee", hover: "#222" }),
    shared: key => key === "office.usageBar" ? barData : null,
    openOverlay: spec => overlays.push(spec),
    layoutOptions: () => ({ office_style: style }),
    glassControls: () => () => el => el,
  });
  const tree = new Bar().render();
  const byId = (node, id) => {
    if (!node || typeof node !== "object") return null;
    if (node.id === id) return node;
    for (const child of node._kids ?? []) {
      const found = byId(child, id);
      if (found) return found;
    }
    return null;
  };
  const texts = node => typeof node === "string" ? [node] : (node?._kids ?? []).flatMap(texts);
  return { tree, byId, texts, overlays };
}

test("usage bar renders the collector's chips and opens the usage popup", () => {
  const { tree, byId, texts, overlays } = renderBar();
  const bar = byId(tree, "office-usage-bar");
  assert.ok(bar, "usage bar missing");
  const all = texts(bar);
  for (const text of ["TOTAL · TODAY", "75M · $12.50", "87.97%", "5h", "35M"]) assert.ok(all.includes(text), text);
  assert.ok(byId(bar, "usage-total") && byId(bar, "usage-item-0") && byId(bar, "usage-item-1"));
  bar.on_click();
  assert.deepEqual(structuredClone(overlays), [
    { mod: "office-usage", kind: "popup", frame: "none", width: 520, height: 500 },
  ]);
});
