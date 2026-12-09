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
ok(C.priceOf("claude-sonnet-4-5-20250929", PRICES) === PRICES["claude-sonnet-4-5"] && C.priceOf("claude-sonnet-4-5@20250929", PRICES) === PRICES["claude-sonnet-4-5"], "dated snapshot ids take the family price");
ok(C.priceOf("claude-opus-4-20250514", { "claude-opus-4-0": PRICES["claude-sonnet-4-5"] }) !== null, "claude-opus-4 maps to the -0 key");
ok(C.priceOf("gpt-5.1-codex-mini", PRICES) === null, "no prefix guessing: a mini is not priced as its parent");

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

// agy transcripts
const agyStep = { type: "PLANNER_RESPONSE", created_at: "2026-12-06T06:00:00Z", input_tokens: 800, cache_read_tokens: 5000, output_tokens: 120 };
const aev = C.agyUsage(agyStep, "gemini-4-neon");
ok(aev && aev.cli === "agy" && aev.input === 800 && aev.cacheRead === 5000 && C.tokensOf(aev) === 5920, "agy step parsed, input is the uncached part");
ok(C.agyUsage({ type: "PLANNER_RESPONSE", created_at: "2026-12-06T06:00:00Z" }, "x") === null, "agy step without native counters skipped, not estimated");
ok(C.agyUsage({ type: "USER_INPUT", input_tokens: 5 }, "x") === null, "non-planner step ignored");
ok(C.agyModelKey("Gemini 3.1 Pro (High)") === "gemini-3.1-pro" && C.agyModelKey("Gemini 4 Neon") === "gemini-4-neon", "model keys normalised");
const sel = { type: "USER_INPUT", content: "changed setting `Model Selection` from Gemini 4 Neon to Gemini 3.1 Pro (High). Next" };
ok(C.agyModelFrom(sel, null) === "gemini-3.1-pro", "model tracked from the selection line");
ok(C.agyModelFrom({ type: "USER_INPUT", content: "hello" }, "gemini-4-neon") === "gemini-4-neon", "model kept when no selection line");
const adays = C.aggregate([aev], { "gemini-4-neon": { input: 3, output: 15, cacheRead: 0.15 } });
ok(adays[0].clis.agy.tokens === 5920 && near(adays[0].clis.agy.cost, (800 * 3 + 120 * 15 + 5000 * 0.15) / 1e6), "agy aggregates with gemini prices");

// the status bar payload: compact items, detail in the tooltip, latest-day fallback
const bar = U.usageBar(data, today);
ok(bar && bar.label === "TOTAL · TODAY" && bar.items.length === 2 && bar.items[0].text.includes("·"), "bar: today, formatted items");
ok(bar.items[0].tip.includes("claude-sonnet-4-5") && bar.items[0].tip.includes("7 days"), "bar tooltip: models and the week");
const old = U.usageBar(data, "2026-12-07");
ok(old && old.label === "TOTAL · 12-06" && old.items.length === 2, "bar: falls back to the latest day, labelled by date");
ok(U.usageBar({ days: [] }, today) === null && U.usageBar(null, today) === null, "bar: null when nothing was collected");

// codex rate limits: newest wins, resets normalise, tooltip shows them
const limObj = { type: "event_msg", timestamp: "2026-12-06T05:00:00Z", payload: { type: "token_count", info: { rate_limits: { primary: { used_percent: 42, window_minutes: 300, resets_at: 1765000000 }, secondary: { used_percent: 18, window_minutes: 10080, resets_at: "2026-12-08T09:00:00Z" } } } } };
const lim = C.codexLimits(limObj);
ok(lim && lim.primary.usedPct === 42 && lim.primary.resetsAt.startsWith("20") && lim.secondary.windowMins === 10080, "codex limits parsed and normalised");
ok(C.codexLimits(claudeLine) === null && C.codexLimits({ type: "event_msg", payload: { type: "token_count", info: {} } }) === null, "no limits -> null");
const withLim = { days: data.days, limits: { codex: lim } };
const codexItem = U.usageBar(withLim, today).items.find((i) => i.cli === "codex");
ok(codexItem.tip.includes("5h: 58% left") && codexItem.tip.includes("Week: 82% left"), "bar tooltip: remaining per window, with resets");
ok(codexItem.quota && codexItem.quota.pct === 58 && codexItem.quota.tag === "5h" && codexItem.quota.tone === "ok", "bar chip: binding window's remaining %, tagged");
ok(U.fmtReset(new Date(Date.now() + 2 * 3600_000).toISOString()).includes(":"), "fmtReset: today is a bare time");

