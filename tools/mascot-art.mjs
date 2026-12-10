// The mascots under the Office's desk window terminal (mods/office-mascots):
// a crab (Claude), a cat (Gemini), a dragon (Codex), a whale (DeepSeek), a
// llama (Meta) and a penguin (Grok), drawn here cell by cell; each keeps its
// model's colours, so it reads at a glance. tools/build-mascots.mjs plays each
// clip into an animated WebP. After obsidian-prism's "All Four" companions
// (github.com/RMvdesi/obsidian-prism, GPL-3.0): the idea and the reactions
// only, none of its code or art is copied.
//
// A frame is W x H cells; a body is 14 cells wide, drawn facing right and
// mirrored for left, standing on GROUND. Symbols (hearts, notes, "?", "!") go
// beside the head and are never mirrored.

export const W = 20, H = 14, GROUND = 12, TICK = 120;
const X0 = 3;

// Colours every mascot shares: eyes, mouth, symbols, flame, water.
const SHARED = {
  o: "#1a1526", m: "#d94f6f",
  Y: "#ffd75e", W: "#ffffff", P: "#ff6f91", N: "#8fd0ff", Q: "#ffd25e", R: "#ff5c5c", Z: "#cfd8ff",
  F: "#ff8a3c", f: "#ffd25e", G: "#8d93a8", a: "#7fc8ff", A: "#e3f6ff",
};

const SYMBOLS = {
  spark: [".Y.", "YWY", ".Y."],
  twinkle: ["...", ".Y.", "..."],
  heart: ["P.P", "PPP", ".P."],
  note: [".NN", ".N.", "NN."],
  ask: ["QQ.", "..Q", ".Q.", "...", ".Q."],
  bang: ["R", "R", "R", ".", "R"],
  vein: [".R.R.", "RR.RR", ".....", "RR.RR", ".R.R."],
  z: ["ZZZ", ".Z.", "ZZZ"],
};

