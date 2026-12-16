// What the docs claim, checked against the code, so prose cannot drift from it:
// paths and identifiers the docs name exist, tables match their sources, the
// "what it does on your machine" disclosure covers every network host and
// credential the code touches, and each mod stays inside its own folder.
//
//     node test/docs.test.mjs

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, resolve, relative, basename } from "node:path";
import { fileURLToPath } from "node:url";
import * as A from "../mods/office-agents/lib.js";
const { ROLES } = A;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const SKIP_DIRS = new Set([".git", "node_modules", ".worktrees", ".vendor", ".claude", ".cache", "__pycache__"]);
function walk(dir = root, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(relative(root, p));
  }
  return out;
}
const files = walk();
const docs = files.filter((f) => f.endsWith(".md"));
const sources = files.filter((f) => /^(mods|tools)\/.*\.(js|mjs|py|sh)$/.test(f) || f === "install.sh");
// Code without its comments (a "//" after ":" is a URL, not a comment).
const code = (text) => text.split("\n").filter((l) => !/^\s*(\/\/|\*|#)/.test(l)).map((l) => l.replace(/(^|[^:"'`\\])\/\/.*$/, "$1")).join("\n");
const sourceText = Object.fromEntries(sources.map((f) => [f, read(f)]));

// ---- every repo path and code identifier a doc names exists ----

const TOP = /(?:^|[\s`("'])((?:mods|tools|test|layouts|themes|docs)\/[\w./<>*{}-]*[\w>*}])/g;
const names = new Set(files.map((f) => basename(f)));
const EXTERNAL = new Set(["HC_SESSION", "XDG_STATE_HOME"]); // herdr-core's; the office does not read them
// These inputs are supplied by the caller to the examples, not read by a mod.
const EXAMPLE_INPUTS = new Map([
  ["adapters/claude/commands/office-swarm.md", new Set(["SWARM_TITLE", "SWARM_GOAL"])],
  ["skills/office-swarm/SKILL.md", new Set(["SWARM_COORDINATOR", "SWARM_TITLE", "SWARM_GOAL"])],
]);
for (const doc of docs) {
  const text = read(doc);
  for (const [, p] of text.matchAll(TOP)) {
    const fixed = /[<*{]/.test(p) ? dirname(p.split(/[<*{]/)[0] + "x") : p; // a pattern: its folder
    ok(existsSync(join(root, fixed)), `${doc}: names ${p}, which does not exist`);
  }
  for (const [, span] of text.matchAll(/`([^`\n]+)`/g)) {
    if (/^[\w.-]+\.(js|mjs|py|sh)$/.test(span)) ok(names.has(span), `${doc}: names \`${span}\`, no such file in the repo`);
    const id = span.match(/^([A-Za-z_][\w]*)(\(\))?$/);
    if (id && !EXTERNAL.has(id[1]) && !EXAMPLE_INPUTS.get(doc)?.has(id[1]) && (/[a-z][A-Z]/.test(id[1]) || /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(id[1]) || id[2])) {
      const re = new RegExp(`\\b${id[1]}\\b`);
      ok(Object.values(sourceText).some((t) => re.test(t)), `${doc}: names \`${span}\`, which no source file defines or uses`);
    }
  }
}

// ---- tables that copy code match it ----

// README's "Hires run without asking" table: one row per HIRE_FLAGS agent, its command as hired.
const readme = read("README.md");
for (const agent of Object.keys(A.HIRE_FLAGS)) ok(readme.includes("`" + A.hireCommand([agent])), `README hire table lacks \`${A.hireCommand([agent])}\``);
for (const [, cmd] of readme.matchAll(/^\|[^|]+\|\s*`([\w-]+)[^`]*`/gm)) ok(Object.hasOwn(A.HIRE_FLAGS, cmd), `README hire table lists ${cmd}, which HIRE_FLAGS does not know`);

// ART-PROMPTS' size table: every file it covers has that pixel size.
const pngSize = (p) => { const b = readFileSync(join(root, p)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
const sizeRows = [...read("docs/ART-PROMPTS.md").matchAll(/^\|\s*`([^`]+\.png)`\s*\|\s*(\d+x\d+)\s*\|/gm)];
ok(sizeRows.length >= 5, "ART-PROMPTS size table found");
for (const [, pattern, size] of sizeRows) {
  const re = new RegExp(`^${pattern.replace(/[.]/g, "\\.").replace(/<\w+>/g, "[\\w-]+")}$`);
  const hits = files.filter((f) => re.test(f));
  ok(hits.length > 0, `ART-PROMPTS: ${pattern} matches no file`);
  for (const f of hits) ok(pngSize(f) === size, `${f} is ${pngSize(f)}, ART-PROMPTS says ${size}`);
}

// install.sh installs, backs up and uninstalls exactly the mods in mods/.
const installMods = read("install.sh").match(/^MODS="([^"]+)"/m)[1].split(/\s+/).sort();
const repoMods = readdirSync(join(root, "mods")).filter((m) => statSync(join(root, "mods", m)).isDirectory()).sort();
ok(installMods.join() === repoMods.join(), `install.sh MODS (${installMods}) differs from mods/ (${repoMods})`);

// install.sh installs exactly the four office-swarm companion files, all sourced from this repo.
const swarmFilesRaw = read("install.sh").match(/^SWARM_FILES="([\s\S]*?)"/m)?.[1] ?? "";
const swarmFiles = swarmFilesRaw.trim().split(/\s+/).filter(Boolean).map((entry) => {
  const i = entry.indexOf(":");
  return [entry.slice(0, i), entry.slice(i + 1)];
});
ok(swarmFiles.length === 4, `install.sh SWARM_FILES has ${swarmFiles.length} entries, expected 4`);
for (const [src, dst] of swarmFiles) ok(existsSync(join(root, src)), `install.sh SWARM_FILES source missing: ${src}`);
const swarmDests = swarmFiles.map(([, dst]) => dst).sort();
const expectedSwarmDests = [
  ".agents/skills/office-swarm/SKILL.md",
  ".gemini/config/skills/office-swarm/SKILL.md",
  ".pi/agent/extensions/office-swarm.ts",
  ".claude/commands/office-swarm.md",
].sort();
ok(swarmDests.join() === expectedSwarmDests.join(), `install.sh SWARM_FILES destinations (${swarmDests}) differ from expected (${expectedSwarmDests})`);
ok(readme.includes("~/.gemini/config/skills/office-swarm/SKILL.md"), "README does not mention ~/.gemini/config/skills/office-swarm/SKILL.md");
ok(/four companion files/i.test(readme), "README does not say \"four companion files\"");
ok(!/three companion/i.test(readme), "README still says \"three companion\"");
const skillFm = read("skills/office-swarm/SKILL.md").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
const skillName = skillFm.match(/^name:\s*(\S+)\s*$/m)?.[1];
ok(Boolean(skillName), "SKILL.md frontmatter has no name");
for (const dst of swarmDests.filter((d) => d.endsWith("/SKILL.md"))) {
  ok(basename(dirname(dst)) === skillName, `SKILL.md name (${skillName}) does not match destination dir (${basename(dirname(dst))})`);
}
const staleInstaller = /\b(?:scripts\/install\.py|tests\/test_install\.py)\b/;
// The audit report under docs/ cites the retired upstream installer on purpose; everything else must not.
for (const doc of docs.filter((d) => d !== "docs/office-swarm-audit.md")) {
  ok(!staleInstaller.test(read(doc)), `${doc}: references the retired standalone upstream installer`);
}
for (const [f, text] of Object.entries(sourceText)) {
  ok(!staleInstaller.test(text), `${f}: references the retired standalone upstream installer`);
}
ok(!staleInstaller.test(read("mods/office-swarm/package.upstream.json")), "package.upstream.json references the retired standalone upstream installer");

// ---- the disclosure covers every network host and credential the code touches ----

const NETWORK = /\bfetch\s*\(|XMLHttpRequest|WebSocket|\bnet\.connect|\bhttps?\.(?:request|get)\s*\(|\bcurl\b|\bwget\b/;
const CREDENTIAL = /\.credentials\.json|cookie|\.netrc|id_rsa|id_ed25519/i;
const MAY_REACH_NETWORK = new Set(["mods/office-agents/usage-collect.mjs"]);
const hosts = new Set();
for (const [f, text] of Object.entries(sourceText)) {
  const body = code(text);
  ok(!NETWORK.test(body) || MAY_REACH_NETWORK.has(f), `${f} reaches the network itself; only ${[...MAY_REACH_NETWORK]} may (and README must say so)`);
  ok(!CREDENTIAL.test(body) || MAY_REACH_NETWORK.has(f), `${f} reads credentials; only ${[...MAY_REACH_NETWORK]} may (and README must say so)`);
  if (MAY_REACH_NETWORK.has(f)) for (const [, h] of body.matchAll(/https?:\/\/([\w.-]+)/g)) hosts.add(h);
}
ok(hosts.size > 0, "network hosts found in the collector");
for (const h of hosts) ok(readme.includes(h), `README does not disclose the network host ${h}`);
ok(readme.includes("~/.claude/.credentials.json"), "README does not disclose that the collector reads ~/.claude/.credentials.json");

// ---- each mod stays inside its folder; QuickJS mods use no Node ----

for (const f of sources.filter((s) => s.startsWith("mods/") && s.endsWith(".js"))) {
  const modDir = join(root, f.split("/").slice(0, 2).join("/"));
  const body = code(sourceText[f]);
  const IMPORTS = /^\s*(?:import|export)\s+[\w\s{},*$]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/gm;
  for (const [, ...alts] of body.matchAll(IMPORTS)) {
    const spec = alts.find(Boolean);
    if (!spec.startsWith(".")) { ok(["herdr", "gpui-kit", "gpui-base"].includes(spec), `${f} imports "${spec}", which Herdr does not provide`); continue; }
    const target = resolve(dirname(join(root, f)), spec);
    ok(target.startsWith(modDir + "/") && existsSync(target), `${f} imports ${spec}, outside its mod or missing (a mod can't import outside its folder)`);
  }
  ok(!/\brequire\s*\(|\bprocess\.|["']node:/.test(body), `${f} uses Node APIs; mods run in Herdr's QuickJS`);
}
for (const m of repoMods) {
  ok(existsSync(join(root, "mods", m, "mod.json")), `mods/${m} has no mod.json`);
  ok(/^\/\/ \S/.test(read(`mods/${m}/main.js`)), `mods/${m}/main.js does not open with a comment saying what it draws`);
}

// A tool run with a python3 that lacks Pillow says so and stops, rather than failing obscurely.
for (const f of sources.filter((s) => s.endsWith(".py") && /^\s*(from PIL|import PIL)/m.test(sourceText[s])))
  ok(/try:\n\s+from PIL import [^\n]+\nexcept ImportError( as \w+)?:\n\s+sys\.exit\(/.test(sourceText[f]), `${f} imports Pillow without the guard that names the fix`);

// ---- the boss's playbook uses the code's vocabulary ----

const playbook = read("mods/office-agents/boss.md");
const roleList = playbook.match(/`<role>` is one of ([^:]+?):/)?.[1].split(/,\s*|\s+or\s+/).map((s) => s.trim()).sort();
ok(roleList?.join() === [...ROLES].sort().join(), `playbook's <role> list (${roleList}) differs from ROLES (${ROLES})`);
const roleBullets = [...playbook.matchAll(/^\s+- \*\*(\w+)\*\*:/gm)].map((m) => m[1]).sort();
ok(roleBullets.join() === [...ROLES].sort().join(), `playbook's "What each role is for" (${roleBullets}) differs from ROLES`);
const stages = [...A.BOSS_STAGES, "waiting", "done"];
for (const s of stages) ok(playbook.includes(`\`${s}\``), `playbook does not name the stage \`${s}\``);
const readmeStages = readme.match(/`office\.stage`\s*\(([^)]*)\)/)?.[1] ?? "";
for (const s of stages) ok(readmeStages.includes(`\`${s}\``), `README's \`office.stage\` list does not name \`${s}\``);
for (const s of ["waiting", "done"]) {
  ok(readme.includes(`\`${s}\``), `README does not name the stage \`${s}\``);
  ok(A.bossBrief({ request: "x" }).includes(s), `bossBrief does not name the stage ${s}`);
}
const marks = A.parsePlan("a:ok;b:merged;c:skipped;d:stuck").map((p) => p.mark);
for (const m of marks) ok(playbook.includes(`:${m}`), `playbook does not name the plan mark :${m}`);
for (const [, m] of playbook.matchAll(/`:(\w+)`/g)) ok(marks.includes(m), `playbook names the plan mark :${m}, which parsePlan ignores`);
const cap = Number(playbook.match(/at most (\d+)\.\s+Mark a piece/)?.[1]);
ok(A.parsePlan(Array.from({ length: cap + 3 }, (_, i) => `p${i}`).join(";")).length === cap, `playbook's whiteboard cap (${cap}) differs from parsePlan's`);
const most = Number(playbook.match(/At most (\d+) hires working/)?.[1]);
ok(A.bossBrief({ request: "x" }).includes(`at most ${most} hires working`), `playbook's hire cap (${most}) differs from bossBrief's`);
const hireOpts = new Set([...read("mods/office-agents/hire.sh").matchAll(/^\s*(--[\w-]+)\)/gm)].map((m) => m[1]));
const usage = playbook.match(/sh <hire\.sh>[\s\S]*?<<'EOF'/)?.[0] ?? "";
for (const [, opt] of usage.matchAll(/\s(--[\w-]+)/g)) ok(hireOpts.has(opt), `playbook passes ${opt} to hire.sh, which hire.sh does not take`);

// ---- attribution and task progress docs ----

const SWARM_COMMIT = "743b4d004275737c536389d9c80d315cb6d23206";
for (const doc of ["NOTICE", "README.md"]) {
  const text = read(doc);
  ok(text.includes("shentry") && text.includes("MIT") && text.includes(SWARM_COMMIT),
    `${doc}: missing herdr-swarm attribution (shentry, MIT, pinned commit ${SWARM_COMMIT})`);
  ok(text.includes("github.com/shentry/herdr-swarm"), `${doc}: missing herdr-swarm upstream URL`);
}
ok(/Task progress/.test(readme), "README does not describe task progress");
ok(/Working, Waiting, Paused and Done/.test(readme), "README does not explain the task status badge");

console.log(`docs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
