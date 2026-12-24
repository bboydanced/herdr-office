import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { ART } from "../mods/office-mascots/art/assets.js";
import * as M from "../mods/office-mascots/lib.js";
import * as F from "../mods/office-mascots/friends.js";
import * as P from "../mods/office-mascots/personality.js";
import { GESTURES, MOOD_ACTIONS, PET_ACTIONS, PLAIN_ACTIONS, moodAction, petAction, plainAction } from "../mods/office-mascots/actions.js";
import { CLIPS, SPECIES, pose } from "../tools/mascot-art.mjs";

test("V1/V2 actions are recipes, not per-species WebPs; gaze crops fit either facing", () => {
  for (const [name, recipe] of Object.entries(GESTURES)) {
    assert.ok(CLIPS[recipe.clip]);
    assert.ok(!CLIPS[name]);
    for (const kind of M.KINDS.filter((k) => !M.isPlain(k))) {
      const { clips, gaze } = ART.species[kind];
      assert.ok(clips[recipe.clip] && !clips[name]);
      for (const face of ["l", "r"]) {
        assert.ok(!existsSync(new URL(`../mods/office-mascots/art/${kind}-${name}-${face}.webp`, import.meta.url)));
        if (name !== "look") continue;
        const idle = pose(SPECIES[kind], { face }), shifted = pose(SPECIES[kind], { face, look: 1 });
        const x = face === "r" ? gaze.x : ART.w - gaze.x - gaze.w;
        const source = x - (face === "r" ? gaze.shift : -gaze.shift);
        assert.ok(source >= 0 && source + gaze.w <= ART.w && gaze.y + gaze.h <= ART.h);
        const cell = ART.w / idle[0].length;
        shifted.forEach((row, j) => row.forEach((tile, i) => {
          if (tile === idle[j][i]) return;
          assert.ok(i * cell >= x && i * cell < x + gaze.w && j * cell >= gaze.y && j * cell < gaze.y + gaze.h, `${kind} ${face}`);
        }));
      }
    }
  }
});

const stage = kinds => M.stage(420, 0, () => 0, 88, kinds);

test("every playing profile and gesture uses existing clips and icons", () => {
  const playable = M.KINDS.filter((k) => !M.isPlain(k));
  assert.deepEqual(Object.keys(P.PROFILES), playable);
  assert.deepEqual(Object.keys(PET_ACTIONS), playable);
  for (const plain of M.KINDS.filter(M.isPlain)) {
    const clips = ART.species[plain].clips;
    assert.ok(clips.idle && clips.walk);
    assert.equal(P.PROFILES[plain], undefined);
    assert.equal(PET_ACTIONS[plain], undefined);
    assert.ok(PLAIN_ACTIONS[plain], `${plain}: has a plain action recipe`);
    for (const [clip, def] of Object.entries(clips)) {
      if (!def.base) continue;
      const action = plainAction(plain, clip);
      assert.ok(action && action.clip === clip && action.layer === undefined, `${plain} ${clip}: virtual clip has a plain recipe`);
    }
    for (const recipe of Object.values(PLAIN_ACTIONS[plain])) {
      assert.ok(clips[recipe.clip], `${plain}: recipe clip ${recipe.clip} exists`);
      assert.equal(recipe.layer, undefined, `${plain}: plain recipes need no face layer`);
      for (const mark of recipe.marks) assert.ok(existsSync(new URL(`../mods/office-mascots/icons/${mark.icon}.svg`, import.meta.url)));
    }
  }
  for (const kind of playable) {
    const action = PET_ACTIONS[kind];
    assert.ok(ART.species[kind].clips[action.clip]);
    for (const mark of action.marks) assert.ok(existsSync(new URL(`../mods/office-mascots/icons/${mark.icon}.svg`, import.meta.url)));
    assert.ok(M.KINDS.includes(P.PROFILES[kind].pal));
  }
  for (const action of Object.values(MOOD_ACTIONS)) {
    assert.equal(action.clip, "idle");
    for (const mark of action.marks) assert.ok(existsSync(new URL(`../mods/office-mascots/icons/${mark.icon}.svg`, import.meta.url)));
  }
});