export const SPECIES = {
  crab: {
    label: "Crab",
    // Claude (Clawd): Anthropic's clay orange.
    pal: { "#": "#d97757", s: "#b85c38", h: "#f2a88c", c: "#e08a6a", p: "#f7c9b4" },
    body: [
      "c.c........c.c",
      "ccc........ccc",
      ".c..hhhhhh..c.",
      ".c.########.c.",
      "..##########..",
      "..##########..",
      "..#p######p#..",
      "..ssssssssss..",
    ],
    variants: {
      // Claws shut (snapping).
      flourish: [
        ".cc........cc.",
        "ccc........ccc",
      ],
    },
    legs: {
      stand: ["..s.s....s.s..", ".s..s....s..s."],
      a: ["..s.s....s.s..", "..s.s....s.s.."],
      b: [".s.s......s.s.", ".s...s..s...s."],
      dangle: ["..s.s....s.s..", "..s.s....s.s..", ".s..s....s..s."],
    },
    eyes: { x: [4, 9], y: 4 }, squash: 5,
    idle: { len: 44, blink: [30, 31], flourish: [12, 13, 16, 17] },
  },
  cat: {
    label: "Cat",
    // Gemini: the blue-violet spark, with its pink cheek.
    pal: { "#": "#7c86f2", s: "#5457c9", h: "#c3c8ff", i: "#f2a6c8", p: "#e9a6c9", w: "#eef0ff", t: "#8b6cf0", T: "#b9a6ff" },
    body: [
      ".#........#...",
      ".##......##..T",
      ".#i#hhhh#i#.t.",
      ".##########.t.",
      ".##########.t.",
      ".##########.t.",
      ".#p##ww##p#.t.",
      ".##########tt.",
      ".ssssssssss...",
    ],
    variants: {
      // The tail swishes.
      flourish: [
        ".#........#...",
        ".##......##...",
        ".#i#hhhh#i#..T",
        ".##########.t.",
      ],
      // A paw up to the face, grooming.
      groom: [
        null, null, null, null, null,
        ".#ww#######.t.",
        ".#ww#ww##p#.t.",
      ],
    },
    legs: {
      stand: ["..s.s..s.s...."],
      a: [".s..s..s..s..."],
      b: ["...ss..ss....."],
      dangle: ["..s.s..s.s....", "..s.s..s.s...."],
    },
    eyes: { x: [3, 8], y: 4 }, squash: 3,
    idle: { len: 52, blink: [40, 41], flourish: [16, 17, 18, 19, 24, 25] },
  },
  dragon: {
    label: "Dragon",
    // Codex: OpenAI's white-and-grey, no colour to compete with the knot.
    pal: { "#": "#f2f2f2", s: "#c9c9c9", h: "#ffffff", g: "#b9b9be", b: "#e2e2e2", v: "#c2c6cf", k: "#9aa0aa", p: "#e2c9cf" },
    body: [
      "...g..kk..g...",
      "...g#hhhh#g...",
      "..##########..",
      "v.##########.v",
      "vv##########vv",
      "vv##########vv",
      ".v#p######p#v.",
      "..##b#b#b###.k",
      "..sssssssssss.",
    ],
    variants: {
      // Wings up.
      flourish: [
        null, null,
        "v.##########.v",
        "vv##########vv",
        "vv##########vv",
        ".v##########v.",
        "..#p######p#..",
      ],
    },
    legs: {
      stand: ["..ss......ss.."],
      a: ["..s.......ss.."],
      b: ["..ss.......s.."],
      dangle: ["..s........s..", "..s........s.."],
    },
    eyes: { x: [4, 9], y: 4 }, squash: 2,
    idle: { len: 48, blink: [20, 21], flourish: [34, 35, 38, 39] },
  },
  whale: {
    label: "Whale",
    // DeepSeek: its blue whale, white belly.
    pal: { "#": "#4d6bfe", s: "#2f49c9", h: "#93a4ff", w: "#eef1ff", p: "#ff9fc2", f: "#3d57e6" },
    body: [
      "f.f..######...",
      ".f..##hhh###..",
      ".f.##########.",
      "..f##########.",
      "..f##########.",
      "...#p######p#.",
      "...##wwwwww##.",
      "....wwwwwwww..",
      ".....ssssss...",
    ],
    variants: {
      // The tail flicks.
      flourish: [
        ".ff..######...",
        "ff..##hhh###..",
        "..f##########.",
      ],
    },
    legs: { stand: [], a: [], b: [], dangle: [] },
    eyes: { x: [5, 10], y: 3 }, squash: 2,
    idle: { len: 56, blink: [12, 13], flourish: [44, 45, 46, 47] },
  },
  llama: {
    label: "Llama",
    // Meta: a cream llama under its blue blanket.
    pal: { "#": "#f4f0e6", s: "#0064e0", h: "#ffffff", e: "#d8cfbd", p: "#f6c6cf", m: "#8a6f57", b: "#0081fb" },
    body: [
      "...#..#.......",
      "...#e.#e......",
      "..######......",
      "..######......",
      "..#m##m#......",
      "...####.......",
      "...####.......",
      "..##bbbbb##...",
      ".###########..",
    ],
    variants: {
      // Ears prick up.
      flourish: [
        "...#..#.......",
        "..#e#.#e#.....",
      ],
    },
    legs: {
      stand: ["..s....s......", "..s....s......"],
      a: ["..s....s......", ".s.....s......"],
      b: [".s.....s......", "..s....s......"],
      dangle: ["..s....s......", "..s....s......"],
    },
    eyes: { x: [3, 6], y: 3 }, squash: 5,
    idle: { len: 48, blink: [20, 21], flourish: [32, 33, 36, 37] },
  },
  grok: {
    label: "Penguin",
    // Grok: xAI's black and white, a penguin in its tuxedo.
    pal: { "#": "#4a4a58", s: "#26262f", h: "#f2f2f5", k: "#a6a6b2", g: "#62627a", p: "#d8d8e0" },
    body: [
      "....#####.....",
      "...#######....",
      "..##hhhhh##...",
      "..#hhhhhhh#...",
      "..#hhhhhhhkk..",
      "..#########...",
      "..###hhhh##...",
      ".####hhhh###..",
      ".###########..",
    ],
    variants: {
      // The flippers spread, the head wider.
      flourish: [
        "....#####.....",
        ".###########..",
      ],
    },
    legs: {
      stand: ["..ss...ss.....", "..ss...ss....."],
      a: ["..ss...ss.....", ".ss.....ss...."],
      b: [".ss.....ss....", "..ss...ss....."],
      dangle: ["..ss...ss.....", "..ss...ss....."],
    },
    eyes: { x: [4, 7], y: 3 }, squash: 5,
    idle: { len: 48, blink: [20, 21], flourish: [32, 33, 36, 37] },
  },
};

