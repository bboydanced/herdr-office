// Office Life watches only the agent address/status pairs already exposed by
// Herdr. It owns no timer, terminal handle, persisted data or approval action.
import { stationaryScene } from "./friends.js";

const MINUTE = 60000;
const beat = (ms, action, prop = null) => ({ ms, action, prop });
const pairBeat = (ms, first, second) => ({ ms, roles: [first, second] });
const BREAK_SCENES = ["break", "coffeeBreak", "rainy", "meeting"];
const PAIR_SCENES = new Set(["team", "coffeeBreak", "rainy", "meeting"]);
const scripts = {
  hello: [beat(520, "look"), beat(1100, "happy", "wave")],
  work: [beat(500, "look", "laptop"), beat(1600, "type", "typing")],
  team: [beat(500, "look"), beat(1800, "type", "typing"), beat(480, "happy", "laptop")],
  idea: [beat(820, "look"), beat(1000, "happy", "bulb")],
  waiting: [beat(420, "look"), beat(1500, "idle", "hand")],
  finish: [beat(520, "look", "laptop"), beat(360, "idle", "closed"), beat(1080, "happy")],
  lunch: [beat(600, "look", "bento"), beat(1500, "sip", "bento"), beat(700, "happy")],
  coffee: [beat(800, "yawn"), beat(1800, "sip", "coffee")],
  break: [beat(900, "yawn"), beat(2300, "sleep", "blanket")],
  coffeeBreak: [beat(600, "look", "coffee"), beat(1500, "sip", "coffee"), beat(700, "happy", "coffee")],
  rainy: [beat(600, "look", "rain"), beat(1800, "idle", "umbrella"), beat(700, "happy", "umbrella")],
  meeting: [
    pairBeat(600, ["look", "board"], ["look", null]),
    pairBeat(1600, ["type", "board"], ["yawn", null]),
    pairBeat(1200, ["happy", "board"], ["sleep", null]),
    pairBeat(600, ["look", "board"], ["wow", null]),
  ],
};

export class OfficeLife {
  visible = false;
  working = new Set();
  waiting = false;
  workerTurn = 0;
  actorTurn = 0;
  breakTurn = 0;
  nextAt = 0;
  nextBreak = 0;

  // Remember just one recent completion. A disappearing agent, idle status,
  // or a stale 'done' at startup is not a completion event.
  observe(list, visible, now) {
    if (!visible) {
      if (this.visible) this.awayAt = now;
      this.visible = this.waiting = false;
      this.finished = null;
      this.working.clear();
      return false;
    }
    if (!this.visible) {
      this.idleSince = now;
      this.welcomeUntil = this.awayAt != null && now - this.awayAt >= MINUTE ? now + 20000 : 0;
      this.visible = true;
    }
    const blocked = list.some(a => a.status === "blocked");
    const raised = blocked && !this.waiting;
    if (raised) this.handShown = false;
    this.waiting = blocked;
    const done = list.find(a => a.status === "done" && this.working.has(a.address));
    if (done) this.finished = { address: done.address, until: now + 20000 };
    if (this.finished && (blocked || now >= this.finished.until || !list.some(a =>
      a.address === this.finished.address && a.status === "done"))) this.finished = null;
    this.working.clear();
    for (const a of list) if (a.status === "working") this.working.add(a.address);
    if (blocked || this.working.size) this.idleSince = now;
    return raised;
  }

  valid(kind) {
    if (!this.visible) return false;
    if (this.waiting || kind === "waiting") return this.waiting && kind === "waiting";
    if (kind === "team") return this.working.size > 1;
    if (kind === "work" || kind === "idea") return this.working.size > 0;
    if (kind === "finish") return Boolean(this.finished);
    return !this.working.size;
  }

  // Spend an existing social slot rather than adding a new stream of scenes.
  // A raised hand is the one exception: it can pre-empt the cooldown, once.
  start(s, now) {
    if (!this.visible) return null;
    const date = new Date(now), hour = date.getHours(), day = date.toDateString();
    let kind;
    if (this.waiting) {
      if (this.handShown) return null;
      kind = "waiting";
    } else if (this.finished && !this.finished.shown) kind = "finish";
    else if (now < this.nextAt) return null;
    else if (this.working.size > 1) kind = "team";
    else if (this.working.size) kind = this.workerTurn % 2 ? "idea" : "work";
    else if (now < this.welcomeUntil || (hour >= 6 && hour < 11 && this.greeted !== day)) kind = "hello";
    else if (hour >= 11 && hour < 14 && this.lunched !== day) kind = "lunch";
    else if ((hour >= 21 || hour < 6) && now >= (this.nextCoffee ?? 0)) kind = "coffee";
    else if (now - this.idleSince >= 2 * MINUTE && now >= this.nextBreak) {
      kind = BREAK_SCENES[this.breakTurn % BREAK_SCENES.length];
    }
    else return null;

    const count = PAIR_SCENES.has(kind) ? 2 : 1;
    const preferred = kind === "meeting" ? "dragon" : null;
    let scene = stationaryScene(s, kind, scripts[kind], now, this.actorTurn, count, preferred);
    if (!scene && kind === "team") scene = stationaryScene(s, "work", scripts.work, now, this.actorTurn, 1);
    else if (!scene && count === 2) scene = stationaryScene(s, "break", scripts.break, now, this.actorTurn, 1);
    if (!scene) return null;
    this.actorTurn++;
    this.nextAt = now + MINUTE;
    if (kind === "waiting") this.handShown = true;
    if (kind === "finish") this.finished.shown = true;
    if (kind === "hello") { this.greeted = day; this.welcomeUntil = 0; }
    if (kind === "work" || kind === "idea") this.workerTurn++;
    if (kind === "lunch") this.lunched = day;
    if (kind === "coffee") this.nextCoffee = now + 15 * MINUTE;
    if (BREAK_SCENES.includes(kind)) { this.breakTurn++; this.nextBreak = now + 2 * MINUTE; }
    return scene;
  }
}
