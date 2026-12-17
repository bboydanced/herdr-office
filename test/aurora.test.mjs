import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("Only Aurora runs the resize timer; inactive windows and disabled effects use stills", () => {
  let style = "glass", timers = 0;
  const cx = { timer: { every() { timers++; return { cancel() { timers--; } }; } } };
  const source = readFileSync(new URL("../mods/office-aurora/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "")
    .replace("export default class BottomAurora", "class BottomAurora") + "\nBottomAurora";
  const win = { visible: true, active: true };
  const backing = new Map();
  const paths = [];
  const element = () => {
    const proxy = new Proxy({}, { get: (_, key) => key === "when"
      ? (ok, then) => ok ? then(proxy) : proxy : () => proxy });
    return proxy;
  };
  const Aurora = vm.runInNewContext(source, {
    View: class {}, div: element,
    image(path) { paths.push(path); return element(); },
    layoutOptions: () => ({ office_style: style }),
    layout: () => null, props: () => null, settings: () => ({ zoom: 1 }),
    shared: key => backing.get(key), appWindow: () => win,
    window: { viewport_size: () => ({ height: 800 }) },
  });
  const view = new Aurora();
  view.width = 600;
  view.render(cx);
  assert.equal(timers, 0);
  assert.deepEqual(paths, []);
  style = "aurora";
  function expect(ext) {
    paths.length = 0;
    view.render(cx);
    assert.equal(timers, 1);
    assert.deepEqual(paths, ["bottom", "top", "left", "right"].map(name => `mods/office-aurora/${name}.${ext}`));
  }
  expect("webp");
  backing.set("office.fxOff", true);
  expect("png");
  backing.set("office.fxOff", false);
  expect("webp");
  win.active = false;
  expect("png");
  win.active = true;
  win.visible = false;
  expect("png");
  win.visible = true;
  backing.set("office.fxOff", true);
  expect("png");
  style = "solid";
  paths.length = 0;
  view.render(cx);
  assert.equal(timers, 0);
  assert.deepEqual(paths, []);
  style = "aurora";
  expect("png");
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
  for (const style of ["aurora", "solid"]) {
    const patch = root.options.office_style.set[style];
    assert.equal(patch.root.background, "canvas");
    assert.equal(patch.main.content.pane.background, style === "solid" ? "canvas" : "#00000000");
    assert.equal(patch.root.terminal_opacity, style === "solid" ? 1 : 0.56);
    for (const id of ["sidebar", "tabs", "panel", "status", "terminal-stage"]) {
      assert.ok(["chrome", "canvas"].includes(patch[id].background));
    }
  }
});