// ---- drawing ----

const blank = () => Array.from({ length: H }, () => Array(W).fill("."));
const put = (g, x, y, c) => { if (c !== "." && y >= 0 && y < H && x >= 0 && x < W) g[y][x] = c; };
const stamp = (g, rows, x, y) => rows.forEach((r, j) => [...r].forEach((c, i) => put(g, x + i, y + j, c)));

// Eye shapes as cells from the eye's top cell; `d` is -1 for the left eye, 1 for the right.
const EYES = {
  open: () => [[0, 0], [0, 1]],
  blink: () => [[0, 1]],
  closed: (d) => [[0, 1], [d, 1]],
  happy: () => [[0, 0], [-1, 1], [1, 1]],
  angry: (d) => [[d, 0], [0, 1]],
  wide: (d) => [[0, 0], [0, 1], [d, 0], [d, 1]],
};

// One frame: the species `sp` in the pose `o` (all optional):
//   variant  body rows to swap in (a name in sp.variants)
//   squash   drop the species' plain row: the top sinks a cell (breath, crouch)
//   legs     stand | a | b | dangle | tuck (none: sitting)
//   eyes     a key of EYES; look: shift the eyes a cell either way
//   mouth    smile | o
//   dy, dx   lift and shift, in cells; tilt: shift the head a cell
//   fx       (g, x, top) => draws over the body (flame, spout), facing right
//   sym      { k, y }: a symbol beside the head, `y` rows from the top
//   face     r | l
export function pose(sp, o = {}) {
  const body = sp.body.map((r) => [...r]);
  if (o.variant) sp.variants[o.variant].forEach((r, j) => { if (r) body[j] = [...r]; });
  let ey = sp.eyes.y;
  if (o.squash) { body.splice(sp.squash, 1); if (sp.squash < ey) ey--; }
  const dot = (x, y, c) => { if (body[y]?.[x] !== undefined) body[y][x] = c; };
  const look = o.look ?? 0;
  sp.eyes.x.forEach((x, i) => {
    const d = i ? 1 : -1;
    for (const [ex, ey2] of EYES[o.eyes ?? "open"](d)) dot(x + look + ex, ey + ey2, "o");
  });
  if (o.mouth) {
    const mx = (sp.eyes.x[0] + sp.eyes.x[1] - 1) / 2 + look;
    dot(mx, ey + 2, o.mouth === "o" ? "o" : "m");
    dot(mx + 1, ey + 2, o.mouth === "o" ? "o" : "m");
  }
  if (o.tilt) for (let j = 0; j <= ey + 1; j++) body[j] = o.tilt > 0 ? [".", ...body[j].slice(0, -1)] : [...body[j].slice(1), "."];
  const legs = o.legs === "tuck" ? [] : (sp.legs[o.legs ?? "stand"] ?? sp.legs.stand).map((r) => [...r]);
  const rows = [...body, ...legs];
  const g = blank();
  const dy = o.dy ?? 0, x = X0 + (o.dx ?? 0), top = GROUND - rows.length + 1 - dy;
  rows.forEach((r, j) => r.forEach((c, i) => put(g, x + i, top + j, c)));
  o.fx?.(g, x, top);
  if (o.face === "l") g.forEach((r) => r.reverse());
  if (o.sym) {
    const s = SYMBOLS[o.sym.k], w = s[0].length;
    stamp(g, s, o.face === "l" ? 1 : W - 1 - w, o.sym.y ?? 0);
  }
  return g;
}

