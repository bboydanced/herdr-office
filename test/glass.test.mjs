import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-agents/glass.js", import.meta.url), "utf8")
  .replace(/^import .*;$/gm, "").replaceAll("export function", "function");
function controls(style, zoom, view) {
  return vm.runInNewContext(`${source}\nglassControls`, {
    layoutOptions: () => ({ office_style: style }), settings: () => ({ zoom }),
  })(view);
}
function row() {
  return {
    relative() { return this; }, overflow_hidden() { return this; }, active() { return this; },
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

test("non-glass styles pass through original handlers without pointer effects", () => {
  for (const style of ["aurora", "solid"]) {
    const view = { glint: { id: "room" } }, hover = () => {}, move = () => {};
    const item = controls(style, 1, view)("room", { hover, move })(row());
    assert.equal(item.hover, hover);
    assert.equal(item.move, move);
    assert.equal(view.glint, null);
  }
});