// the headline is the machine total, and every app carries its brand mark
ok(bar.total.tokens === 2450 && Math.abs(bar.total.cost - 0.0039) < 1e-9 && bar.total.tip.includes("Machine total"), "bar total: summed across apps, scope stated");
ok(bar.items.every((i) => i.icon && i.icon.endsWith(".svg")), "bar items: brand icons for the official apps");

// claude quota sources: the statusline cache and the OAuth usage API shape
const sc = C.parseStatuslineCache(JSON.stringify({ fiveHour: 30, fiveHourResets: 1765000000000, sevenDay: 12, sevenDayResets: "2026-12-08T09:00:00Z" }));
ok(sc && sc.primary.usedPct === 30 && sc.primary.windowMins === 300 && sc.secondary.windowMins === 10080, "statusline cache parsed");
ok(C.parseStatuslineCache("nope") === null && C.parseStatuslineCache("{}") === null, "statusline cache: junk -> null");
const api = C.claudeLimitsFromApi({ five_hour: { utilization: 45, resets_at: "2026-12-06T09:00:00Z" }, seven_day: { utilization: 20, resets_at: "2026-12-08T09:00:00Z" }, seven_day_sonnet: { utilization: 5, resets_at: "2026-12-08T09:00:00Z" } });
ok(api && api.primary.usedPct === 45 && api.models?.[0]?.name === "Sonnet", "oauth usage api parsed, per-model week kept");
const claudeItem = U.usageBar({ days: data.days, limits: { claude: api } }, today).items.find((i) => i.cli === "claude");
ok(claudeItem.quota?.pct === 55 && claudeItem.tip.includes("Sonnet week: 95% left"), "claude chip + tooltip from api quota");

// collect(): a spark limit is the model's own, and the statusline cache is picked up
{
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "usage-home-"));
  const sess = path.join(home, ".codex", "sessions", "2026", "12", "06");
  fs.mkdirSync(sess, { recursive: true });
  const line = (rl) => JSON.stringify({ type: "event_msg", timestamp: "2026-12-06T05:00:00Z", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10, output_tokens: 5 }, rate_limits: rl } } });
  const lineNow = (rl) => JSON.stringify({ type: "event_msg", timestamp: "2026-12-06T05:00:00Z", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10, output_tokens: 5 } }, rate_limits: rl } });
  fs.writeFileSync(path.join(sess, "s.jsonl"), [
    lineNow({ primary: { used_percent: 10, window_minutes: 300, resets_at: 1765000000 }, secondary: { used_percent: 4, window_minutes: 10080, resets_at: 1765600000 }, limit_id: "codex", plan_type: "plus", credits: { has_credits: false, unlimited: false, balance: "0" } }),
    line({ primary: { used_percent: 3, window_minutes: 300, resets_at: 1765000000 }, limit_id: "spark", limit_name: "Spark" }),
  ].join("\n"));
  const sl = path.join(home, ".claude", "statusline");
  fs.mkdirSync(sl, { recursive: true });
  fs.writeFileSync(path.join(sl, ".usage-cache.json"), JSON.stringify({ fiveHour: 25, fiveHourResets: 1765000000000, sevenDay: 10, sevenDayResets: 1765300000000 }));
  const got = await C.collect(home, 8, PRICES);
  ok(got.limits?.codex?.primary?.usedPct === 10 && got.limits?.codexOwn?.name === "Spark", "collect: account vs own-model limits separated");
  ok(got.schema === 2 && got.limits?.codex?.planType === "plus" && got.limits?.codex?.secondary?.windowMins === 10080, "collect: schema 2, plan and weekly window from payload.rate_limits");
  ok(got.limits?.claude?.primary?.usedPct === 25, "collect: claude quota from the statusline cache");
  fs.rmSync(home, { recursive: true, force: true });
}

