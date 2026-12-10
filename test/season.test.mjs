// Tests for holiday dates and Santa hats, with a stand-in gpui-kit for the figures.
import { readFileSync } from "node:fs";
import { holidays } from "../mods/office-agents/season.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

const mock = `
const div = () => {
  const n = { s: {}, kids: [] };
  const kid = (c) => c?.__node ?? { s: { text: String(c) }, kids: [] };
  const api = new Proxy({}, { get: (_t, k) => {
    if (k === "__node") return n;
    if (k === "child") return (c) => { n.kids.push(kid(c)); return api; };
    if (k === "children") return (cs) => { for (const c of cs) n.kids.push(kid(c)); return api; };
    return (...a) => { n.s[k] = a.length === 0 ? true : a[0]; return api; };
  } });
  return api;
};
`;
const figSrc = readFileSync(new URL("../mods/office-agents/figure.js", import.meta.url), "utf8");
const F = await import(`data:text/javascript,${encodeURIComponent(figSrc.replace(/^import \{ div \} from "gpui-kit";$/m, mock))}`);
const walk = (n, f) => { f(n); for (const k of n.kids) walk(k, f); };

const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi);
for (const [d, want] of [[at(2026, 11, 30), false], [at(2026, 12, 1, 0), true], [at(2026, 12, 25), true], [at(2026, 12, 31, 23, 59), true],
  [at(2027, 1, 1), true], [at(2027, 1, 6, 23, 59), true], [at(2027, 1, 7, 0), false], [at(2027, 7, 4), false]]) {
  ok(holidays(d) === want, `holidays(${d.toString().slice(4, 21)}) is ${want}`);
}

const theme = { working: "#8aadf4", blocked: "#ed8796", done: "#a6da95" };
const colours = (node) => { const c = new Set(); walk(node, (n) => { if (n.s.bg) c.add(n.s.bg); }); return c; };
const RED = "#e0474c", CAP = "#8fc1ea";
for (const job of Object.keys(F.LOOKS)) {
  for (const st of ["working", "blocked", "done", "idle"]) {
    const plain = colours(F.deskFigure("d", job, st, 108, 90, theme).__node);
    const hat = colours(F.deskFigure("d", job, st, 108, 90, theme, { hat: true }).__node);
    ok(!plain.has(RED) && hat.has(RED), `${job} ${st}: a hat only when asked`);
    if (F.LOOKS[job].cut === "cap") ok(plain.has(CAP) && !hat.has(CAP), `${job} ${st}: the cap comes off for the hat`);
  }
}
ok(!colours(F.deskFigure("d", null, "idle", 108, 90, theme, { hat: true }).__node).has(RED), "an empty desk: no hat on the chair");
for (const st of ["working", "blocked", "done", "idle", "cast"]) {
  ok(!colours(F.bossFigure("b", st, 64, 88).__node).has(RED) && colours(F.bossFigure("b", st, 64, 88, { hat: true }).__node).has(RED), `the boss ${st}: a hat only when asked`);
}
ok(!colours(F.bustFigure("p", "developer", 88).__node).has(RED), "portraits keep no hat");
ok(readFileSync(new URL("../mods/office-workflows/figure.js", import.meta.url), "utf8") === figSrc, "office-workflows/figure.js is a verbatim copy");

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
