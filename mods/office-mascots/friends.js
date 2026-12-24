// Little Friends: short, view-local timelines. A pose offsets the entire sprite
// (including its hit box), never the saved stage, sleep clock or pipe roster.
import { ART } from "./art/assets.js";
import * as M from "./lib.js";
import { preference } from "./personality.js";
import { GESTURES } from "./actions.js";

export const ROTATION = ["hug", "yawn", "nap", "sleepPile", "train", "blanket", "boo", "peekaboo", "danceCopy", "crush"];
const box = m => ART.species[m.kind].box;
const centre = m => m.x + box(m).x + box(m).w / 2;
const radius = (s, m) => box(m).w * M.mascotScale(s, m) / 2;
const opposite = face => face === "r" ? "l" : "r";
const still = (s, m) => !M.isPlain(m.kind) && !m.held && !m.on && !M.riderOf(s, m) && !m.walk && !m.warp
  && !m.hop && !m.lift && !m.fall && !m.slide && !m.charmReady;

// Pick neighbours in screen order, never walk through a bystander or a tower.
function cast(s, kind, actor, partner, now, rand) {
  const line = [...s.list].sort((a, b) => centre(a) - centre(b));
  const idle = m => m && still(s, m) && m.clip === "idle" && !m.asleep;
  if (kind === "train") {
    for (let i = 0; i + 2 < line.length; i++) {
      const team = line.slice(i, i + 3);
      if (!team.every(idle)) continue;
      const [a, b, c] = team;
      const gap = (l, r) => centre(r) - centre(l) - radius(s, l) - radius(s, r);
      if ([gap(a, b), gap(b, c)].some(n => n < 3 || n > 84)) continue;
      const left = i ? gap(line[i - 1], a) : centre(a) - radius(s, a);
      const right = line[i + 3] ? gap(c, line[i + 3]) : s.width - centre(c) - radius(s, c);
      if (Math.max(left, right) < 31) continue;
      const l = left >= 31 ? preference(b, a, kind, now) : 0;
      const r = right >= 31 ? preference(b, c, kind, now) : 0;
      const stride = rand() * (l + r) < l ? -Math.min(76, left - 5) : Math.min(76, right - 5);
      return { team, stride };
    }
    return null;
  }
  if (kind === "sleepPile") {
    let best = null, total = 0;
    const gap = (l, r) => centre(r) - centre(l) - radius(s, l) - radius(s, r);
    for (let i = 0; i + 2 < line.length; i++) {
      const [a, b, c] = line.slice(i, i + 3);
      if (actor && a !== actor) continue;
      if (partner && b !== partner) continue;
      if (!still(s, a) || !(idle(a) || (a.asleep && a.clip === "sleep"))) continue;
      if (!idle(b) || !idle(c)) continue;
      const g1 = gap(a, b), g2 = gap(b, c);
      if (g1 < -3 || g1 > 104 || g2 < -3 || g2 > 104 || g1 + g2 > 180) continue;
      if (best?.team[0].asleep && !a.asleep) continue;
      if (a.asleep && !best?.team[0].asleep) total = 0;
      const weight = (preference(a, b, kind, now) + preference(a, c, kind, now)) / (30 + g1 + g2);
      total += weight;
      if (rand() * total >= weight) continue;
      const dxB = Math.min(0, -g1 + 1);
      const dxC = Math.min(0, centre(a) + radius(s, a) + 2 * radius(s, b) + radius(s, c) - 2 - centre(c));
      best = { team: [a, b, c], stride: dxB, stride2: dxC };
    }
    return best;
  }
  const sleepy = kind === "nap" || kind === "blanket";
  let best = null, total = 0;
  for (const a of line) {
    if (actor && a !== actor) continue;
    if (!still(s, a) || !(idle(a) || (sleepy && a.asleep && a.clip === "sleep")
      || (kind === "comfort" && a.clip === "sulk") || (kind === "jealous" && a.clip === "pet"))) continue;
    const i = line.indexOf(a);
    for (const step of [-1, 1]) {
      const b = line[i + step];
      if (!idle(b) || (partner && b !== partner)) continue;
      const d = Math.abs(centre(a) - centre(b));
      const gap = d - radius(s, a) - radius(s, b);
      if (gap < -3 || gap > 104) continue;
      // A real sleeper takes priority. Weighted sampling keeps unfamiliar
      // neighbours in the mix even once a pair has become close friends.
      if (best?.team[0].asleep && !a.asleep) continue;
      if (a.asleep && !best?.team[0].asleep) total = 0;
      const weight = preference(a, b, kind, now) / (30 + gap);
      total += weight;
      if (rand() * total >= weight) continue;
      const team = [a, b], c = line[i + 2 * step];
      if (kind === "yawn" && idle(c) && Math.abs(centre(c) - centre(b)) < 108) team.push(c);
      best = { team, stride: step * gap };
    }
  }
  return best;
}