// incremental reading: only new lines are read, an unfinished line is not counted twice,
// a rewritten file is read again, and the cached result equals a fresh read
{
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-scan-"));
  const f = path.join(dir, "s.jsonl");
  const msg = (id, out) => JSON.stringify({ ...claudeLine, message: { ...claudeLine.message, id, usage: { ...claudeLine.message.usage, output_tokens: out } } });
  fs.writeFileSync(f, msg("a", 1) + "\n" + msg("b", 2) + "\n");
  let e = C.scanFile(f, "claude");
  ok(C.entryEvents(e).length === 2 && e.offset === fs.statSync(f).size, "scan: two lines, read to the end");
  fs.appendFileSync(f, msg("c", 3) + "\n" + msg("d", 4));
  e = C.scanFile(f, "claude", e);
  ok(C.entryEvents(e).map((x) => x.id).join() === "a,b,c,d" && e.tail.length === 1, "scan: appended line read, unfinished last line held as tail");
  fs.appendFileSync(f, "\n");
  e = C.scanFile(f, "claude", e);
  ok(C.entryEvents(e).map((x) => x.id).join() === "a,b,c,d" && e.tail.length === 0, "scan: the finished line is counted once");
  ok(C.scanFile(f, "claude", e) === e, "scan: an unchanged file is not read");
  // (Its size differs: the same size within the same millisecond would pass for unchanged,
  // which append-only logs never meet.)
  fs.writeFileSync(f, msg("z", 9) + "\n" + msg("y", 8) + "\n" + msg("x", 7) + "\n" + msg("w", 6) + "\n" + msg("v", 5) + "\n");
  e = C.scanFile(f, "claude", e);
  ok(C.entryEvents(e).map((x) => x.id).join() === "z,y,x,w,v", "scan: a rewritten file is read from the start");
  const cx = path.join(dir, "c.jsonl");
  fs.writeFileSync(cx, JSON.stringify({ type: "turn_context", payload: { model: "gpt-5.1-codex" } }) + "\n");
  let ce = C.scanFile(cx, "codex");
  fs.appendFileSync(cx, JSON.stringify(codexLine) + "\n");
  ce = C.scanFile(cx, "codex", ce);
  ok(C.entryEvents(ce)[0]?.model === "gpt-5.1-codex", "scan: the model carried over from the earlier read");
  // collect() with a cache home: twice the same as without one
  const home = path.join(dir, "home"), app = path.join(dir, "app");
  fs.mkdirSync(path.join(home, ".claude", "projects", "p"), { recursive: true });
  fs.mkdirSync(path.join(app, "data", "office-agents"), { recursive: true });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(home, ".claude", "projects", "p", "s.jsonl"), [msg("m1", 5), msg("m2", 6), msg("m1", 5)].map((l) => l.replace(claudeLine.timestamp, now)).join("\n") + "\n");
  process.env.OFFICE_USAGE_QUOTA = "0";
  const plain = await C.collect(home, 8, PRICES);
  const first = await C.collect(home, 8, PRICES, { appHome: app });
  const second = await C.collect(home, 8, PRICES, { appHome: app });
  delete process.env.OFFICE_USAGE_QUOTA;
  ok(JSON.stringify(plain.days) === JSON.stringify(first.days) && JSON.stringify(first.days) === JSON.stringify(second.days) && plain.days[0].clis.claude.tokens === 2 * (100 + 1000 + 200) + 11, "collect: cached runs match a plain read, duplicates still dropped");
  ok((fs.statSync(path.join(app, "data", "office-agents", "usage-files-cache.json")).mode & 0o777) === 0o600, "collect: the file cache is private");
  // OFFICE_USAGE_QUOTA=0 keeps every quota probe off the network, Claude's OAuth one too.
  fs.writeFileSync(path.join(home, ".claude", ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: "t", expiresAt: Date.now() + 3_600_000 } }));
  const realFetch = globalThis.fetch, realPath = process.env.PATH, asked = [];
  globalThis.fetch = async (url) => { asked.push(String(url)); return { ok: true, json: async () => ({ five_hour: { utilization: 10, resets_at: now } }) }; };
  process.env.PATH = ""; // no real agy probe from the tests
  process.env.OFFICE_USAGE_QUOTA = "0";
  const off = await C.collect(home, 8, PRICES);
  delete process.env.OFFICE_USAGE_QUOTA;
  const on = await C.collect(home, 8, PRICES);
  globalThis.fetch = realFetch; process.env.PATH = realPath;
  ok(asked.length === 1 && asked[0].startsWith("https://api.anthropic.com/") && on.limits?.claude && !off.limits?.claude, "collect: OFFICE_USAGE_QUOTA=0 sends no token anywhere; without it, the Claude quota is asked once");
  fs.rmSync(dir, { recursive: true, force: true });
}

