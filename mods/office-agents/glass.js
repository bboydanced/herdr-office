// One pointer reflection per view, shared by tabs and sidebar controls. Compose
// handlers here so installing a highlight never replaces a row's drag or hover.
import { image } from "gpui-kit";
import { layoutOptions, settings } from "herdr";

// Shared material for embedded panels. Keep floating menus and standalone
// views opaque: they can appear above unrelated terminal text.
export function panelGlass(view) {
  if (layoutOptions().office_style !== "glass") {
    view.glint = null;
    return null;
  }
  const reflect = glassControls(view);
  return {
    card: "#17152380", bar: "#100e1b52", input: "#100e1ba8",
    edge: "#ffffff2b", rule: "#ffffff17", raised: "#ffffff12",
    hover: "#ffffff1c", selected: "#ded4ff29",
    shine: (el, id, radius = 10) => reflect(id)(el.rounded(radius)),
  };
}

export function glassControls(view) {
  const enabled = layoutOptions().office_style === "glass";
  const zoom = enabled ? Number(settings().zoom) || 1 : 1;
  if (!enabled) view.glint = null;
  return (id, { hover, move } = {}) => el => {
    if (!enabled) {
      if (hover) el.on_hover(hover);
      if (move) el.on_mouse_move(move);
      return el;
    }
    return el.relative().overflow_hidden()
      .active(s => s.bg("#ffffff32"))
      .on_mouse_move((e, cx) => {
        move?.(e, cx);
        if (e.pressed_button) return;
        const width = e.bounds.width / zoom;
        const inset = Math.min(16, width / 4);
        const x = Math.max(inset, Math.min(width - inset, Math.round(e.local_position.x / zoom / 5) * 5));
        if (view.glint?.id === id && view.glint.x === x) return;
        view.glint = { id, x };
        cx.notify();
      })
      .on_hover((over, cx) => {
        hover?.(over, cx);
        if (!over && view.glint?.id === id) { view.glint = null; cx.notify(); }
      })
      .when(view.glint?.id === id, box => box.child(image("mods/office-tabs/glint.png")
        .absolute().left(view.glint.x - 36).top(0).w(72).h(28)));
  };
}
