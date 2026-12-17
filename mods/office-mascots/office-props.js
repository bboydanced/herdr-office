// Tiny foreground props in sprite-local coordinates. Motion stays native and
// all props are drawn behind the original hit target, with no event handlers.
export function officeProp(div, kind, pose, centre, h, sc) {
  const { prop, face } = pose;
  const dir = face === "r" ? 1 : -1;
  const ink = "#332844", cream = "#fff2ce", gold = "#ffca58", mint = "#71edd0";
  const px = (x, y, w, height, color) => div().absolute().left(x * sc).top(y * sc)
    .w(w * sc).h(height * sc).bg(color);
  const at = (dx, up, w, height) => div().id(`office-${kind}-${prop}`).absolute()
    .left(centre + (dx * dir - w / 2) * sc).top(h - up * sc).w(w * sc).h(height * sc);
  const pulse = (el, axis, from, to, period) => el.loop(axis, { from, to, period, easing: "ease-in-out" });

  if (prop === "laptop" || prop === "typing" || prop === "closed") {
    const desk = at(0, 12, 22, 12)
      .child(px(0, 9, 22, 3, ink)).child(px(1, 9, 20, 2, "#c2c5ec"));
    if (prop === "closed") return desk.child(px(2, 7, 18, 2, "#938bbd"));
    desk.child(px(2, 0, 18, 10, ink)).child(px(3, 1, 16, 8, "#374361"))
      .child(px(5, 3, 6, 1, mint)).child(px(5, 6, 4, 1, gold));
    if (prop === "typing") desk.child(pulse(px(10, 5, 2, 3, cream).id(`cursor-${kind}`), "left", 10 * sc, 15 * sc, 600));
    return desk;
  }
  if (prop === "wave" || prop === "hand") {
    const hand = at(12, 24, 8, 13).child(px(2, 6, 4, 7, ink)).child(px(3, 6, 2, 6, "#bba6ff"))
      .child(px(0, 2, 8, 6, ink)).child(px(1, 3, 6, 4, cream))
      .children([1, 3, 5].map(x => px(x, 0, 1, 4, cream)));
    const x = centre + (12 * dir - 4) * sc;
    return prop === "wave" ? pulse(hand, "left", x - 3 * sc, x + 3 * sc, 360)
      : pulse(hand, "top", h - 24 * sc, h - 28 * sc, 740);
  }
  if (prop === "bulb") {
    return at(0, 41, 12, 12).child(px(3, 1, 6, 8, gold)).child(px(2, 3, 8, 4, gold))
      .child(px(4, 3, 2, 3, cream)).child(px(4, 9, 4, 2, "#afb2da"))
      .child(px(0, 4, 1, 2, cream)).child(px(11, 4, 1, 2, cream));
  }
  if (prop === "bento") {
    return at(0, 10, 20, 9).child(px(0, 0, 20, 9, ink)).child(px(1, 1, 18, 7, "#cc606a"))
      .child(px(2, 2, 8, 4, cream)).child(px(5, 3, 2, 2, "#f25064"))
      .child(px(11, 2, 3, 4, mint)).child(px(15, 2, 3, 4, gold));
  }
  if (prop === "rain" || prop === "umbrella") {
    const sky = at(0, 44, 20, 16)
      .child(px(4, 0, 12, 5, "#9fb2d8")).child(px(2, 2, 16, 4, "#c7d6f2"))
      .child(pulse(px(5, 6, 1, 3, "#7dd3fc").id(`rain-a-${kind}`), "top", 6 * sc, 11 * sc, 560))
      .child(pulse(px(10, 7, 1, 3, "#7dd3fc").id(`rain-b-${kind}`), "top", 7 * sc, 12 * sc, 640))
      .child(pulse(px(14, 6, 1, 3, "#7dd3fc").id(`rain-c-${kind}`), "top", 6 * sc, 11 * sc, 520));
    if (prop === "rain") return sky;
    return sky.child(px(1, 9, 18, 4, ink)).child(px(2, 10, 16, 2, "#60a5fa"))
      .child(px(4, 9, 12, 2, "#93c5fd")).child(px(9, 13, 2, 8, "#e2d4f0"));
  }
  if (prop === "board") {
    return at(12, 25, 14, 16)
      .child(px(0, 0, 14, 11, ink)).child(px(1, 1, 12, 9, cream))
      .child(px(3, 6, 2, 3, mint)).child(px(6, 4, 2, 5, "#60a5fa")).child(px(9, 3, 2, 6, gold))
      .child(px(3, 11, 2, 5, ink)).child(px(9, 11, 2, 5, ink));
  }
  const cup = at(7, 17, 12, 15).child(px(7, 8, 5, 5, cream)).child(px(8, 9, 3, 3, ink))
    .child(px(0, 6, 9, 9, ink)).child(px(1, 7, 7, 7, cream)).child(px(2, 7, 5, 2, "#885139"))
    .child(pulse(px(3, 2, 2, 3, "#fff2cebb").id(`steam-${kind}`), "top", 2 * sc, -2 * sc, 880));
  return pulse(cup, "top", h - 17 * sc, h - 21 * sc, 1200);
}
