import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-mascots/main.js", import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class Mascots", "class Mascots") + "\nMascots;";

function harness() {
  const images = [];
  const element = () => {
    const proxy = new Proxy({}, {
      get: (_obj, key) => key === "when" ? (cond, fn) => (cond ? fn(proxy) : proxy) : () => proxy,
    });
    return proxy;
  };
  const Mascots = vm.runInNewContext(script, {
    View: class {},
    div: element,
    svg: element,
    image(path) { images.push(path); return element(); },
    M: { floorHeight: () => 80, UNLEASH_FLIGHT_MS: 590, UNLEASH_FADE_MS: 320 },
    SPELLS: {
      "arcane-missiles": { sprite: "missile" },
      "chain-lightning": { sprite: "lightning" },
      "ice-lance-throw": { sprite: "ice-lance" },
    },
  });
  const view = new Mascots();
  view.s = { width: 760 };
  const render = (method, shot) => {
    images.length = 0;
    view[method](shot);
    return images.map(path => {
      assert(existsSync(new URL(`../${path}`, import.meta.url)), `Missing sprite: ${path}`);
      return path.split("/").at(-1);
    });
  };
  return { render };
}

test("Tidal waves animate in flight and fade without animated image nodes", () => {
  const { render } = harness();
  const shot = { id: "wave", fromX: 380, toX: 760, otherX: 0, span: 380, ms: 1350 };
  for (const phase of ["ready", "flight"]) {
    assert.deepEqual(render("tidalWave", { ...shot, phase }), ["signature-tidal-r.webp", "signature-tidal-l.webp"]);
  }
  assert.deepEqual(render("tidalWave", { ...shot, phase: "wash" }), ["signature-tidal-r-still.png", "signature-tidal-l-still.png"]);
  assert.deepEqual(render("tidalWave", { ...shot, otherX: null, phase: "wash" }), ["signature-tidal-r-still.png"]);
});

test("only in-flight or ready spheres animate; hit fades keep their positions and art", () => {
  const { render } = harness();
  const spheres = Array.from({ length: 6 }, (_, id) => ({ id, state: "flight", fromX: 100, fromY: 50, toX: 204, toY: 55 }));
  const shot = { id: "sphere", phase: "flight", fromX: 100, fromY: 50, toX: 204, toY: 55, spheres };
  assert.equal(render("unleashSpheres", shot).filter(p => p.endsWith(".webp")).length, 6);
  spheres[0].state = "hit";
  assert.deepEqual(render("unleashSpheres", shot), ["signature-sphere-still.png", ...Array(5).fill("signature-sphere.webp")]);
  for (const sp of spheres) sp.state = "hit";
  const before = JSON.stringify(shot);
  assert.deepEqual(render("unleashSpheres", { ...shot, phase: "hit" }), Array(6).fill("signature-sphere-still.png"));
  assert.equal(JSON.stringify(shot), before);
});
