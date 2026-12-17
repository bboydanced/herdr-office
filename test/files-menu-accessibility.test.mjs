import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../mods/office-files/changes/menu.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export /gm, "") + "\nMenu";

test("Git menu reads the action and confirmation clearly without posting before confirmation", () => {
  const view = () => {
    const data = { kids: [] };
    const proxy = new Proxy(data, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "child") return child => { target.kids.push(child); return proxy; };
        if (key === "children") return children => { target.kids.push(...children); return proxy; };
        if (key === "when") return (on, fn) => on ? fn(proxy) : proxy;
        return value => { target[key] = value; return proxy; };
      },
    });
    return proxy;
  };
  const prop = { title: "File actions", overlay: "o1", owner: "own", items: [
    { id: "remove", label: "Discard changes", danger: true, icon: "trash" },
    { id: "unstage", label: "Unstage", disabled: true },
  ] };
  const picked = [], closed = [];
  const Menu = vm.runInNewContext(source, {
    div: view, h_flex: view, v_flex: view, svg: view, keyTag: view,
    card: (_id, _title, rows) => view().children(rows), line: node => node, rule: view, ink: () => ({}), panelGlass: () => null,
    props: () => prop, setShared: (_key, item) => picked.push(item.id), closeOverlay: id => closed.push(id),
  });
  const m = new Menu();
  const cx = { notify() {}, stop_propagation() {}, focus_handle: () => ({ focus() {} }) };
  m.init(cx);
  const find = (node, id) => !node || typeof node !== "object" ? undefined
    : node.id === id ? node : node.kids.map(child => find(child, id)).find(Boolean);

  let tree = m.render();
  assert.equal(tree.role, "menu");
  assert.equal(tree.accessibility_label, "File actions");
  assert.equal(find(tree, "gcm-0").accessibility_label, "Discard changes");
  assert.equal(find(tree, "gcm-1").disabled, true);
  find(tree, "gcm-1").on_click(null, cx);
  assert.deepEqual(picked, []);
  tree.on_key_down({ key: "down" }, cx);
  tree.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(picked, []);
  tree = m.render();
  const confirm = find(tree, "gcm-0");
  assert.equal(confirm.role, "menu_item");
  assert.equal(confirm.accessibility_label, "Confirm: Discard changes");
  assert.equal(confirm.tooltip, "Confirm: Discard changes");
  tree.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(picked, ["remove"]);
  assert.deepEqual(closed, ["o1"]);
});