test("petting makes up after pokes, but a spell heart does not count as petting", () => {
  const s = stage(["cat"]), [m] = s.list;
  for (let i = 0; i < 5; i++) M.poke(s, m, 1000 + 100 * i, () => 0.5);
  assert.equal(P.mood(m, 1500), "grumpy");
  assert.equal(P.dwell(m, 1500, M.NUZZLE_WAIT), 1800);
  for (let i = 0; i < 10; i++) M.pet(s, m, 2000 + i * 500);
  assert.equal(petAction(m), PET_ACTIONS.cat);
  assert.equal(P.mood(m, 7000), "affectionate");
  assert.equal(P.dwell(m, 7000, M.NUZZLE_WAIT), 1000);
  M.play(m, "pet", 8000);
  assert.equal(petAction(m), null);
  assert.equal(P.mood(m, 32000), "calm");
  assert.equal(P.dwell(m, 2000000, M.NUZZLE_WAIT), M.NUZZLE_WAIT);
});

test("familiarity changes the draw without displacing a busy or sleeping neighbour", () => {
  const s = stage(["crab", "whale", "cat"]), [a, b, c] = s.list;
  const choose = () => F.start(s, "hug", 1000, b, null, () => 0.6).team[1];
  assert.equal(choose(), a);
  for (let n = 0; n < 2; n++) P.completed({ kind: "hug", team: [b, c] }, 100 + n);
  assert.equal(choose(), c);
  assert.equal(P.favorite(b, 1000), c.kind);
  assert.equal(P.favorite(c, 1000), b.kind);
  c.asleep = true;
  assert.equal(choose(), a);
  P.completed({ kind: "jealous", team: [b, a] }, 2000);
  assert.equal(P.mood(a, 2000), "jealous");
  assert.equal(P.favorite(b, 2000), c.kind);
  assert.equal(P.favorite(b, 700000), null);
});

test("personal history survives the existing stage and transit records", () => {
  const s = stage(["kiro", "muse"]), [a, b] = s.list;
  P.completed({ kind: "comfort", team: [a, b] }, 10);
  M.pet(s, a, 100);
  const revived = M.revive(JSON.parse(JSON.stringify(s)), 200, () => 0.5, { partial: true });
  const destination = stage(["crab"]);
  assert.ok(M.receiveFromPipe(destination, revived.list.find(m => m.kind === a.kind), 300));
  const visitor = destination.list.find(m => m.kind === a.kind);
  assert.equal(P.favorite(visitor, 300), "muse");
  assert.equal(P.mood(visitor, 300), "shy");
  assert.equal(P.dwell(visitor, 300, M.NUZZLE_WAIT), 1375);
});

test("idle mood gestures and friendly rival sparring stay lightweight", () => {
  const s = stage(["crab", "openclaw"]), [crab, claw] = s.list;
  assert.ok(P.isRival(crab, claw));
  assert.equal(moodAction(crab, "calm"), null);
  assert.equal(moodAction(crab, "happy"), MOOD_ACTIONS.happy);
  crab.asleep = true;
  assert.equal(moodAction(crab, "sleepy"), null);
  crab.asleep = false;
  for (let i = 0; i < 2; i++) P.sparred(crab, claw, 100 + i * 100);
  assert.equal(P.mood(crab, 300), "playful");
  assert.equal(P.mood(claw, 300), "playful");
  assert.equal(P.favorite(crab, 300), "openclaw");
  assert.equal(P.favorite(claw, 300), "crab");
});

test("V3 extensions: new moods, shaken, high-trust Gemini and Kiro-Jolly affinity", () => {
  const s = stage(["cat", "kiro", "muse"]), [cat, kiro, muse] = s.list;
  assert.equal(moodAction(cat, "lonely"), MOOD_ACTIONS.lonely);
  assert.equal(moodAction(cat, "bored"), MOOD_ACTIONS.bored);
  assert.equal(moodAction(cat, "excited"), MOOD_ACTIONS.excited);

  const baseCat = P.preference(kiro, cat, "hug", 100);
  for (let i = 0; i < 3; i++) M.pet(s, cat, 100 + i * 10);
  assert.equal(P.trust(cat, 200), 3);
  assert.ok(P.preference(kiro, cat, "hug", 200) > baseCat);

  assert.ok(P.preference(kiro, muse, "comfort", 200) > P.preference(cat, muse, "comfort", 200));

  P.completed({ kind: "danceCopy", team: [kiro, muse] }, 500);
  assert.equal(P.mood(kiro, 600), "excited");
  P.completed({ kind: "sleepPile", team: [cat, kiro, muse] }, 700);
  assert.equal(P.mood(cat, 800), "sleepy");

  P.shaken(cat, 900);
  assert.equal(P.mood(cat, 950), "startled");
});
