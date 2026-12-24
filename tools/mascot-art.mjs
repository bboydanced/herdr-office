// The mascots under the Office's desk window terminal (mods/office-mascots):
// a crab (Claude), a cat (Gemini), a robot (Codex), a whale (DeepSeek), a
// white llama (local LLM), a red octopus (MiniMax Code), Jolly (Muse), a
// moon ghost (Kiro), a lobster (OpenClaw) and a black-and-violet cat (GitHub Copilot).
// tools/build-mascots.mjs plays each
// clip into an animated WebP. After obsidian-prism's "All Four" companions
// (github.com/RMvdesi/obsidian-prism, GPL-3.0): the idea and the reactions
// only, none of its code or art is copied.
//
// A frame is W x H cells; a body is 14 cells wide, drawn facing right and
// mirrored for left, standing on GROUND. Symbols (hearts, notes, "?", "!") go
// beside the head and are never mirrored.

export const W = 20, H = 14, GROUND = 12, TICK = 120;
const X0 = 3;

// Colours every mascot shares: eyes, mouth, symbols and water.
const SHARED = {
  o: "#1a1526", m: "#d94f6f",
  Y: "#ffd75e", W: "#ffffff", P: "#ff6f91", N: "#8fd0ff", Q: "#ffd25e", R: "#ff5c5c", Z: "#cfd8ff",
  a: "#7fc8ff", A: "#e3f6ff",
};

const SYMBOLS = {
  spark: [".Y.", "YWY", ".Y."],
  prompt: ["o...", ".o..", "o.oo"],
  check: ["...o", "o.o.", ".o.."],
  twinkle: ["...", ".Y.", "..."],
  heart: ["P.P", "PPP", ".P."],
  note: [".NN", ".N.", "NN."],
  ask: ["QQ.", "..Q", ".Q.", "...", ".Q."],
  bang: ["R", "R", "R", ".", "R"],
  vein: [".R.R.", "RR.RR", ".....", "RR.RR", ".R.R."],
  z: ["ZZZ", ".Z.", "ZZZ"],
};

// Shared glossy pupils, drawn inward from the two eye anchors. Each tile
// describes a 2x2 patch, so the glint survives at two points per cell.
const gloss = {
  L: "#ooW", l: "oo#o", H: "#o#o",
  B: "o#o#", D: "o#Wo", d: "ooo#",
  C: "pp##", U: "o##o", V: "#oo#",
};

