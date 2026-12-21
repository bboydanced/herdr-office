// Play the desk window's mascots (tools/mascot-art.mjs) into animated WebP
// that Herdr runs natively: mods/office-mascots/art/<species>-<clip>-<r|l>.webp,
// and art/assets.js with each clip's length and each body's box. Drawn at
// 4 px a cell and shown at 2 points a cell, so it stays sharp on Retina.
//
//   node tools/build-mascots.mjs                 # needs ffmpeg with libwebp
//   node tools/build-mascots.mjs --metadata-only # refresh assets.js without encoding images
//   node tools/build-mascots.mjs --stills        # only the stills the mod draws when still
//   node tools/build-mascots.mjs --sheet <dir>   # also a PNG of every frame per species
//   node tools/build-mascots.mjs --sheet <dir> --no-webp --px 8   # bigger cells, no WebP
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { W, H, TICK, SPECIES, EXTERNAL, CLIPS, clipFrames, bodyBox, pose, rgba } from "./mascot-art.mjs";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "mods/office-mascots/art");
const args = process.argv.slice(2);
const metadata = args.includes("--metadata-only");
const sheetDir = args.includes("--sheet") ? args[args.indexOf("--sheet") + 1] : null;
// An animated WebP makes its window redraw every frame it is on screen, so
// idle mascots and the bugs that live on their shelves are still frames.
const stills = args.includes("--stills");
const webp = !metadata && !args.includes("--no-webp") && !stills;
const sheetPx = args.includes("--px") ? Number(args[args.indexOf("--px") + 1]) : 3;
const PX = 4, POINTS = 2;

const ffmpeg = (input, w, h, extra, file) => {
  const res = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, ...extra.in, "-i", "-", ...extra.out, file],
    { input, maxBuffer: 1 << 28 });
  if (res.error || res.status !== 0) throw new Error(`ffmpeg failed for ${file}: ${res.error ?? res.stderr}`);
};