// codex limits, today's shape: rate_limits beside info, plan and credits carried
const nowShape = C.codexLimits({ type: "event_msg", timestamp: "2026-12-06T05:00:00Z", payload: { type: "token_count", info: {}, rate_limits: { limit_id: "codex", primary: { used_percent: 62, window_minutes: 300, resets_at: 1796581507 }, secondary: { used_percent: 20, window_minutes: 10080, resets_at: 1797168307 }, plan_type: "plus", credits: { has_credits: false, unlimited: false, balance: "0" } } } });
ok(nowShape && nowShape.primary.usedPct === 62 && nowShape.secondary.windowMins === 10080 && nowShape.planType === "plus" && nowShape.credits.balance === "0" && nowShape.primary.resetsAt.startsWith("20"), "codex limits: payload.rate_limits shape, plan + credits");
ok(U.quotaLines({ limits: { codex: nowShape } }, "codex").some((l) => l.includes("ChatGPT Plus · credits 0")), "quota lines: plan and credits");

// codex app-server account/rateLimits/read: the live reading between prompts, in the logs' shape
const liveWin = { primary: { usedPercent: 0, windowDurationMins: 300, resetsAt: 1796817165 }, secondary: { usedPercent: 9, windowDurationMins: 10080, resetsAt: 1797168307 } };
const live = C.parseCodexRateLimits({ rateLimits: { limitId: "codex", limitName: null, ...liveWin, credits: { hasCredits: false, unlimited: false, balance: "0" }, planType: "plus" },
  rateLimitsByLimitId: { codex: { limitId: "codex", limitName: null, ...liveWin, credits: { hasCredits: false, unlimited: false, balance: "0" }, planType: "plus" },
    spark: { limitId: "spark", limitName: "Spark", primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1796817165 } } } }, "2026-12-09T07:00:00.000Z");
ok(live.limits.primary.usedPct === 0 && live.limits.secondary.windowMins === 10080 && live.limits.primary.resetsAt === new Date(1796817165000).toISOString() && live.limits.planType === "plus" && live.limits.at === "2026-12-09T07:00:00.000Z", "codex live: windows, reset, plan, time of the reading");
ok(live.ownLimits?.name === "Spark" && live.ownLimits.primary.usedPct === 3, "codex live: a named limit is the model's own");
ok(U.quotaLines({ limits: { codex: live.limits } }, "codex").some((l) => l.includes("ChatGPT Plus · credits 0")), "codex live: plan and credits in the tooltip");
ok(C.parseCodexRateLimits({}) === null && C.parseCodexRateLimits(null) === null && C.parseCodexRateLimits({ rateLimits: { primary: null } }) === null, "codex live: no window -> null");