// ---- clips ----

const range = (n) => Array.from({ length: n }, (_, i) => i);
const twinkle = (t, y = 1) => ({ k: t % 4 < 2 ? "spark" : "twinkle", y });

// Each species' special: the crab snaps its claws, the cat grooms, the dragon
// breathes fire, the whale blows a spout.
const SPECIAL = {
  crab: () => range(12).map((t) => ({ variant: t % 4 < 2 ? "flourish" : undefined, eyes: "happy", mouth: "smile", squash: t % 4 === 1, sym: twinkle(t) })),
  cat: () => range(12).map((t) => ({ variant: "groom", eyes: "closed", mouth: t % 4 < 2 ? "smile" : undefined, squash: t % 6 >= 4, sym: t >= 2 ? { k: "note", y: t % 4 < 2 ? 1 : 0 } : undefined })),
  dragon: () => range(14).map((t) => ({
    squash: t < 2, eyes: t < 2 ? "closed" : "happy", mouth: t >= 2 && t < 12 ? "o" : undefined,
    fx: t >= 2 ? (g, x, top) => flame(g, x + 14, top + 5, t) : undefined,
  })),
  whale: () => range(14).map((t) => ({
    squash: t < 2, eyes: t < 2 ? "closed" : "happy", mouth: t >= 2 ? "smile" : undefined,
    fx: t >= 2 ? (g, x, top) => spout(g, x + 7, top - 1, t) : undefined,
  })),
  llama: () => range(12).map((t) => ({
    variant: t % 6 >= 3 ? "flourish" : undefined, squash: t % 6 === 1,
    eyes: t < 2 ? "closed" : "happy", mouth: t >= 2 ? "smile" : undefined,
    sym: t >= 2 ? { k: "note", y: t % 4 < 2 ? 1 : 0 } : undefined,
  })),
  grok: () => range(12).map((t) => ({
    variant: t % 6 >= 3 ? "flourish" : undefined, squash: t % 6 === 1,
    eyes: t < 2 ? "closed" : "happy", mouth: t >= 2 ? "smile" : undefined,
    sym: t >= 2 ? twinkle(t) : undefined,
  })),
};

// Fire from the right of the mouth (x, y): it grows, flickers, then puffs out as smoke.
function flame(g, x, y, t) {
  const F = [
    ["f..", "...", "..."],
    ["Ff.", "f..", "..."],
    ["FFf", "Ff.", "f.."],
    ["FFf", "FFf", "Ff."],
    ["fFF", "FFf", "fF."],
  ];
  const k = t < 6 ? Math.min(t - 2, 3) : t < 12 ? 3 + (t % 2) : -1;
  if (k >= 0) return stamp(g, F[k], x, y - 1);
  stamp(g, t === 12 ? [".G.", "G.G", ".G."] : ["G..", "...", "..G"], x, y - 2);
}

// A spout from the top of the head (x, y up): it rises, fans out and falls back as drops.
function spout(g, x, y, t) {
  const S = [
    [".a."],
    [".A.", ".a."],
    ["A.A", ".A.", ".a."],
    ["A.A.", ".A..", ".a..", ".a.."],
    [".A.A.", "A.a.A", "..a..", "..a.."],
  ];
  const k = t < 6 ? t - 2 : t < 10 ? 3 + (t % 2) : -1;
  if (k >= 0) { const s = S[Math.min(k, 4)]; return stamp(g, s, x - (s[0].length > 3 ? 2 : 1), y - s.length + 1); }
  stamp(g, t % 2 ? ["a...a"] : [".a.a."], x - 2, y - 1 + (t - 10));
}

