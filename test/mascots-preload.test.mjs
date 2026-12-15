import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-mascots/main.js", import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class Mascots", "class Mascots") + "\nMascots;";

function harness() {
  const images = [], shared = new Map();
  const hosts = { visible: true };
  const KINDS = ["crab", "cat", "dragon", "whale", "llama", "minimax", "muse", "kiro", "openclaw"];
  const SPELLS = {
    "arcane-missiles": { sprite: "missile" },
    "chain-lightning": { sprite: "lightning" },
    "ice-lance-throw": { sprite: "ice-lance" },
  };
  const element = () => {
    const proxy = new Proxy({}, {
      get: (_obj, key) => key === "when"
        ? (cond, fn) => (cond ? fn(proxy) : proxy)
        : () => proxy,
    });
    return proxy;
  };
  const Mascots = vm.runInNewContext(script, {
    View: class {},
    div: element,
    image(path) { images.push(path); return element(); },
    shared: (key) => shared.get(key),
    appWindow: () => hosts,
    M: { KINDS, baseOf: (_s, m) => m },
    SPELLS,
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
  return { view, render, shared, hosts };
}

test("warmup renders only local mascots' likely first clips in their current facing", () => {
  const { view, render } = harness();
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
  shared.delete("office.fxOff");
  view.warm = false;
  assert.deepEqual(render(), []);
  view.warm = true;
  view.s.list = [];
  assert.deepEqual(render(), []);
});