// agy /usage: TSV groups x windows, remaining % -> used %, epoch reset -> null
const agyParsed = C.parseAgyUsage([
  "Gemini Models\tWeekly Limit Remaining\t99%\t2026-12-13T14:30:48Z",
  "Gemini Models\tFive Hour Limit Remaining\t99%\t2026-12-06T19:30:48Z",
  "Claude and GPT models\tWeekly Limit Remaining\t50%\t2026-12-08T09:11:22Z",
  "Claude and GPT models\tFive Hour Limit Remaining\t100%\t1970-01-01T00:00:00Z",
].join("\n"));
ok(agyParsed && agyParsed.groups.length === 2 && agyParsed.groups[0].secondary.usedPct === 1 && agyParsed.groups[1].secondary.usedPct === 50, "agy usage: groups parsed, remaining converted to used");
ok(agyParsed.groups[1].primary.resetsAt === null && agyParsed.groups[1].primary.usedPct === 0, "agy usage: epoch reset means the window has not started");
ok(C.agyNeedsSignIn("Authentication required. Please visit the URL to log in:\n  https://accounts.google.com/o/oauth2/auth?x") && !C.agyNeedsSignIn('{"event":"command_result"}'), "agy: a sign-in prompt is spotted, the probe stops there");
ok(C.parseAgyUsage("") === null && C.parseAgyUsage("garbage\nmore garbage") === null, "agy usage: junk -> null, no throw");
const agyWins = U.quotaWindows(agyParsed);
ok(agyWins.length === 4 && agyWins.some((w) => w.scope === "Gemini Models"), "quota windows: groups flattened with scope");
const agyBar = U.usageBar({ days: [{ date: today, clis: { agy: { tokens: 10, cost: null, models: {} } } }], limits: { agy: agyParsed } }, today);
const agyItem = agyBar.items.find((i) => i.cli === "agy");
ok(agyItem.quota && agyItem.quota.pct === 99 && agyItem.quota.tag === "5h" && agyItem.quota.scope === "Gemini Models" && agyItem.quota.tightest === 50, "agy chip: the tightest five-hour window, scoped; the week orders the Usage window");
// The footer shows the five-hour window even when the week is tighter.
const wkTight = U.usageBar({ days: data.days, limits: { codex: { primary: { usedPct: 10, windowMins: 300 }, secondary: { usedPct: 90, windowMins: 10080 } } } }, today).items.find((i) => i.cli === "codex");
ok(wkTight.quota.pct === 90 && wkTight.quota.tag === "5h" && wkTight.quota.tone === "ok" && wkTight.quota.tightest === 10, "footer chip: 5h, not the tighter week");
// An app with a quota but no tokens that day still has its chip; a note alone does not.
const idleBar = U.usageBar({ days: data.days, limits: { agy: agyParsed, claude: { note: "x" } } }, today);
const idleAgy = idleBar.items.find((i) => i.cli === "agy");
ok(idleBar.items.length === 3 && idleAgy?.quota?.tag === "5h" && idleAgy.text === "0" && idleBar.total.tokens === bar.total.tokens && !idleBar.total.tip.includes("Agy"), "idle app: quota shown, totals untouched");
ok(U.usageBar({ days: data.days, limits: { agy: { note: "sign in" } } }, today).items.length === 2, "idle app with only a note: no chip");
ok(agyItem.tip.includes("Gemini Models · 5h: 99% left · Week: 99% left"), "agy tooltip: one line per group");

// agy stream-json: the exact remaining_fraction and the group's models, so
// 0.9989507 shows as 99.90 % left rather than a rounded 100 %.
const agyJson = JSON.stringify({ event: "command_result", command: { name: "usage", data: { groups: [
  { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon", buckets: [
    { name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.9997377395629883, reset_time: "2026-12-13T14:30:48Z" },
    { name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.9989507794380188, reset_time: "2026-12-06T19:30:48Z" } ] } ] } } });
const agyExact = C.parseAgyUsage(agyJson);
ok(agyExact && agyExact.groups[0].primary.usedPct > 0.09 && agyExact.groups[0].primary.usedPct < 0.11, "agy stream-json: exact fraction kept");
ok(U.fmtLeft(U.quotaWindows(agyExact).find((w) => w.name === "5h").left) === "99.90", "agy 5h: 99.90 % left, not 100");
ok(agyExact.groups[0].models.length === 2 && agyExact.groups[0].models[0] === "Gemini 4 Neon", "agy stream-json: the group's models");

