// Tests for the usage meter: the collector's parsers/aggregation and the sidebar's
// display helpers. No Herdr needed:
//
//     node test/usage.test.mjs

import * as C from "./../mods/office-agents/usage-collect.mjs";
import * as U from "./../mods/office-agents/usage.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;

const PRICES = { "claude-sonnet-4-5": { input: 3, output: 15 }, "gpt-5.1-codex": { input: 1.25, output: 10 } };

// claude lines
const claudeLine = { type: "assistant", timestamp: "2026-12-06T03:00:00Z", message: { id: "m1", model: "claude-sonnet-4-5", usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200 } } };
const ev = C.claudeUsage(claudeLine);
ok(ev && ev.cli === "claude" && ev.input === 100 && ev.cacheRead === 1000, "claude line parsed");
ok(C.claudeUsage({ type: "user" }) === null, "non-assistant line ignored");
ok(C.tokensOf(ev) === 1350, "tokens sum all four kinds");
// cost: (100*3 + 50*15 + 1000*0.3 + 200*3.75) / 1e6
ok(near(C.costOf(ev, PRICES), (300 + 750 + 300 + 750) / 1e6), "claude cost with cache defaults");
ok(C.costOf({ ...ev, model: "mystery" }, PRICES) === null, "unpriced model -> null cost");

// codex lines
const codexLine = { type: "event_msg", timestamp: "2026-12-06T04:00:00Z", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 100 } } } };
const cev = C.codexUsage(codexLine, "gpt-5.1-codex");
ok(cev && cev.input === 600 && cev.cacheRead === 400 && cev.output === 100, "codex cached split out of input");
ok(C.codexUsage({ type: "event_msg", payload: { type: "other" } }, "x") === null, "non token_count ignored");

// aggregation
const days = C.aggregate([ev, cev, { ...ev, id: "m2", ts: "2026-12-05T03:00:00Z" }], PRICES);
ok(days.length === 2 && days[0].date === "2026-12-06", "days newest first");
ok(days[0].clis.claude.tokens === 1350 && days[0].clis.codex.tokens === 1100, "per-cli tokens");
ok(days[1].clis.claude.tokens === 1350, "second day separate");

// display helpers
ok(U.fmtTokens(999) === "999" && U.fmtTokens(12_300) === "12k" && U.fmtTokens(1_250_000) === "1.3M", "fmtTokens");
ok(U.fmtCost(null) === "—" && U.fmtCost(0.042) === "$0.042" && U.fmtCost(1.5) === "$1.50", "fmtCost");
const data = { days: C.aggregate([ev, cev, { ...ev, id: "m3", output: 5000, ts: "2026-12-04T03:00:00Z" }], PRICES) };
const today = C.dayKey("2026-12-06T05:00:00Z");
const rows = U.usageRows(data, today);
ok(rows.length === 2 && rows[0].cli === "claude", "rows: both CLIs, biggest first");
ok(rows[0].frac < 1 && rows[0].frac > 0, "frac is today's share of the busiest day");
ok(U.usageRows(data, "1999-01-01").length === 0, "no rows for a day with no usage");
ok(U.weekTip(rows[0]).includes("12-04"), "tooltip covers the week");

console.log(`usage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