// A still is a PNG: Herdr animates WebP but leaves a PNG drawn once.
const png = (input, w, h, file) => ffmpeg(input, w, h, { in: [], out: ["-frames:v", "1"] }, file);
// The renderer shifts a small crop of the existing idle PNG by one pixel cell.
// Infer the face region from the poses so custom eyes need no hand-tuned offsets.
function gazeBox(sp) {
  const idle = pose(sp), shifted = pose(sp, { look: 1 });
  const xs = [], ys = [];
  shifted.forEach((row, y) => row.forEach((tile, x) => {
    if (tile !== idle[y][x]) { xs.push(x); ys.push(y); }
  }));
  const x = Math.min(...xs), y = Math.min(...ys);
  if (!(x > 0 && x < W)) throw new Error(`No gaze crop for ${sp.label}`);
  return { x: x * POINTS, y: y * POINTS, w: (Math.max(...xs) - x + 1) * POINTS,
    h: (Math.max(...ys) - y + 1) * POINTS, shift: POINTS };
}
const table = {};
if (webp || stills) mkdirSync(out, { recursive: true });
for (const name of Object.keys(SPECIES)) {
  const box = bodyBox(name);
  table[name] = { box: { x: box.x * POINTS, y: box.y * POINTS, w: box.w * POINTS, h: box.h * POINTS }, gaze: gazeBox(SPECIES[name]), clips: {} };
  for (const [clip, def] of Object.entries(CLIPS)) {
    for (const face of ["r", "l"]) {
      const frames = clipFrames(name, clip, face);
      table[name].clips[clip] = { ms: frames.length * TICK, ...(def.loop ? { loop: true } : {}) };
      if (stills) {
        if (clip === "idle") png(Buffer.from(rgba(frames[0], name, PX).buffer), W * PX, H * PX, join(out, `${name}-idle-${face}.png`));
        continue;
      }
      if (!webp) continue;
      const raw = Buffer.concat(frames.map((g) => Buffer.from(rgba(g, name, PX).buffer)));
      ffmpeg(raw, W * PX, H * PX, { in: ["-r", String(1000 / TICK)], out: ["-c:v", "libwebp_anim", "-lossless", "1", "-compression_level", "6", "-pix_fmt", "bgra", "-loop", def.loop ? "0" : "1"] },
        join(out, `${name}-${clip}-${face}.webp`));
    }
  }
  if (sheetDir) sheet(name, join(sheetDir, `mascots-${name}.png`));
  console.log(`${name.padEnd(7)} ${Object.entries(table[name].clips).map(([c, v]) => `${c} ${v.ms}`).join(", ")}`);
}
// External sheets keep their own pixels: 64 px cells, cropped to the drawn
// height so the feet sit on the frame's floor line; 2 px a point like the rest.
const EXT_PX = 2, CELL = 64;
const decodePng = (file) => {
  const res = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 28 });
  if (res.error || res.status !== 0) throw new Error(`ffmpeg failed to read ${file}: ${res.error ?? res.stderr}`);
  const w = CELL * 4, h = CELL * 2;
  if (res.stdout.length !== w * h * 4) throw new Error(`unexpected sprite sheet size for ${file}`);
  return res.stdout;
};
for (const [name, ext] of Object.entries(EXTERNAL)) {
  const { frame, box, clips, dir } = ext;
  const scale = ext.scale ?? 1;
  table[name] = {
    ...(ext.plain ? { plain: true } : {}),
    frame: { w: frame.w * scale, h: frame.h * scale },
    box: { x: box.x * scale, y: box.y * scale, w: box.w * scale, h: box.h * scale },
    clips: {},
  };
  for (const [clip, def] of Object.entries(clips)) {
    table[name].clips[clip] = def.base
      ? { ms: def.ms, ...(def.loop ? { loop: true } : {}), base: def.base }
      : { ms: def.frames * def.ms, ...(def.loop ? { loop: true } : {}) };
  }
  if (webp || stills) {
    const fw = frame.w * EXT_PX, fh = frame.h * EXT_PX;
    const upscale = (/** @type {Buffer} */ src, s) => {
      if (s === 1) return src;
      const out = Buffer.alloc(fw * s * fh * s * 4);
      for (let y = 0; y < fh * s; y++) for (let x = 0; x < fw * s; x++) {
        const si = ((Math.floor(y / s) * fw) + Math.floor(x / s)) * 4;
        src.copy(out, ((y * fw * s + x) * 4), si, si + 4);
      }
      return out;
    };
    for (const [clip, def] of Object.entries(clips)) {
      if (def.base) continue; // virtual clip: drawn from its base sheet and a gesture
      const sheet = decodePng(join(root, dir, def.file));
      for (const [row, face] of [[0, "r"], [1, "l"]]) {
        const frames = [];
        for (let c = 0; c < def.frames; c++) {
          const bytes = Buffer.alloc(fw * fh * 4);
          for (let y = 0; y < fh; y++) {
            const src = ((row * CELL + y) * CELL * 4 + c * CELL) * 4;
            sheet.copy(bytes, y * fw * 4, src, src + fw * 4);
          }
          frames.push(upscale(bytes, scale));
        }
        const outW = fw * scale, outH = fh * scale;
        if (stills) {
          if (clip === "idle") png(frames[0], outW, outH, join(out, `${name}-idle-${face}.png`));
          continue;
        }
        ffmpeg(Buffer.concat(frames), outW, outH,
          { in: ["-r", String(1000 / def.ms)], out: ["-c:v", "libwebp_anim", "-lossless", "1", "-compression_level", "6", "-pix_fmt", "bgra", "-loop", def.loop ? "0" : "1"] },
          join(out, `${name}-${clip}-${face}.webp`));
      }
    }
  }
  console.log(`${name.padEnd(7)} ${Object.entries(table[name].clips).map(([c, v]) => `${c} ${v.ms}`).join(", ")}`);
}
// The bugs on the shelves are looping FX (office-agents/fx): draw their first
// frame. ffmpeg cannot decode these WebPs, ImageMagick can.
if (stills) for (const name of ["bug-slime", "bug-bat", "bug-ghost", "bug-eyeball"]) {
  const src = join(root, `mods/office-agents/fx/${name}.webp`);
  if (!existsSync(src)) continue;
  const res = spawnSync("convert", [`${src}[0]`, join(out, `mini-${name}.png`)]);
  if (res.error || res.status !== 0) throw new Error(`convert failed for mini-${name}: ${res.error ?? res.stderr}`);
}
if (webp || metadata) writeFileSync(join(out, "assets.js"), `// Generated by tools/build-mascots.mjs from tools/mascot-art.mjs: do not edit.
// A frame is w x h points; per species, the body's box in it and each clip's length.
export const ART = ${JSON.stringify({ w: W * POINTS, h: H * POINTS, species: table })};
`);

// Every clip's frames in a row (repeats dropped), on the bar's dark, --px a cell.
function sheet(name, file) {
  const px = sheetPx, fw = W * px + 2, fh = H * px + 2;
  const rows = Object.keys(CLIPS).map((clip) => clipFrames(name, clip, "r").filter((g, i, a) => !i || JSON.stringify(g) !== JSON.stringify(a[i - 1])));
  const cols = Math.max(...rows.map((r) => r.length));
  const w = cols * fw, h = rows.length * fh, img = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) img.set([30, 32, 48, 255], i * 4);
  rows.forEach((frames, r) => frames.forEach((g, c) => {
    const f = rgba(g, name, px);
    for (let y = 0; y < H * px; y++) for (let x = 0; x < W * px; x++) {
      const s = (y * W * px + x) * 4, a = f[s + 3] / 255;
      if (!a) continue;
      const d = (((r * fh + 1 + y) * w) + c * fw + 1 + x) * 4;
      for (let k = 0; k < 3; k++) img[d + k] = Math.round(f[s + k] * a + img[d + k] * (1 - a));
    }
  }));
  mkdirSync(sheetDir, { recursive: true });
  ffmpeg(Buffer.from(img.buffer), w, h, { in: [], out: ["-frames:v", "1"] }, file);
}