// QwenCloud Token Plan: any per<Window>Percentage pair, the old 5h/week shape and a monthly one
ok(C.isQwenProvider("token-plan.maas.qwencloudapi.com") && C.isQwenProvider("home.qwencloud.com") && !C.isQwenProvider("api.anthropic.com") && !C.isQwenProvider("qwencloud.com.evil.io"), "qwen hosts recognised, look-alikes not");
const qOld = C.parseQwenUsage({ data: { Data: { per5HourPercentage: 0.125, per5HourResetTime: 1765000000000, per1WeekPercentage: "0.4", per1WeekResetTime: "2026-12-08 09:00:00" } } });
ok(qOld && qOld.primary.windowMins === 300 && near(qOld.primary.usedPct, 12.5) && qOld.secondary.windowMins === 10080 && near(qOld.secondary.usedPct, 40) && qOld.secondary.resetsAt.startsWith("2026-12-08"), "qwen: 5h + week, string numbers and dates read");
const qMonth = C.parseQwenUsage({ data: { perBillMonthPercentage: 0.068, perBillMonthResetTime: "2026-12-18T10:00:00Z" } });
ok(qMonth && qMonth.primary.windowMins === 43200 && near(qMonth.primary.usedPct, 6.8) && qMonth.secondary === null && qMonth.plan === "QwenCloud Token Plan", "qwen: a monthly-only account, fraction read as a share");
// The live answer (Dec 2026): the fraction plus the credits behind it.
const qLive = C.parseQwenUsage({ code: "200", data: { DataV2: { data: { data: { per1MonthPercentage: 0.5810486535925378, per1MonthUsedCredits: 26147.1894116642, per1MonthTotalCredits: 45000, per1MonthResetTime: 1797696000000 } } } } });
ok(qLive && Math.abs(qLive.primary.usedPct - 58.1049) < 0.001 && qLive.primary.windowMins === 43200 && qLive.primary.resetsAt.startsWith("2026-12-19") && qLive.credits.balance === "18,853 / 45,000", "qwen live shape: 58.10 % used from the credits, balance shown");
ok(C.parseQwenUsage({ data: { ok: true } }) === null && C.parseQwenUsage(null) === null, "qwen: no window -> null");
ok(C.qwenNeedsLogin({ code: "ConsoleNeedLogin" }) && !C.qwenNeedsLogin({ code: "200", data: {} }), "qwen: expired console session spotted");
ok(new URLSearchParams(C.qwenForm("tok123")).get("sec_token") === "tok123" && JSON.parse(new URLSearchParams(C.qwenForm("t")).get("params")).Data.commodityCode === "sfm_tokenplansolo_public_intl", "qwen: gateway form");
const shape = C.redactShape({ email: "a@b.c", per5HourPercentage: 3, n: "12.5", nest: [{ token: "secret-value" }] });
ok(shape.email === "<5 chars>" && shape.per5HourPercentage === 3 && shape.n === "12.5" && shape.nest[0].token === "<12 chars>", "debug shape blanks strings, keeps numbers");
const qItem = U.usageBar({ days: data.days, limits: { claude: { ...qMonth, at: "2026-12-06T05:00:00Z" } } }, today).items.find((i) => i.cli === "claude");
ok(near(qItem.quota?.pct, 93.2) && qItem.quota.plan === "QwenCloud Token Plan" && qItem.tip.includes("Month: 93.20% left"), "qwen month on the chip and in the tooltip");
const qNote = U.usageBar({ days: data.days, limits: { claude: { note: "QwenCloud cookie expired", at: "2026-12-06T05:00:00Z" } } }, today).items.find((i) => i.cli === "claude");
ok(qNote.quota === null && qNote.note === "QwenCloud cookie expired" && qNote.tip.includes("QwenCloud cookie expired"), "expired cookie: no chip quota, the note says why");

console.log(`usage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