function available(s) {
  return s.width > 0 && s.h > 0 && !s.signature && !s.charm && !s.encounter && !s.encounters?.length
    && !s.list.some(m => m.held || m.gardenTarget === "stairs" || m.clip === "special");
}

function timeline(s, kind, team, steps, now, face, back) {
  return { kind, team, steps, face, back, index: 0, began: now, at: now + steps[0].ms,
    sleeping: team[0].asleep, width: s.width, height: s.h, serials: team.map(m => m.serial) };
}

// Office scenes share the same cancellation, timing and hit boxes as friends.
// Never pull a resident off a shelf or move one into position for a desk.
export function stationaryScene(s, kind, script, now, turn, count, preferred = null) {
  if (!available(s)) return null;
  const line = [...s.list].sort((a, b) => centre(a) - centre(b));
  const eligible = m => still(s, m) && !m.asleep && m.clip === "idle"
    && centre(m) >= 16 && centre(m) <= s.width - 16;
  const fits = team => team.length === count && team.every(eligible)
    && (!team[1] || (Math.abs(centre(team[1]) - centre(team[0])) >= 36
      && Math.abs(centre(team[1]) - centre(team[0])) <= 130));
  let chosen = null;
  if (preferred) {
    const idx = line.findIndex(m => m.kind === preferred);
    if (idx >= 0) {
      const candidates = count === 1 ? [[line[idx]]]
        : [[line[idx], line[idx + 1]], [line[idx], line[idx - 1]]].filter(t => t[1]);
      chosen = candidates.find(fits) ?? null;
    }
  }
  if (!chosen) {
    for (let i = 0; i < line.length; i++) {
      const start = (turn + i) % line.length, team = line.slice(start, start + count);
      if (fits(team)) { chosen = team; break; }
    }
  }
  if (!chosen) return null;
  const [a, b] = chosen;
  const face = b ? (centre(a) < centre(b) ? "r" : "l") : (centre(a) < s.width / 2 ? "r" : "l");
  const steps = script.map(({ ms, action, prop, roles }) => ({ ms,
    poses: chosen.map((_, index) => {
      const [act, pr] = roles ? roles[index] : [action, prop];
      return [act, 0, index ? opposite(face) : face, pr];
    }) }));
  return { ...timeline(s, kind, chosen, steps, now, face, opposite(face)), office: true };
}

// Each beat supplies [action or base clip, horizontal offset, facing, optional foreground prop].
// A null clip keeps the original reaction (e.g. a pet or a genuine nap).
export function start(s, kind, now, actor = null, partner = null, rand = Math.random) {
  if (!available(s)) return null;
  const selection = cast(s, kind, actor, partner, now, rand);
  if (!selection) return null;
  const { team, stride } = selection;
  const [a, b] = team, dir = centre(a) < centre(b) ? 1 : -1;
  const face = dir > 0 ? "r" : "l", back = opposite(face);
  const steps = [];
  const beat = (ms, ...poses) => steps.push({ ms, poses });
  const near = -stride + dir, close = near - 5 * dir;
  const travel = Math.max(300, Math.round(Math.abs(stride) * 6));
  const sleep = a.asleep ? null : "sleep";
  switch (kind) {
    case "hug":
      beat(travel, ["hug"], ["walk", close]);
      beat(1200, ["hug"], ["hug", close]);
      beat(travel, ["happy"], ["walk", 0, face]);
      break;
    case "nap":
      beat(travel, [sleep], ["walk", near]);
      beat(2400, [sleep], ["sleep", near, face]);
      beat(travel, [sleep], ["walk", 0, face]);
      break;
    case "sleepPile": {
      const dxB = stride, dxC = selection.stride2 ?? 0;
      const t1 = Math.max(300, Math.round(Math.abs(dxB) * 6));
      const t2 = Math.max(300, Math.round(Math.abs(dxC) * 6));
      beat(t1, [sleep], ["walk", dxB, "l"], ["look", 0, "l"]);
      beat(t2, [sleep], ["sleep", dxB, "r"], ["walk", dxC, "l"]);
      beat(2200, [sleep], ["sleep", dxB, "r"], ["sleep", dxC, "r"]);
      beat(t2, [sleep], ["sleep", dxB, "r"], ["walk", 0, "r"]);
      beat(t1, [sleep], ["walk", 0, "r"], ["idle", 0, "l"]);
      break;
    }
    case "yawn":
      for (let n = 0; n < team.length; n++) beat(1200, ...team.map((_, i) => [i === n ? "yawn" : "look"]));
      break;
    case "comfort":
      beat(720, [null], ["look"]);
      beat(travel, [null], ["walk", near]);
      beat(1100, ["pet"], ["hug", near, back, "pat"]);
      beat(travel, ["happy"], ["walk", 0, face]);
      break;
    case "jealous":
      beat(480, [null], ["look"]);
      beat(840, [null], ["sulk", 0, face]);
      beat(420, [null], ["look"]);
      break;
    case "train": {
      const out = stride > 0 ? "r" : "l";
      for (const returning of [false, true]) {
        const right = (stride > 0) !== returning;
        const order = right ? [2, 1, 0] : [0, 1, 2];
        for (let n = 0; n < 5; n++) beat(210, ...order.map(delay => {
          const fraction = Math.max(0, Math.min(1, (n + 1 - delay) / 3));
          const walking = n >= delay && n < delay + 3;
          const progress = returning ? 1 - fraction : fraction;
          return [walking ? "walk" : "look", progress === 0 ? 0 : stride * progress, returning ? opposite(out) : out];
        }));
      }
      break;
    }
    case "blanket":
      beat(travel, [sleep], ["walk", near, back, "carry"]);
      beat(840, [sleep, 0, face, "blanket"], ["look", near]);
      beat(travel, [sleep, 0, face, "blanket"], ["walk", 0, face]);
      beat(1600, [sleep, 0, face, "blanket"], ["idle"]);
      break;
    case "flower":
      beat(540, ["look", 0, back], ["look", 0, face]);
      beat(700, ["look", 0, face, "flower"], ["ask"]);
      beat(1100, ["happy"], ["nuzzle", 0, back, "flower"]);
      break;
    case "boo":
      beat(travel, ["look", 0, back], ["walk", close]);
      beat(720, ["wow", 0, face], ["happy", close]);
      beat(travel, ["ask", 0, face], ["walk", 0, face]);
      break;
    case "peekaboo":
      beat(travel, ["look", 0, back], ["walk", close]);
      beat(650, ["look", 0, back], ["blush", close, back]);
      beat(700, ["startled", 0, face], ["happy", close]);
      beat(750, ["happy", 0, face], ["happy", close]);
      beat(travel, ["happy", 0, face], ["walk", 0, face]);
      break;
    case "danceCopy":
      beat(900, ["special", 0, face], ["look", 0, back]);
      beat(900, ["happy", 0, face], ["special", 0, back]);
      beat(850, ["happy", 0, face], ["happy", 0, back]);
      break;
    case "crush":
      beat(travel, ["look", 0, back], ["walk", near, back, "flower"]);
      beat(900, ["happy", 0, face, "flower"], ["blush", near]);
      beat(travel, ["nuzzle", 0, face, "flower"], ["walk", 0, face]);
      break;
    default: return null;
  }
  return timeline(s, kind, team, steps, now, face, back);
}

