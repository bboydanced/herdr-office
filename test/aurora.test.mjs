import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("Aurora moves by default; stills when inactive, hidden or effects are off", () => {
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
    layout: () => null, props: () => null, settings: () => ({ zoom: 1 }),
    shared: key => backing.get(key), appWindow: () => win,
    window: { viewport_size: () => ({ height: 800 }) },
  });
  const view = new Aurora();
  view.width = 600;
  function expect(ext) {
    paths.length = 0;
    view.render();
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
});
