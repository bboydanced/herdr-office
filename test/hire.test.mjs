// hire.sh against a fake hc: request shape, JSON-RPC unwrapping and fallbacks.
//
//     node --test test/hire.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HIRE = fileURLToPath(new URL("../mods/office-agents/hire.sh", import.meta.url));
const FAKE_HC = `#!/bin/sh
if [ "$1" = "get" ]; then
  printf '%s\\n' "$HC_FAKE_GET"
elif [ "$1" = "connect" ]; then
  cat > "$HC_FAKE_CAPTURE"
  printf '%s\\n' "$HC_FAKE_REPLY"
else
  exit 2
fi
`;

function runHire({ args = [], input = "", reply = "", cols = 160, rows = 40 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hire-test-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "hc"), FAKE_HC, { mode: 0o755 });
    const capture = join(dir, "request.json");
    const path = `${bin}:${process.env.PATH ?? ""}`;
    const r = spawnSync("sh", [HIRE, ...args], {
      input,
      encoding: "utf8",
      cwd: dir,
      env: {
        ...process.env,
        PATH: path,
        HC_TERMINAL_ID: "t1",
        HC_FAKE_GET: JSON.stringify({ cols, rows }),
        HC_FAKE_CAPTURE: capture,
        HC_FAKE_REPLY: reply,
      },
    });
    let captured = null;
    try { captured = JSON.parse(readFileSync(capture, "utf8")); } catch {}
    return { ...r, captured, path };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("hire.sh sends terminal.run with parent, labels, clamped size and escaped task; unwraps result", () => {
  const task = 'Line "one" with \\ backslash\nsecond\tline';
  const result = { address: "t2", argv: ["claude", "--dangerously-skip-permissions", task], first_message: { sent: true } };
  const reply = JSON.stringify({ jsonrpc: "2.0", id: 1, result });
  const r = runHire({
    args: ["--name", "developer-nav", "--task", "fix nav", "--piece", "nav", "--cwd", "/proj/my app", "claude", "--dangerously-skip-permissions"],
    input: task,
    reply,
    cols: 160,
    rows: 40,
  });
  assert.equal(r.status, 0, r.stderr);
  const shown = JSON.parse(r.stdout);
  assert.deepEqual(shown, result);
  assert.ok(!("jsonrpc" in shown));
  assert.ok(r.captured);
  assert.equal(r.captured.jsonrpc, "2.0");
  assert.equal(r.captured.id, 1);
  assert.equal(r.captured.method, "terminal.run");
  const p = r.captured.params;
  assert.deepEqual(p.argv, ["claude", "--dangerously-skip-permissions", task]);
  assert.equal(p.name, "developer-nav");
  assert.equal(p.cwd, "/proj/my app");
  assert.equal(p.caller, "t1");
  assert.equal(p.parent, "t1");
  assert.equal(p.no_notify, true);
  assert.deepEqual(p.labels, { "office.task": "fix nav", "office.piece": "nav" });
  assert.deepEqual(p.size, { cols: Math.floor(160 / 2) - 1, rows: 40 });
  assert.ok(p.size.cols >= 60 && p.size.rows >= 10);
  assert.equal(p.env.PATH, r.path);
});

test("hire.sh clamps size to at least 60 columns and 10 rows", () => {
  const r = runHire({ args: ["--name", "dev-a", "office-claude"], input: "do it", reply: '{"address":"t2"}', cols: 100, rows: 5 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.captured.params.argv, ["office-claude", "do it"]);
  assert.deepEqual(r.captured.params.size, { cols: 60, rows: 10 });
  assert.deepEqual(r.captured.params.labels, {});
});

test("hire.sh unwraps JSON-RPC with whitespace and reordered fields", () => {
  const result = { address: "t2", note: 'braces } and "quotes"' };
  const reply = `{"id": 1, "jsonrpc": "2.0", "result": ${JSON.stringify(result)}}`;
  const r = runHire({ args: ["--name", "dev-a", "claude"], input: "task", reply });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), result);
});

test("hire.sh prints a raw result or unexpected output unchanged", () => {
  const raw = JSON.stringify({ address: "t2", argv: ["claude"], first_message: { sent: true } });
  let r = runHire({ args: ["--name", "dev-a", "claude"], input: "task", reply: raw });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), raw);
  r = runHire({ args: ["--name", "dev-a", "claude"], input: "task", reply: "not json" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "not json");
});

test("hire.sh prints an error envelope and exits non-zero", () => {
  const err = JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "bad params" } });
  const r = runHire({ args: ["--name", "dev-a", "claude"], input: "task", reply: err });
  assert.equal(r.status, 1);
  assert.equal(r.stdout.trim(), err);
  assert.match(r.stdout, /bad params/);
});