// Direct stack reactions are not ambient pair scenes. Keep the real on/lift
// chain intact and let a cheer travel from the base to the highest rider.
export function stackWelcome(s, m, now) {
  const team = M.groupOf(s, m);
  if (team.length < 2) return null;
  const steps = [{ ms: M.FALL, poses: team.map(o => [null, 0, o.face]) }];
  const delay = Math.max(85, Math.min(180, Math.round(900 / team.length)));
  for (let n = 0; n < team.length; n++) {
    steps.push({ ms: n === team.length - 1 ? 850 : delay,
      poses: team.map((o, i) => [i <= n ? (i % 2 ? "nuzzle" : "happy") : "look", 0, o.face]) });
  }
  return timeline(s, "stack", team, steps, now, m.face, m.face);
}

export function valid(scene, s) {
  if (scene.kind === "stack") {
    const current = M.groupOf(s, scene.team[0]);
    return scene.width === s.width && scene.height === s.h && current.length === scene.team.length
      && scene.team.every((m, i) => m === current[i] && s.list.includes(m) && !m.held && !m.warp);
  }
  return scene.width === s.width && scene.height === s.h && !s.signature && !s.charm
    && !s.encounter && !s.encounters?.length && scene.team[0].asleep === scene.sleeping
    && scene.team.every((m, i) => s.list.includes(m) && still(s, m)
      && (m.serial === scene.serials[i] || (i === 0 && ["comfort", "jealous"].includes(scene.kind) && m.clip === "idle")));
}

export function advance(scene, now) {
  if (now < scene.at) return scene;
  if (++scene.index >= scene.steps.length) return null;
  scene.began = now;
  scene.at = now + scene.steps[scene.index].ms;
  return scene;
}

export function pose(scene, m) {
  if (!scene) return null;
  const i = scene.team.indexOf(m);
  if (i < 0) return null;
  const { ms, poses } = scene.steps[scene.index];
  const [action, dx = 0, face = i ? scene.back : scene.face, prop] = poses[i];
  const gesture = GESTURES[action];
  const from = scene.steps[scene.index - 1]?.poses[i][1] ?? 0;
  // Preserve the native walk/sleep loop across adjacent beats.
  return { action, gesture, clip: gesture?.clip ?? action, dx, from, face, prop, ms, key: `${scene.kind}-${action}-${face}` };
}

export function offsetAt(scene, m, now) {
  const p = pose(scene, m);
  if (!p) return null;
  const t = Math.max(0, Math.min(1, (now - scene.began) / p.ms));
  return p.from + (p.dx - p.from) * t;
}

export function catchAt(scene, m, now) {
  m.x += offsetAt(scene, m, now) ?? 0;
}
