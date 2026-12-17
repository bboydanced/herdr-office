// The dropdowns and right-click menus, opened as a popup with props
// { role: "menu", owner, items }. Choosing posts { owner, id } to the shared
// "office-files.pick", which the panel that opened it acts on: the git work
// runs there, not in this popup (a closed popup's tasks are cancelled).
// A danger item asks once more in place before it's posted.
// The keys (arrows, Enter) follow herdr-git-graph's menu.js
// (https://github.com/rabeeh-ta/herdr-git-graph, MIT); the look is the
// office's card (card.js), as on its other right-click menus.
import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, notify, setShared } from "herdr";
import { card, ink, keyTag, line, rule } from "../card.js";
import { panelGlass } from "../glass.js";

export const icon = (name) => `mods/office-files/changes/icons/${name}.svg`;
export const writerIcon = (agent, tone) => (agent.tint ? svg(agent.icon).text_color(tone) : image(agent.icon)).size(14).flex_none();
// The card's tab (20) and sheet padding and edges (8), then each line or rule.
export const menuHeight = (items) => items.reduce((h, it) => h + (it.separator ? 9 : 28), 28);

export class Menu {
  init(cx) {
    this.items = props().items ?? [];
    this.at = -1; this.confirming = -1;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(i, cx) {
    const it = this.items[i], { overlay, owner } = props();
    if (!it || it.separator || it.disabled) return;
    if (it.copy !== undefined) {
      cx.write_to_clipboard(it.copy);
      notify({ title: "Copied", body: it.copy, level: "success", timeout: 2000 });
    } else if (it.danger && this.confirming !== i) {
      this.confirming = i; this.at = i; cx.notify(); return;
    } else setShared("office-files.pick", { owner, id: it.id, at: Date.now() });
    closeOverlay(overlay);
  }

  move(step) {
    const n = this.items.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.at + step * k + n * 2) % n;
      if (!this.items[i].separator && !this.items[i].disabled) { this.at = i; return; }
    }
  }

  render() {
    const c = ink(), glass = panelGlass(this);
    const rows = this.items.map((it, i) => {
      if (it.separator) return div().h(9).flex_none().flex().flex_col().justify_center().child(rule(glass));
      const confirm = this.confirming === i, enabled = !it.disabled;
      const tone = !enabled ? c.dim : it.danger ? c.red : c.muted;
      const label = confirm ? `Confirm: ${it.label}` : it.label;
      return line(h_flex().id(`gcm-${i}`), { on: i === this.at || confirm, danger: Boolean(it.danger), enabled, glass, id: `gcm-${i}` })
        .role("menu_item").accessibility_label(label).disabled(!enabled).tooltip(label)
        .on_click((_e, cx) => this.choose(i, cx))
        .child(it.check !== undefined
          ? div().w(14).flex_none().text_color(c.tick).child(it.check ? "✓" : "")
          : svg(icon(it.icon ?? "commit")).size(13).flex_none().text_color(tone))
        .when(Boolean(it.agent), (el) => el.child(writerIcon(it.agent, tone)))
        .child(div().flex_1().min_w(0).truncate().child(label))
        .when(Boolean(it.hint), (el) => el.child(keyTag(it.hint, glass)));
    });
    const title = props().title ?? "GIT";
    return v_flex().id("ofc-menu").role("menu").accessibility_label(title).track_focus(this.handle).size_full().min_h(0)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.move(1);
        else if (e.key === "up") this.move(-1);
        else if (e.key === "enter" || e.key === "space") this.choose(this.at, cx);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(card("git-dropdown", title, rows, glass));
  }
}