export const SPECIES = {
  crab: {
    label: "Claude",
    // Claude (Clawd): Anthropic's clay orange.
    pal: { "#": "#f88755", s: "#c54b31", h: "#ffb470", c: "#ffdc9b", p: "#ffbec1", k: "#973833" },
    tiles: { ...gloss, a: ".cch", z: "c.h#", e: "h##s", f: "##ss", t: "ss.k", j: "ssk.", q: "hh##" },
    body: [
      "a.z........a.z",
      "h#e........h#e",
      ".s..hccchh..s.",
      ".#.hqqqqq##.#.",
      "..h########s..",
      "..#########s..",
      "..#C######Cs..",
      "..sffffffffk..",
    ],
    variants: {
      // Claws shut (snapping).
      flourish: [
        ".az........az.",
        "h#e........h#e",
      ],
    },
    legs: {
      stand: ["..e.#....#.e..", ".t..j....t..j."],
      a: ["..e.#....#.e..", "..t.j....t.j.."],
      b: [".e.#......#.e.", ".t...j..t...j."],
      dangle: ["..e.#....#.e..", "..s.s....s.s..", ".t..j....t..j."],
    },
    eyes: { x: [4, 9], y: 4 }, squash: 3,
    idle: { len: 44, blink: [30, 31], flourish: [12, 13, 16, 17] },
  },
  cat: {
    label: "Gemini",
    // Gemini: the blue-violet spark, with its pink cheek.
    pal: { "#": "#8891ff", s: "#5551c4", h: "#b4d8ff", i: "#ffb8de", p: "#ffaad0", w: "#fff5ff", t: "#a774ff", T: "#ecc8ff" },
    tiles: { ...gloss, a: "h.h#", z: ".hh#", e: "hii#", f: "ih#i", q: "#WwW", u: "##w#", v: "####", x: "#W##", y: "Tttt", g: "##ss", n: "wwss" },
    body: [
      ".a........z...",
      ".he......fh..T",
      ".hi#hquh#i#.y.",
      ".h###xv###t.t.",
      ".h########t.t.",
      ".#########t.t.",
      ".#C##ww##Ct.t.",
      ".s##wwww##sty.",
      "..gggnnggg....",
    ],
    variants: {
      // The tail swishes.
      flourish: [
        ".a........z...",
        ".he......fh...",
        ".hi#hquh#i#..T",
        ".h###xv###t.y.",
      ],
      // A paw up to the face, grooming.
      groom: [
        null, null, null, null, null,
        ".#ww######t.t.",
        ".#ww#ww##Ct.t.",
      ],
    },
    legs: {
      stand: ["..n.g..g.n...."],
      a: [".n..g..g..n..."],
      b: ["...ng..gn....."],
      dangle: ["..s.s..s.s....", "..n.g..g.n...."],
    },
    eyes: { x: [3, 8], y: 4 }, squash: 3,
    idle: { len: 52, blink: [40, 41], flourish: [16, 17, 18, 19, 24, 25] },
  },
  dragon: {
    // Keep the persisted roster key for Codex.
    label: "Codex",
    pal: { "#": "#10192c", o: "#56f5ff", w: "#ffffff", s: "#b2c8df", k: "#536883", h: "#34465e" },
    tiles: {
      a: ".www", z: "w.ww", e: "w###", f: "#w##", g: "hh#h", t: "##ss",
      j: "wwss", n: "ooss", u: "o##o", v: "#oo#",
      1: "o##o", 2: "####", 3: "####", 4: "o###", 5: "#o##", 6: "oo##",
    },
    // Keep the chest's >_ legible in both directions.
    mirroredTiles: { 1: 3, 2: 2, 3: 1, 4: 6, 5: 5, 6: 4 },
    faceRows: 3,
    face(body, x, y, o) {
      if (o.mouth === "smile") body[y + 2].splice(x + 2, 2, "u", "v");
      if (o.mouth === "o") body[y + 2].splice(x + 2, 2, "o", "o");
    },
    body: [
      ".....nn.......",
      "..awwwwwwwwz..",
      ".wwegg#####fs.",
      "nsw########wsn",
      "ksw########wsk",
      ".sw########ws.",
      "..sjttttttjs..",
      "..wksw123skw..",
      "..sksw456sks..",
    ],
    variants: {
      flourish: [".....oo......."],
    },
    legs: {
      stand: ["....jj..jj...."],
      a: ["...jj...jj...."],
      b: ["....jj...jj..."],
      dangle: ["....kk..kk....", "....jj..jj...."],
    },
    eyes: { x: [4, 9], y: 3 }, squash: 2,
    idle: { len: 48, blink: [20, 21], flourish: [34, 35, 38, 39] },
  },
  whale: {
    label: "DeepSeek",
    // DeepSeek: its blue whale, white belly.
    pal: { "#": "#486aff", s: "#2f49c9", h: "#93b6ff", w: "#f3f7ff", p: "#ff9fc2", f: "#3d57e6" },
    tiles: { ...gloss, K: "hh.f", z: "hhf.", e: "hh##", t: "hw##", n: "##ww" },
    body: [
      "K..z.######...",
      "#ff.##ett###..",
      ".f.##########.",
      "..f##########.",
      "..f##########.",
      "...#p######p#.",
      "...##nnnnnn##.",
      "....wwwwwwww..",
      ".....ssssss...",
    ],
    variants: {
      // The tail flicks.
      flourish: [
        ".Kz..######...",
        "ff..##ett###..",
        "..f##########.",
      ],
    },
    legs: { stand: [], a: [], b: [], dangle: [] },
    eyes: { x: [5, 10], y: 3 }, squash: 2,
    idle: { len: 56, blink: [12, 13], flourish: [44, 45, 46, 47] },
  },
  llama: {
    label: "Llama",
    // Local LLM (Ollama): tall ears, a scalloped fringe and a woolly ruff.
    pal: { "#": "#fffaf1", s: "#a3c9d6", b: "#dfedf0", e: "#f59f91", p: "#ffab94", n: "#c36f61", k: "#382839" },
    // Four quadrants per cell keep highlights and the split lip legible.
    tiles: {
      L: "#ooW", D: "oo#o", T: "o#oo", B: "ooo#", U: "oooW",
      u: "nn#k", v: "nnk#", j: "#kk#", l: "k##k", c: "pp##", E: "###e", I: "##e#",
    },
    faceRows: 3,
    face(body, x, y, o) {
      const open = !o.eyes || o.eyes === "open";
      if (open || o.eyes === "wide") {
        for (const i of [x - 1, x + 5]) {
          body[y][i] = open ? "L" : "U";
          body[y][i + 1] = open ? "T" : "o";
          body[y + 1][i] = "D";
          body[y + 1][i + 1] = "B";
        }
      }
      body[y + 2][x - 1] = body[y + 2][x + 6] = "c";
      body[y + 1].splice(x + 2, 2, "u", "v");
      if (o.mouth === "o") body[y + 2].splice(x + 2, 2, "o", "o");
      else body[y + 2].splice(x + 1, 4, "l", "j", "l", "j");
    },
    body: [
      "...k......k...",
      "..kEk....kIk..",
      "..ke#kkkk#ek..",
      ".ks#########k.",
      "kbb##b##b####k",
      ".ks##########k",
      "ksb##########k",
      ".kbb########bk",
      "..kssbb#bbssk.",
      ".kb###sss###k.",
    ],
    variants: {
      // Ears perk up wider.
      flourish: [
        "..k........k..",
        ".k#k......k#k.",
        ".k#ekkkkkke#k.",
      ],
    },
    legs: {
      stand: ["..ks##bbb##sk.", "...kkk...kkk.."],
      a: ["..ks##bbb#sk..", "..kkk.....kkk."],
      b: ["...ks#bbb##sk.", "....kkk.kkk..."],
      dangle: ["..ks#sk.k##sk.", "..kkkk...kkkk."],
    },
    eyes: { x: [5, 10], y: 5 }, squash: 9,
    idle: { len: 48, blink: [20, 21], flourish: [32, 33, 36, 37] },
  },
  minimax: {
    label: "Octopus",
    // MiniMax Code: cherry-red dome, curled feelers and stubby arms.
    pal: { "#": "#fb4049", h: "#ff8e68", p: "#ffd0a1", r: "#df263c", s: "#a60e28", b: "#780f27", w: "#fff9ed", o: "#211923", m: "#650f26" },
    tiles: {
      A: "#www", B: "wwoo", C: "w#ww", D: "wowo", E: "Wooo", F: "owow",
      G: "wwrw", H: "ooww", I: "wwwr", J: "oooo",
      a: ".hh#", d: "h.#r", e: "hh#r", f: "#rss", g: "rs.s", i: "rsb.",
      q: ".r##", t: "r.#r", u: "m##m", v: "#mm#",
    },
    faceRows: 4,
    face(body, x, y, o) {
      if (!o.eyes || o.eyes === "open" || o.eyes === "wide") {
        const eye = ["ABC", "DEF", "DJF", "GHI"];
        for (const left of [x - 1, x + 5]) stamp(body, eye, left, y);
      }
      if (o.mouth === "o") body[y + 2].splice(x + 2, 2, "o", "o");
      if (o.mouth === "smile") body[y + 2].splice(x + 2, 2, "u", "v");
    },
    body: [
      "..ad......ad..",
      "...rhhhhhh#...",
      "..hhpphh####..",
      ".hhhhh######r.",
      ".hh#########r.",
      ".h##########r.",
      ".r##########r.",
      ".sr########rs.",
      "..srr####rrs..",
      "..rssssssssr..",
    ],
    variants: {
      // The antennae nubs wiggle wider.
      flourish: [
        ".ad........ad.",
        "..#rhhhhhh#r..",
      ],
    },
    legs: {
      stand: [".qt.qetqet.qt.", ".gi.gfigfi.gi."],
      a: ["..qtqet.qetqt.", "..gigfi.gfigi."],
      b: [".qtqet.qetqt..", ".gigfi.gfigi.."],
      dangle: [".qt.qet.qetqt.", ".gi.gfi.gfigi."],
    },
    eyes: { x: [4, 10], y: 4 }, squash: 8,
    idle: { len: 48, blink: [20, 21], flourish: [32, 33, 36, 37] },
  },
  muse: {
    label: "Jolly",
    // Muse: a cream plush hood, inset face and a long waving arm.
    pal: { "#": "#f1d2aa", h: "#ffe8c7", s: "#dcb68f", k: "#b78560", w: "#fff0d9", p: "#f7d6bb", o: "#391e18", m: "#885338" },
    tiles: {
      a: ".hh#", z: "h.#h", e: "h###", f: "##ss", g: "s#ss", q: "ss.k", j: "ssk.",
      l: "kpww", r: "pkww", b: "skkw", d: "kswk", n: "wpks", i: "pwsk", t: "ppkk",
      B: "kwkw", T: "wkwk", H: "##kk", E: "wwoW", D: "oopp", u: "mwwm", v: "wmmw",
    },
    faceRows: 3,
    face(body, x, y, o) {
      if (!o.eyes || o.eyes === "open") {
        for (const eye of [x, x + 5]) {
          body[y][eye] = "E";
          body[y + 1][eye] = "D";
        }
      }
      if (o.mouth === "o") body[y + 1].splice(x + 2, 2, "o", "o");
      else body[y + 1].splice(x + 2, 2, "u", "v");
    },
    body: [
      ".....aheehz...",
      "....a#HHHH#z..",
      "...hblwwwwrd#.",
      "...#BwwwwwwT#.",
      "...s#ntttti##.",
      "..a#s######e#.",
      ".a#s####e###kz",
      ".#ks######h#k#",
      ".qjq#######jqj",
      "....qgffffj...",
    ],
    variants: {
      flourish: [
        null, null, "az.hblwwwwrd#.", "##.#BwwwwwwT#.", "s##s#ntttti##.",
        ".ss########e#.", "...s####e###kz", "...s######h#k#", "...q#######jqj",
      ],
      wave: [
        null, ".az.a#HHHH#z..", ".##hblwwwwrd#.", ".###BwwwwwwT#.", ".s##sntttti##.",
        "..s########e#.", "...s####e###kz", "...s######h#k#", "...q#######jqj",
      ],
    },
    legs: {
      stand: ["....s##.s##...", "....qfj.qfj..."],
      a: ["....s##.s##...", "...qfj..qfj..."],
      b: ["....s##.s##...", "....qfj..qfj.."],
      dangle: ["....s##.s##...", "...qfj...qfj.."],
    },
    eyes: { x: [5, 10], y: 2 }, squash: 7,
    idle: { len: 48, blink: [16, 17], flourish: [32, 33, 34, 35] },
  },
  kiro: {
    label: "Moon Ghost",
    pal: { "#": "#e9dcff", h: "#fffaff", s: "#bc9aff", k: "#8460db", p: "#ff98cd", y: "#ffce55" },
    tiles: {
      ...gloss, e: ".hhh", f: "h.hh", g: "hh##", t: "##ss", j: "ssk.", u: "ss.k",
      x: "#yyy", v: "y###", n: "yy#y", i: "#yy#",
    },
    body: [
      ".....ehhhf....",
      "....hg#xvgh...",
      "...h###ni##s..",
      "..h#########s.",
      "..h#########s.",
      "..#C######C#s.",
      ".eh#########sf",
      ".ss#########sk",
      "..sttttttttts.",
      ".sujsujsujsuj.",
    ],
    variants: {
      flourish: [null, null, null, null, null, ".e#C######C#sf", ".sh#########sk", "..s#########s.", null, "..ujssujssuj.."],
    },
    legs: { stand: [], a: [], b: [], dangle: [] },
    eyes: { x: [5, 10], y: 3 }, squash: 7,
    idle: { len: 48, blink: [14, 15], flourish: [30, 31, 32, 33] },
  },
  openclaw: {
    label: "Lobster",
    // Curved feelers, separated pincers and a three-lobed tail fan.
    // Brand red/teal from OpenClaw's ui/public/favicon.svg; stepped shades for pixel art.
    pal: { "#": "#ff4d4d", s: "#cc3434", k: "#991b1b", h: "#ff7474", p: "#ffaaaa", y: "#ffcd58", o: "#050810", c: "#00e5cc" },
    tiles: {
      ...gloss, L: "#ooc", D: "o#co", e: ".ph#", f: "p.h#", j: "##ss", t: "sskk",
      x: "..##", v: "#..#", u: ".##.", q: "#.#.", z: ".#.#", n: "hh##", g: "##s.", i: "##.s",
      m: ".h.#", w: "h.#.", r: "..ss", b: "ss..",
    },
    body: [
      "...xv....ux...",
      ".....q..z.....",
      "....ehnnnf....",
      "e..eh#####f..f",
      "#.w########m.#",
      "###s######s###",
      "sjjs######sjjs",
      ".ks.sjjjjs.sk.",
      "...rbs##sbr...",
      "....rtjjtr....",
    ],
    variants: {
      flourish: [
        "..xv......ux..", "....v....u....", "e...ehnnnf...f", "#.weh#####fm.#",
        "###s######s###", "sjj########jjs", ".kss######ssk.", "....sjjjjs....",
      ],
      gold: [null, null, "....eyyyyf....", "e..eyyyyyyf..f", null, null, "sjjsyyyyyysjjs", ".ks.syyyys.sk."],
    },
    legs: {
      stand: ["....en##nf....", "....igttig...."],
      a: ["...en##nf.....", "...igttig....."],
      b: [".....en##nf...", ".....igttig..."],
      dangle: [".....s##s.....", "....igjjig...."],
    },
    eyes: { x: [4, 9], y: 4 }, squash: 8,
    idle: { len: 48, blink: [18, 19], flourish: [30, 31, 34, 35] },
  },
  copilot: {
    label: "GitHub Copilot",
    // Black plum cap, cream cheeks, violet eyes and one curled tail.
    pal: { "#": "#2c1e3d", o: "#281732", s: "#1f162b", h: "#7753a8", l: "#b68be9",
      i: "#9d6bc8", p: "#f1a4ad", f: "#fff0df", w: "#fff9ef", u: "#e5bdbf",
      v: "#5d3b83", q: "#d5a9ff", t: "#9867cd" },
    tiles: { e: ".lhl", j: "l.lh", L: "fooW", l: "oofi", H: "fofo", B: "ofof", D: "ofWo", d: "ooif",
      r: "###f", k: "##f#", n: "##ww", M: "#fff", N: "f#ff", C: "pp#f", K: "ppf#",
      x: "foff", y: "offf", U: "offo", V: "foof", g: "uuss", S: "ff#u", T: "ffu#",
      a: "hh#v", b: "#vss", z: ".tsh", t: "thvs" },
    body: [
      "..e......j....",
      ".ah#....#ha...",
      ".a#rnnnnk#a...",
      ".hMffffffNh...",
      ".hffffffffh..z",
      ".vCffxyffKs..t",
      "..sSffffTs..t.",
      "...b#gg#vbtt..",
    ],
    variants: {
      flourish: [null, null, null, null, ".hffffffffh...", ".vCffxyffKs..z", "..sSffffTs..tz", "...b#gg#vbtt.."],
      highfive: [null, ".ah#....#ha.q.", ".a#rnnnnk#a.q.", ".hMffffffNhqqq",
        ".hffffffffh.vq", ".vCffxyffKsvv.", "..sSffffTsvs..", "...b#gg#vb...."],
    },
    faceRows: 3,
    face(body, x, y, o) {
      if (!o.eyes || o.eyes === "open") stamp(body, ["LB..HD", "lB..Hd"], x, y);
      if (o.mouth) stamp(body, [o.mouth === "o" ? "oo" : "UV"], x + 2, y + 2);
      // Keep the curl attached when the last body row is removed.
      if (o.squash) body[y + 3].splice(10, 2, "t", "t");
      // The head tilts a cell; keep the end of the tail in frame.
      if (o.tilt) for (const row of [y + 1, y + 2]) body[row][12] = body[row][13];
    },
    legs: {
      stand: ["...a#..#a.....", "...bz..zb....."],
      a: ["..a#...#a.....", "..bz....zb...."],
      b: ["...a#...#a....", "..bz....zb...."],
      dangle: ["....v..v......", "....b..b......"],
    },
    eyes: { x: [3, 8], y: 3 }, squash: 7,
    idle: { len: 40, blink: [21, 22], flourish: [31, 32, 33] },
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
//   fx       (g, x, top) => draws over the body (spout), facing right
//   sym      { k, y }: a symbol beside the head, `y` rows from the top
//   face     r | l
export function pose(sp, o = {}) {
  const body = sp.body.map((r) => [...r]);
  if (o.variant) sp.variants[o.variant].forEach((r, j) => { if (r) body[j] = [...r]; });
  let ey = sp.eyes.y;
  if (o.squash) { body.splice(sp.squash, 1); if (sp.squash < ey) ey--; }
  const dot = (x, y, c) => { if (body[y]?.[x] !== undefined) body[y][x] = c; };
  const look = sp.face && o.tilt ? 0 : o.look ?? 0;
  sp.eyes.x.forEach((x, i) => {
    const d = i ? 1 : -1;
    for (const [ex, ey2] of EYES[o.eyes ?? "open"](d)) dot(x + look + ex, ey + ey2, "o");
  });
  if (sp.face) sp.face(body, sp.eyes.x[0] + look, ey, o);
  else if (!o.eyes || o.eyes === "open") {
    stamp(body, ["LB", "lB"], sp.eyes.x[0] + look, ey);
    stamp(body, ["HD", "Hd"], sp.eyes.x[1] + look - 1, ey);
  }
  if (!sp.face && o.mouth) {
    const mx = (sp.eyes.x[0] + sp.eyes.x[1] - 1) / 2 + look;
    dot(mx, ey + 2, o.mouth === "o" ? "o" : "U");
    dot(mx + 1, ey + 2, o.mouth === "o" ? "o" : "V");
  }
  if (o.tilt) for (let j = 0; j < ey + (sp.faceRows ?? 2); j++) body[j] = o.tilt > 0 ? [".", ...body[j].slice(0, -1)] : [...body[j].slice(1), "."];
  const legs = o.legs === "tuck" ? [] : (sp.legs[o.legs ?? "stand"] ?? sp.legs.stand).map((r) => [...r]);
  const rows = [...body, ...legs];
  const g = blank();
  const dy = o.dy ?? 0, x = X0 + (o.dx ?? 0), top = GROUND - rows.length + 1 - dy;
  rows.forEach((r, j) => r.forEach((c, i) => put(g, x + i, top + j, c)));
  o.fx?.(g, x, top);
  if (o.face === "l") {
    g.forEach((r) => r.reverse());
    g.mirrored = true;
  }
  if (o.sym) {
    const s = SYMBOLS[o.sym.k], w = s[0].length;
    stamp(g, s, o.face === "l" ? 1 : W - 1 - w, o.sym.y ?? 0);
  }
  return g;
}

// ---- clips ----

const range = (n) => Array.from({ length: n }, (_, i) => i);
const twinkle = (t, y = 1) => ({ k: t % 4 < 2 ? "spark" : "twinkle", y });

// Each species' special.
const SPECIAL = {
  crab: () => range(12).map((t) => ({ variant: t % 4 < 2 ? "flourish" : undefined, eyes: "happy", mouth: "smile", squash: t % 4 === 1, sym: twinkle(t) })),
  cat: () => range(12).map((t) => ({ variant: "groom", eyes: "closed", mouth: t % 4 < 2 ? "smile" : undefined, squash: t % 6 >= 4, sym: t >= 2 ? { k: "note", y: t % 4 < 2 ? 1 : 0 } : undefined })),
  dragon: () => range(14).map((t) => ({
    squash: t < 2, eyes: t < 2 ? "closed" : t < 9 ? "open" : "happy",
    variant: t % 4 < 2 ? "flourish" : undefined,
    sym: t < 2 ? undefined : { k: t < 9 ? "prompt" : "check", y: 0 },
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
  kiro: () => range(12).map((t) => ({
    dy: [0, 1, 2, 3, 3, 3, 3, 3, 2, 1, 0, 0][t],
    variant: "flourish", eyes: t < 3 ? "closed" : "happy", mouth: "smile",
    fx: t >= 3 && t < 6 ? (g) => g.forEach((row) => row.fill(".")) : undefined,
    sym: t >= 3 && t < 9 ? twinkle(t, 2) : undefined,
  })),
  copilot: () => range(9).map((t) => ({
    squash: t < 2, dy: [0, 0, 1, 2, 2, 1, 1, 0, 0][t],
    eyes: t < 2 ? "closed" : t === 6 ? "happy" : "open",
    mouth: t < 7 && t >= 2 ? "smile" : undefined,
    variant: t >= 2 && t <= 6 ? "highfive" : undefined,
    sym: t >= 3 && t <= 5 ? twinkle(t, 0) : undefined,
  })),
  openclaw: () => range(12).map((t) => ({
    squash: t < 2, dy: t >= 2 && t < 8 ? 1 : 0, eyes: t < 2 ? "closed" : "happy",
    variant: t >= 3 && t < 9 ? "gold" : "flourish", sym: t >= 3 ? twinkle(t, 0) : undefined,
  })),
  muse: () => range(12).map((t) => ({
    squash: t === 0 || t === 11, eyes: t === 10 ? "blink" : "open",
    variant: t > 0 && t < 11 ? (t % 4 < 2 ? "flourish" : "wave") : undefined,
    sym: t >= 2 && t < 10 ? { k: "heart", y: t < 6 ? 1 : 0 } : undefined,
  })),
  minimax: () => range(12).map((t) => ({
    variant: t % 6 >= 3 ? "flourish" : undefined, squash: t % 6 === 1,
    eyes: t < 2 ? "closed" : "happy", mouth: t >= 2 ? "smile" : undefined,
    sym: t >= 2 ? twinkle(t) : undefined,
  })),
};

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

// Sprites drawn elsewhere and copied in as-is: 64 px cells; row 0 faces
// right, row 1 left. External plain mascots still stay out of scenes,
// towers, skills and personality; virtual clips reuse a base sheet plus a
// gesture recipe until a real sheet replaces them. Plain action recipes also
// overlay motion or icons on the sheet-backed clips.
export const EXTERNAL = {
  aichan: {
    label: "AI-chan",
    plain: true,
    dir: "mods/office-mascots/art/aichan",
    scale: 2, // nearest-upscale the 64px sheet so it reads at mascot size (2 px a point)
    frame: { w: 32, h: 30 }, // 64 x 60 source px at 2 px a point
    box: { x: 6, y: 1, w: 20, h: 27 },
    clips: {
      idle: { file: "gemini_chan_idle_side2.png", frames: 4, ms: 220, loop: true },
      walk: { file: "gemini_chan_walk_side2.png", frames: 4, ms: 180, loop: true },
      special: { file: "gemini_chan_wave_side2.png", frames: 4, ms: 300 },
      happy: { file: "gemini_chan_happy_side2.png", frames: 4, ms: 300 },
      jiggle: { file: "gemini_chan_jiggle_side2.png", frames: 4, ms: 240 },
      ask: { file: "gemini_chan_ask_side2.png", frames: 4, ms: 300 },
      wow: { file: "gemini_chan_wow_side2.png", frames: 4, ms: 240 },
      sulk: { file: "gemini_chan_sulk_side2.png", frames: 4, ms: 360 },
      pet: { file: "gemini_chan_pet_side2.png", frames: 4, ms: 360 },
      dangle: { file: "gemini_chan_dangle_side2.png", frames: 4, ms: 220, loop: true },
      land: { file: "gemini_chan_land_side2.png", frames: 4, ms: 120 },
      sleep: { file: "gemini_chan_sleep_side2.png", frames: 4, ms: 220, loop: true },
    },
  },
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
    const fixed = g.mirrored && SPECIES[name].mirroredTiles?.[c];
    const tile = SPECIES[name].tiles?.[fixed || c] ?? c;
    const colors = [...tile].map((key) => key === "." ? [0, 0, 0, 0] : color(pal[key] ?? "#ff00ff"));
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const quadrant = (j * 2 >= px ? 2 : 0) + (i * 2 >= px ? 1 : 0);
      out.set(colors[g.mirrored && !fixed ? quadrant ^ 1 : quadrant] ?? colors[0], (((y * px + j) * W * px) + x * px + i) * 4);
    }
  }));
  return out;
}

function color(c) {
  const m = c.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (m) return [+m[1], +m[2], +m[3], Math.round(+m[4] * 255)];
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
}
