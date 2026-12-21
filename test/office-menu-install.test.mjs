import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { repoModsAt } from "./repo-mods.mjs";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));

test("Office menu upgrade backs up retired mods and data; uninstall removes leftovers", (t) => {
  const root = mkdtempSync(join(tmpdir(), "office-menu-install-"));
  t.after(() => {
    const checkout = join(root, "repo with spaces");
    if (existsSync(checkout)) execFileSync("chmod", ["-R", "u+w", checkout]);
    rmSync(root, { recursive: true, force: true });
  });
  const generated = readFileSync(join(repo, ".gitignore"), "utf8").split(/\r?\n/)
    .filter((s) => s.startsWith("/mods/office-") && s.endsWith(".js"));
  assert.ok(generated.length > 0);
  // Exercise the real installer from a checkout without generated helpers.
  const clean = join(root, "repo with spaces");
  for (const path of ["install.sh", "tools/sync-shared.sh", "keys.json", "mods", "layouts", "themes", "backgrounds", "adapters", "extensions", "skills"]) {
    cpSync(join(repo, path), join(clean, path), { recursive: true });
  }
  for (const path of generated) rmSync(join(clean, path), { force: true });
  const excluded = ["gpui-kit.d.ts", "jsconfig.json", "__pycache__/swarm.pyc", "nested/stale.pyc", "nested/.DS_Store"];
  for (const name of excluded) {
    const file = join(clean, "mods/office-swarm", name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "local only");
  }
  const installer = join(clean, "install.sh");
  const home = join(root, "user"), app = join(home, ".config", "herdr-app"), bin = join(root, "bin");
  mkdirSync(bin);
  // Stub only the external app; the real installer operates on this isolated home.
  const log = join(root, "commands");
  writeFileSync(join(bin, "herdr-app"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$OFFICE_TEST_LOG"\n', { mode: 0o755 });
  const env = { ...process.env, HOME: home, HERDR_APP_HOME: app, OFFICE_TEST_LOG: log, PATH: `${bin}:${process.env.PATH}` };
  const install = (...flags) => execFileSync("bash", [installer, ...flags], { env, encoding: "utf8", stdio: "pipe" });
  const retired = ["mods/office-add", "data/office-add", "mods/office-new-menu", "data/office-new-menu"];
  const put = (rel, content = rel) => {
    const path = join(app, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  for (const dir of retired) put(`${dir}/custom.txt`);
  put("mods/office-agents/jobs.json", "personal jobs");
  put("mods/office-menu/old.txt", "old menu");

  const source = join(clean, "mods/office-agents/card.js");
  rmSync(source);
  assert.throws(() => install(), /missing or invalid/);
  assert.ok(!readdirSync(app).some((name) => name.startsWith("backup-office-")));
  assert.ok(existsSync(join(app, "mods/office-menu/old.txt")));
  cpSync(join(repo, "mods/office-agents/card.js"), source);
  execFileSync("chmod", ["-R", "a-w", clean]);
  const plan = install("--dry-run");
  for (const path of generated) assert.ok(!existsSync(join(clean, path)), path);
  for (const dir of retired) {
    assert.ok(plan.includes(`would back up: ${dir}`), dir);
    assert.ok(existsSync(join(app, dir)), dir);
  }
  assert.ok(!existsSync(log), "dry run did not call Herdr");
  assert.ok(!readdirSync(app).some((name) => name.startsWith("backup-office-")));

  const skill = join(home, ".agents/skills/office-boss/SKILL.md");
  const policy = join(dirname(skill), "agents/openai.yaml");
  const command = join(home, ".claude/commands/office-boss.md");
  assert.ok(!existsSync(skill));
  mkdirSync(dirname(skill), { recursive: true });
  writeFileSync(skill, "personal skill");
  assert.throws(() => install(), e => e.stdout.includes("REFUSED"));
  assert.ok(!existsSync(log), "companion preflight failed before making changes");
  install("--replace");
  for (const name of excluded) {
    assert.ok(!existsSync(join(app, "mods/office-swarm", name)), name);
    assert.ok(existsSync(join(clean, "mods/office-swarm", name)), name);
  }
  assert.ok(!existsSync(join(app, "mods/office-swarm/__pycache__")));
  assert.deepEqual(readFileSync(skill), readFileSync(join(repo, "skills/office-boss/SKILL.md")));
  assert.match(readFileSync(policy, "utf8"), /allow_implicit_invocation: false/);
  assert.deepEqual(readFileSync(command), readFileSync(join(repo, "adapters/claude/commands/office-boss.md")));
  for (const path of generated) assert.ok(!existsSync(join(clean, path)), path);
  const backups = readdirSync(app).filter((name) => name.startsWith("backup-office-"));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(app, backups[0], "swarm-companions/.agents/skills/office-boss/SKILL.md"), "utf8"), "personal skill");
  for (const dir of retired) {
    assert.ok(!existsSync(join(app, dir)), dir);
    assert.equal(readFileSync(join(app, backups[0], dir, "custom.txt"), "utf8"), `${dir}/custom.txt`);
  }
  assert.equal(readFileSync(join(app, "mods/office-agents/jobs.json"), "utf8"), "personal jobs");
  assert.ok(existsSync(join(app, "mods/office-menu/main.js")));
  const mods = (base) => readdirSync(join(base, "mods")).filter((m) => m.startsWith("office-")).sort();
  assert.deepEqual(mods(app), repoModsAt(repo));
  for (const path of generated) {
    const file = path.split("/").slice(3).join("/");
    assert.deepEqual(readFileSync(join(app, path)), readFileSync(join(repo, "mods/office-agents", file)), path);
  }
  assert.match(readFileSync(log, "utf8"), /do layout\.switch \{"name":"office"\}/);

  for (const dir of retired) put(`${dir}/custom.txt`);
  rmSync(command); // the source checkout was read-only
  writeFileSync(command, "customized command");
  rmSync(policy);
  symlinkSync(command, policy);
  assert.throws(() => install("--replace"), e => e.stdout.includes("symbolic link"));
  install("--uninstall");
  assert.equal(existsSync(skill), false);
  assert.equal(readFileSync(policy, "utf8"), "customized command");
  for (const dir of [...retired, "mods/office-menu"]) assert.ok(!existsSync(join(app, dir)), dir);
  assert.ok(existsSync(join(app, backups[0], "data/office-add/custom.txt")));
  assert.match(readFileSync(log, "utf8"), /do layout\.switch \{"name":"main"\}/);
});
