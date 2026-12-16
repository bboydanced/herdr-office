import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("../install.sh", import.meta.url));

test("Office menu upgrade backs up retired mods and data; uninstall removes leftovers", (t) => {
  const root = mkdtempSync(join(tmpdir(), "office-menu-install-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "user"), app = join(home, ".config", "herdr-app"), bin = join(root, "bin");
  mkdirSync(bin);
  // Stub only the external app; the real installer operates on this isolated home.
  const log = join(root, "commands");
  writeFileSync(join(bin, "herdr-app"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$OFFICE_TEST_LOG"\n', { mode: 0o755 });
  const env = { ...process.env, HOME: home, HERDR_APP_HOME: app, OFFICE_TEST_LOG: log, PATH: `${bin}:${process.env.PATH}` };
  const install = (...flags) => execFileSync("bash", [installer, ...flags], { env, encoding: "utf8" });
  const retired = ["mods/office-add", "data/office-add", "mods/office-new-menu", "data/office-new-menu"];
  const put = (rel, content = rel) => {
    const path = join(app, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  for (const dir of retired) put(`${dir}/custom.txt`);
  put("mods/office-agents/jobs.json", "personal jobs");
  put("mods/office-menu/old.txt", "old menu");

  const plan = install("--dry-run");
  for (const dir of retired) {
    assert.ok(plan.includes(`would back up: ${dir}`), dir);
    assert.ok(existsSync(join(app, dir)), dir);
  }
  assert.ok(!existsSync(log), "dry run did not call Herdr");
  assert.ok(!readdirSync(app).some((name) => name.startsWith("backup-office-")));

  install();
  const backups = readdirSync(app).filter((name) => name.startsWith("backup-office-"));
  assert.equal(backups.length, 1);
  for (const dir of retired) {
    assert.ok(!existsSync(join(app, dir)), dir);
    assert.equal(readFileSync(join(app, backups[0], dir, "custom.txt"), "utf8"), `${dir}/custom.txt`);
  }
  assert.equal(readFileSync(join(app, "mods/office-agents/jobs.json"), "utf8"), "personal jobs");
  assert.ok(existsSync(join(app, "mods/office-menu/main.js")));
  assert.equal(readdirSync(join(app, "mods")).filter((name) => name.startsWith("office-")).length, 12);
  assert.match(readFileSync(log, "utf8"), /do layout\.switch \{"name":"office"\}/);

  for (const dir of retired) put(`${dir}/custom.txt`);
  install("--uninstall");
  for (const dir of [...retired, "mods/office-menu"]) assert.ok(!existsSync(join(app, dir)), dir);
  assert.ok(existsSync(join(app, backups[0], "data/office-add/custom.txt")));
  assert.match(readFileSync(log, "utf8"), /do layout\.switch \{"name":"main"\}/);
});
