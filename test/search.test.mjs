// Tests for the Search tab's pure helpers in office-files/lib.js. No Herdr needed:
//
//     node test/search.test.mjs

import * as F from "./../mods/office-files/lib.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

// rg argv
const a = F.rgArgs({ query: "a b" });
ok(a.includes("--fixed-strings") && a[a.length - 2] === "a b" && a[a.length - 1] === ".", "literal by default, query after --");
const b = F.rgArgs({ query: "x", regex: true, word: true, ci: true, ignored: true });
ok(!b.includes("--fixed-strings") && b.includes("--word-regexp") && b.includes("--ignore-case") && b.includes("--no-ignore"), "toggles map to rg flags");

// parse rg --json
const line = (path, n, text) => JSON.stringify({ type: "match", data: { path: { text: path }, line_number: n, lines: { text: text + "\n" }, submatches: [] } });
const out = [line("./src/a.js", 3, "foo one"), JSON.stringify({ type: "summary", data: {} }), "not json", line("./src/a.js", 9, "foo two"), line("b.md", 1, "foo")].join("\n");
const r = F.parseRgJson(out);
ok(r.total === 3 && r.groups.length === 2 && r.groups[0].path === "src/a.js" && r.groups[0].hits.length === 2, "grouped by file, ./ stripped");
ok(r.groups[0].hits[0].line === 3 && r.groups[0].hits[0].text === "foo one", "line and text kept");
const capped = F.parseRgJson(Array.from({ length: 10 }, (_, i) => line("f", i + 1, "x")).join("\n"), 4);
ok(capped.total === 10 && capped.capped && capped.groups[0].hits.length === 4, "cap counts the rest");

// replace plan: dirty files are skipped, never touched
const plan = F.replacePlan(r.groups, { "src/a.js": "M" });
ok(plan.files.length === 1 && plan.files[0].path === "b.md" && plan.skipped.length === 1 && plan.skipped[0].count === 2, "dirty file skipped with its count");
ok(F.replacePlan(r.groups, {}).files.length === 2, "all clean -> all replaceable");
ok(F.replacePlan(null, {}).files.length === 0, "no results -> empty plan");
ok(F.replacePlan([{ path: "node_modules/x/a.js", hits: [{}] }, { path: "b.md", hits: [{}] }], { "node_modules/": "M" }).skipped[0]?.path === "node_modules/x/a.js", "a file under a marked folder is skipped");

// perl program: literal quoting, word wrap, flags, env-only values
const D = "\u0001";
ok(F.perlProg({}) === `s${D}\\Q$ENV{Q}\\E${D}$ENV{R}${D}g`, "literal program");
ok(F.perlProg({ regex: true, word: true, ci: true }).startsWith(`s${D}\\b(?:$ENV{Q})\\b${D}`) && F.perlProg({ regex: true, ci: true }).endsWith(`${D}gei`), "regex + word + ci program");
ok(!F.perlProg({}).includes("/"), "no slash delimiter to break");

// The real thing, where perl is: groups expand with regex, text stays literal without it,
// and a replacement can never run code.
{
  const { spawnSync } = await import("node:child_process");
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  if (spawnSync("perl", ["-v"]).status === 0) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "office-replace-"));
    const run = (text, q, r, opts) => {
      const f = path.join(dir, "f.txt");
      fs.writeFileSync(f, text);
      const res = spawnSync("sh", ["-c", F.REPLACE, "t", q, r, F.perlProg(opts), f], { encoding: "utf8" });
      return res.status === 0 ? fs.readFileSync(f, "utf8") : `ERR ${res.stderr}`;
    };
    ok(run("foo(a, b)\nfoo(c, d)\n", "foo\\((\\w+), (\\w+)\\)", "bar($2, $1)", { regex: true }) === "bar(b, a)\nbar(d, c)\n", "regex: $1/$2 swap groups");
    ok(run("v1 v2\n", "v(\\d)", "w${1}0 [$0] $$", { regex: true }) === "w10 [v1] $ w20 [v2] $\n", "regex: ${1}, $0 and $$");
    ok(run("a.b a.b\n", "a.b", "$1/x", {}) === "$1/x $1/x\n", "literal: dots and $1 taken as text");
    ok(run("x\n", "x", "@{[ `echo pwned` ]}", { regex: true }) === "@{[ `echo pwned` ]}\n", "regex: the replacement is text, never code");
    // The same through the panel's own call site (main.js builds the sh args), so lib.js and
    // main.js cannot drift apart: what Confirm really runs expands groups and stays literal.
    const mainSrc = fs.readFileSync(new URL("../mods/office-files/main.js", import.meta.url), "utf8");
    const call = mainSrc.match(/\[\s*"-c",\s*REPLACE,\s*"office-search",\s*([^,]+?),\s*([^,]+?),\s*((?:[^()\]]|\((?:[^()]|\([^()]*\))*\))+?),\s*\.\.\.files/);
    ok(call, "main.js: the replace call site is where this test reads it");
    if (call) {
      const names = Object.keys(F).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k));
      const build = new Function(...names, "query", "armed", "opts", `return [${call[1]}, ${call[2]}, ${call[3]}];`);
      const viaPanel = (text, q, r, opts) => {
        const f = path.join(dir, "p.txt");
        fs.writeFileSync(f, text);
        const [qq, rr, prog] = build(...names.map((k) => F[k]), q, { repl: r, res: { query: q, opts } }, opts);
        const res = spawnSync("sh", ["-c", F.REPLACE, "office-search", qq, rr, prog, f], { encoding: "utf8" });
        return res.status === 0 ? fs.readFileSync(f, "utf8") : `ERR ${res.stderr}`;
      };
      ok(viaPanel("foo(a, b)\n", "foo\\((\\w+), (\\w+)\\)", "bar($2, $1)", { regex: true }) === "bar(b, a)\n", "panel: regex replace expands groups");
      ok(viaPanel("a.b\n", "a.b", "$1 $$", {}) === "$1 $$\n", "panel: literal replace stays literal");
    }
    fs.rmSync(dir, { recursive: true, force: true });
  } else console.log("(perl missing: replace runs skipped)");
}

console.log(`search: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