export const CLIPS = {
  // Breathing, a blink, and now and then its own flourish; a loop.
  idle: { loop: true, frames: (sp) => range(sp.idle.len).map((t) => ({
    squash: t % 8 >= 5, eyes: sp.idle.blink.includes(t) ? "blink" : "open",
    variant: sp.idle.flourish.includes(t) ? "flourish" : undefined,
  })) },
  // Idle with someone on its head: blinks, but no breath (that would drop the rider).
  carry: { loop: true, frames: (sp) => range(sp.idle.len).map((t) => ({ eyes: sp.idle.blink.includes(t) ? "blink" : "open" })) },
  walk: { loop: true, frames: (sp) => sp.legs.stand.length
    ? [{ legs: "a" }, { legs: "stand", squash: true }, { legs: "b" }, { legs: "stand", squash: true }]
    : [{}, { squash: true }, { variant: "flourish" }, { squash: true }] },
  sleep: { loop: true, frames: () => range(32).map((t) => ({
    legs: "tuck", squash: t % 16 >= 8, eyes: "closed",
    sym: t % 16 < 12 ? { k: "z", y: 4 - Math.floor((t % 16) / 3) } : undefined,
  })) },
  happy: { frames: () => [
    { squash: true, eyes: "happy" }, { dy: 2, eyes: "happy", mouth: "smile" }, { dy: 3, eyes: "happy", mouth: "smile", sym: twinkle(0) },
    { dy: 3, eyes: "happy", mouth: "smile", sym: twinkle(0) }, { dy: 2, eyes: "happy", mouth: "smile", sym: twinkle(2) }, { squash: true, eyes: "happy", sym: twinkle(2) },
    ...range(4).map((t) => ({ eyes: "happy", mouth: "smile", sym: twinkle(t) })),
  ] },
  special: { frames: (sp, name) => SPECIAL[name]() },
  jiggle: { frames: () => range(8).map((t) => ({ dx: [1, 0, -1, 0][t % 4], eyes: "closed", mouth: "smile", sym: { k: "note", y: t % 4 < 2 ? 1 : 0 } })) },
  ask: { frames: () => range(10).map((t) => ({ tilt: t >= 1 ? 1 : 0, look: t >= 1 ? 1 : 0, sym: t >= 1 ? { k: "ask", y: 0 } : undefined })) },
  wow: { frames: () => range(8).map((t) => ({ dy: [1, 2, 1, 0, 0, 0, 0, 0][t], eyes: "wide", mouth: "o", sym: t === 5 ? undefined : { k: "bang", y: 0 } })) },
  sulk: { frames: () => range(24).map((t) => ({ squash: true, eyes: "angry", look: -1, sym: t % 8 < 5 ? { k: "vein", y: 0 } : undefined })) },
  pet: { frames: () => range(12).map((t) => ({ squash: t % 6 >= 3, eyes: "happy", mouth: "smile", sym: { k: "heart", y: 3 - Math.floor((t % 6) / 2) } })) },
  dangle: { loop: true, frames: () => range(4).map((t) => ({ legs: "dangle", dx: [0, 1, 0, -1][t], eyes: "wide" })) },
  land: { frames: () => [{ squash: true, eyes: "closed" }, { squash: true, eyes: "closed" }, {}, {}] },
};

// Every frame of a clip, as cell grids.
export const clipFrames = (name, clip, face) => CLIPS[clip].frames(SPECIES[name], name).map((o) => pose(SPECIES[name], { ...o, face }));

// Where the body stands in a frame at rest (cells): what a pointer can grab.
export function bodyBox(name) {
  const g = pose(SPECIES[name]);
  let x0 = W, x1 = -1, y0 = H;
  g.forEach((r, y) => r.forEach((c, x) => { if (c !== ".") { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); } }));
  return { x: x0, w: x1 - x0 + 1, y: y0, h: GROUND - y0 + 1 };
}

// A grid to RGBA, `px` pixels a cell.
export function rgba(g, name, px) {
  const pal = { ...SHARED, ...SPECIES[name].pal };
  const out = new Uint8ClampedArray(W * px * H * px * 4);
  g.forEach((r, y) => r.forEach((c, x) => {
    if (c === ".") return;
    const v = color(pal[c] ?? "#ff00ff");
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) out.set(v, (((y * px + j) * W * px) + x * px + i) * 4);
  }));
  return out;
}

function color(c) {
  const m = c.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (m) return [+m[1], +m[2], +m[3], Math.round(+m[4] * 255)];
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
}
