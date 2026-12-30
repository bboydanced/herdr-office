// Usage collector for the Office sidebar's usage meter. A plain Node script (no dependencies)
// the office-agents mod runs every few minutes; it reads the session logs Claude Code, Codex
// and Antigravity (agy) already keep on this machine and prints one JSON document: tokens
// and estimated cost per day, per CLI, per model, for the last 8 days. Nothing leaves the
// machine. The agy transcript format follows the reverse-engineered schema in the
// agy-token-stats project (MIT): PLANNER_RESPONSE steps carry native token counters.
//
//   node usage-collect.mjs [--days 8] [--home <dir>]
//
// Prices come from usage-prices.json beside this file (USD per 1M tokens); a model with no
// price entry still has its tokens counted, with cost null — the sidebar shows tokens only.
// The pure functions are exported for test/usage.test.mjs.

import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const dayKey = (ts) => {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// One Claude Code log line -> a usage event, or null. Assistant messages carry the usage;
// the same message can be logged more than once, so callers dedupe by id.
export function claudeUsage(obj) {
  if (obj?.type !== "assistant" || !obj.message?.usage) return null;
  const u = obj.message.usage;
  return {
    cli: "claude",
    ts: obj.timestamp,
    model: obj.message.model || "unknown",
    id: obj.message.id || null,
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheWrite: u.cache_creation_input_tokens || 0,
  };
}

// One Codex log line -> a usage event, or null. token_count events carry the last turn's
// usage; the model comes from the file's latest turn_context (the collector tracks it).
export function codexUsage(obj, model) {
  if (obj?.type !== "event_msg" || obj.payload?.type !== "token_count") return null;
  const u = obj.payload.info?.last_token_usage;
  if (!u) return null;
  const cached = u.cached_input_tokens || 0;
  return {
    cli: "codex",
    ts: obj.timestamp,
    model: model || "codex",
    id: null,
    input: Math.max(0, (u.input_tokens || 0) - cached),
    output: u.output_tokens || 0,
    cacheRead: cached,
    cacheWrite: 0,
  };
}

// One Antigravity transcript step -> a usage event, or null. Only PLANNER_RESPONSE steps
// with native counters count; a step without them is skipped, never estimated. agy's
// input_tokens is the uncached part (cache reads are separate), like Claude's.
export function agyUsage(obj, model) {
  if ((obj?.type ?? obj?.event) !== "PLANNER_RESPONSE") return null;
  const hasIn = typeof obj.input_tokens === "number";
  const hasOut = typeof obj.output_tokens === "number";
  if (!hasIn && !hasOut) return null;
  return {
    cli: "agy",
    ts: obj.created_at,
    model: model || "agy",
    id: null,
    input: hasIn ? Math.max(0, obj.input_tokens) : 0,
    output: hasOut ? Math.max(0, obj.output_tokens) : 0,
    cacheRead: typeof obj.cache_read_tokens === "number" ? Math.max(0, obj.cache_read_tokens) : 0,
    cacheWrite: 0,
  };
}

// Display names ("Gemini 3.1 Pro (High)") -> price-table keys ("gemini-3.1-pro").
export const agyModelKey = (name) => String(name ?? "")
  .toLowerCase()
  .replace(/\([^)]*\)/g, " ")
  .replace(/[\s_]+/g, "-")
  .replace(/[^a-z0-9.-]/g, "")
  .replace(/-+/g, "-")
  .replace(/^-|-$/g, "");

// The model a conversation is using, as its USER_INPUT steps report it: agy logs a
// "changed setting `Model Selection` from X to Y." line whenever the user switches.
const MODEL_SELECTION_RE = /changed setting `?Model Selection`? from [^\n]+? to ([^\n]+?)\.(?=\s|<|$)/;
export function agyModelFrom(obj, current) {
  if ((obj?.type ?? obj?.event) !== "USER_INPUT" || typeof obj.content !== "string") return current;
  const m = MODEL_SELECTION_RE.exec(obj.content);
  return m ? agyModelKey(m[1]) || current : current;
}

// Codex token_count events also carry the account's rate limits (recent versions):
// the newest one wins. resets_at arrives as epoch seconds or an ISO string; both
// normalise to an ISO timestamp. Returns null when the event has none.
export function codexLimits(obj) {
  // Today's shape carries rate_limits beside info; older logs nested it inside.
  const rl = obj?.payload?.rate_limits ?? obj?.payload?.info?.rate_limits;
  if (!rl || (obj?.type !== "event_msg" || obj.payload?.type !== "token_count")) return null;
  const norm = (w) => {
    if (!w) return null;
    let at = w.resets_at;
    if (typeof at === "number") at = new Date(at < 1e12 ? at * 1000 : at).toISOString();
    return { usedPct: typeof w.used_percent === "number" ? w.used_percent : null, windowMins: w.window_minutes ?? null, resetsAt: at ?? null };
  };
  const name = typeof rl.limit_name === "string" && rl.limit_name ? rl.limit_name
    : typeof rl.limit_id === "string" && rl.limit_id !== "codex" ? rl.limit_id : null;
  return { at: obj.timestamp, name, planType: rl.plan_type ?? null, credits: rl.credits ?? null, primary: norm(rl.primary), secondary: norm(rl.secondary) };
}

// Claude's subscription quota, normalised to the Codex window shape
// ({ usedPct, windowMins, resetsAt }). Two sources, both best-effort:
//  1. a statusline cache at ~/.claude/statusline/.usage-cache.json (the format a
//     Claude Code statusline that caches rate_limits writes — fiveHour/sevenDay);
//  2. Anthropic's OAuth usage API, with the token from ~/.claude/.credentials.json
//     (only when Claude Code is signed in with a subscription; gateway/API-key
//     setups answer nothing and the meter simply shows tokens for Claude).
const win = (usedPct, windowMins, resetsAt) => {
  if (typeof usedPct !== "number") return null;
  let at = resetsAt;
  if (typeof at === "number") at = new Date(at < 1e12 ? at * 1000 : at).toISOString();
  return at ? { usedPct, windowMins, resetsAt: at } : null;
};

export function parseStatuslineCache(text) {
  let c;
  try { c = JSON.parse(text); } catch { return null; }
  const primary = win(c?.fiveHour, 300, c?.fiveHourResets);
  const secondary = win(c?.sevenDay, 10080, c?.sevenDayResets);
  return primary || secondary ? { primary, secondary } : null;
}

export function claudeLimitsFromApi(j) {
  const primary = win(j?.five_hour?.utilization, 300, j?.five_hour?.resets_at);
  const secondary = win(j?.seven_day?.utilization, 10080, j?.seven_day?.resets_at);
  if (!primary && !secondary) return null;
  const models = [];
  for (const [key, name] of [["seven_day_sonnet", "Sonnet"], ["seven_day_opus", "Opus"]]) {
    const w = win(j?.[key]?.utilization, 10080, j?.[key]?.resets_at);
    if (w) models.push({ name, ...w });
  }
  return { primary, secondary, ...(models.length ? { models } : {}) };
}

async function claudeLimits(homeDir, fresh = false, appHome = null) {
  if (process.env.OFFICE_USAGE_QUOTA === "0") return null;
  try {
    const cache = parseStatuslineCache(readFileSync(join(homeDir, ".claude", "statusline", ".usage-cache.json"), "utf8"));
    if (cache) return cache;
  } catch {}
  let token = null;
  try {
    const cred = JSON.parse(readFileSync(join(homeDir, ".claude", ".credentials.json"), "utf8"))?.claudeAiOauth;
    if (cred?.accessToken && (!cred.expiresAt || cred.expiresAt > Date.now())) token = cred.accessToken;
  } catch {}
  if (!token) return null;
  // Several sidebars may poll at once: the last good answer is cached for fifteen
  // minutes, and serves for up to an hour when the API cannot be reached. It lives in
  // the office's own data folder (mode 600), not a shared tmp.
  const cacheFile = appHome ? join(appHome, "data", "office-agents", "claude-usage-cache.json") : null;
  const cached = (() => { try { return cacheFile ? JSON.parse(readFileSync(cacheFile, "utf8")) : null; } catch { return null; } })();
  if (cached && !fresh && Date.now() - cached.at < 15 * 60_000) return claudeLimitsFromApi(cached.body);
  try {
    const res = await fetch("https://api.anthropic.com/api/oauth/usage", {
      headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json();
    if (cacheFile) try { writeFileSync(cacheFile, JSON.stringify({ at: Date.now(), body }), { mode: 0o600 }); } catch {}
    return claudeLimitsFromApi(body);
  } catch {
    return cached && Date.now() - cached.at < 60 * 60_000 ? claudeLimitsFromApi(cached.body) : null;
  }
}

// Antigravity's quota. `agy -p "/usage" --output-format stream-json` emits the
// command result with the exact `remaining_fraction` (0.9989507 = 99.90 % left)
// and the group's models; the plain print mode rounds those to whole percent.
// Older versions only print TSV — "<group>\t<window>\t<NN>% remaining\t<reset>".
// Either way it makes no model call. The probe is best-effort: any failure (no
// agy, no sign-in, changed wording) yields null and the token meter carries on.
// OFFICE_USAGE_QUOTA=0 disables it.
export function parseAgyUsage(text) {
  const s = String(text ?? "");
  for (const line of s.split("\n")) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      const obj = JSON.parse(t);
      const data = obj?.event === "command_result" && obj?.command?.name === "usage" ? obj.command.data : null;
      if (!data?.groups?.length) continue;
      const groups = [];
      for (const g of data.groups) {
        const group = { name: g.name, primary: null, secondary: null };
        const models = /models within this group:\s*(.+)$/i.exec(String(g.description ?? ""))?.[1];
        if (models) group.models = models.split(/,\s*/).map((m) => m.trim()).filter(Boolean);
        for (const b of g.buckets ?? []) {
          if (typeof b.remaining_fraction !== "number") continue;
          const resetMs = Date.parse(b.reset_time ?? "");
          const weekly = /week/i.test(String(b.window ?? b.name ?? ""));
          group[weekly ? "secondary" : "primary"] = {
            usedPct: Math.max(0, Math.min(100, (1 - b.remaining_fraction) * 100)),
            windowMins: weekly ? 10080 : 300,
            resetsAt: Number.isFinite(resetMs) && resetMs > 0 ? new Date(resetMs).toISOString() : null,
          };
        }
        if (group.primary || group.secondary) groups.push(group);
      }
      if (groups.length) return { at: new Date().toISOString(), groups };
    } catch {}
  }
  const groups = new Map();
  for (const line of s.split("\n")) {
    const cells = line.split("\t").map((c) => c.trim());
    if (cells.length < 4) continue;
    const [name, label, pctText, resetText] = cells;
    const remaining = Number.parseFloat(pctText);
    if (!name || !Number.isFinite(remaining)) continue;
    const weekly = /weekly/i.test(label);
    if (!weekly && !/five hour/i.test(label)) continue;
    const resetMs = Date.parse(resetText);
    const w = {
      usedPct: Math.max(0, Math.min(100, 100 - remaining)),
      windowMins: weekly ? 10080 : 300,
      resetsAt: Number.isFinite(resetMs) && resetMs > 0 ? new Date(resetMs).toISOString() : null,
    };
    if (!groups.has(name)) groups.set(name, { name, primary: null, secondary: null });
    groups.get(name)[weekly ? "secondary" : "primary"] = w;
  }
  return groups.size ? { at: new Date().toISOString(), groups: [...groups.values()] } : null;
}

// Which of agy's model groups the current conversation draws from, so the status
// bar shows the quota that applies to the model in use rather than the tightest
// group overall (Antigravity meters Gemini and Claude/GPT separately).
export function agyGroupFor(groups, model) {
  const m = String(model ?? "");
  const pick = /gemini/i.test(m) ? /gemini/i : /claude|gpt|openai/i.test(m) ? /claude|gpt|openai/i : null;
  return pick ? (groups ?? []).find((g) => pick.test(g.name))?.name ?? null : null;
}

// The accounts the CLIs are signed in with. Codex keeps a JWT in auth.json whose
// payload names the person; agy logs the signed-in address when it refreshes auth;
// Claude's gateway login has no person to name, so it reports the gateway instead.
// All of it stays in the local shared document.
const b64url = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

export function codexAccount(json) {
  try {
    const token = JSON.parse(json)?.tokens?.id_token;
    const payload = JSON.parse(b64url(String(token).split(".")[1]));
    if (!payload?.email) return null;
    return { email: payload.email, name: payload.name ?? null };
  } catch { return null; }
}

export function agyAccountFrom(text) {
  const all = [...String(text ?? "").matchAll(/email=([^,\s]+)/g)];
  return all.length ? { email: all[all.length - 1][1] } : null;
}

function claudeProvider(homeDir) {
  try {
    const s = JSON.parse(readFileSync(join(homeDir, ".claude", "settings.json"), "utf8"));
    const url = s?.env?.ANTHROPIC_BASE_URL;
    if (!url) return null;
    const host = new URL(url).host;
    return host && !/(^|\.)anthropic\.com$/i.test(host) ? { provider: host } : null;
  } catch { return null; }
}

// agy in the background can stand at a sign-in prompt ("Authentication required. Please
// visit the URL…") until the timeout: the probe stops as soon as it says so, and its answer
// is kept — thirty minutes when it read the quota, sixty when it could not — so a machine
// where agy cannot answer pays once, not every minute. `fresh` (the Refresh button) asks again.
export const agyNeedsSignIn = (text) => /Authentication required|visit the URL to log in/i.test(String(text ?? ""));

function agyProbe() {
  return new Promise((resolve) => {
    let out = "", err = "", done = false, child;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child?.kill(); } catch {}
      resolve(v);
    };
    const timer = setTimeout(() => finish({ out, failed: "timeout" }), 20_000);
    try { child = spawn("agy", ["-p", "/usage", "--output-format", "stream-json"], { stdio: ["ignore", "pipe", "pipe"] }); }
    catch { return finish({ out, failed: "missing" }); }
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => { out += d; if (agyNeedsSignIn(out)) finish({ out, failed: "signin" }); });
    // The sign-in prompt comes on stderr; only its head is kept.
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (d) => { if (err.length < 4096) err += d; if (agyNeedsSignIn(err)) finish({ out, failed: "signin" }); });
    child.on("error", () => finish({ out, failed: "missing" }));
    child.on("close", () => finish({ out }));
  });
}

const AGY_SIGNIN = "agy is not signed in for background use: run agy once in a terminal and sign in";

async function agyLimits(homeDir, appHome, fresh = false) {
  if (process.env.OFFICE_USAGE_QUOTA === "0") return null;
  const cacheFile = appHome ? join(appHome, "data", "office-agents", "agy-usage-cache.json") : null;
  const cached = (() => { try { return cacheFile ? JSON.parse(readFileSync(cacheFile, "utf8")) : null; } catch { return null; } })();
  const from = (c) => (c?.parsed ?? (c?.failed === "signin" ? { note: AGY_SIGNIN, at: new Date(c.at).toISOString() } : null));
  if (cached && !fresh && Date.now() - cached.at < (cached.parsed ? 30 : 60) * 60_000) return from(cached);
  const got = await agyProbe();
  const parsed = got.failed ? null : parseAgyUsage(got.out);
  if (parsed) {
    try {
      const model = JSON.parse(readFileSync(join(homeDir, ".gemini", "antigravity-cli", "settings.json"), "utf8"))?.model;
      const activeGroup = agyGroupFor(parsed.groups, model);
      if (activeGroup) parsed.activeGroup = activeGroup;
    } catch {}
  }
  const entry = { at: Date.now(), parsed, failed: parsed ? null : got.failed ?? "unparsed" };
  if (cacheFile) try { writeFileSync(cacheFile, JSON.stringify(entry), { mode: 0o600 }); } catch {}
  return from(entry);
}

// Codex's quota between prompts. Its session logs carry rate_limits only when a turn
// runs, so an idle Codex would keep showing a reading from before the window reset.
// Codex's own app-server answers `account/rateLimits/read` with no model call, on its
// own sign-in; the answer is kept thirty minutes (sixty when it failed) and the newer
// of it and the logs' reading wins. OFFICE_USAGE_QUOTA=0 disables it.
export function parseCodexRateLimits(result, at = new Date().toISOString()) {
  const norm = (w) => {
    if (typeof w?.usedPercent !== "number") return null;
    const r = w.resetsAt;
    return { usedPct: w.usedPercent, windowMins: w.windowDurationMins ?? null, resetsAt: typeof r === "number" && r > 0 ? new Date(r < 1e12 ? r * 1000 : r).toISOString() : null };
  };
  const all = Object.values(result?.rateLimitsByLimitId ?? {});
  if (!all.length && result?.rateLimits) all.push(result.rateLimits);
  let limits = null, ownLimits = null;
  for (const rl of all) {
    const primary = norm(rl?.primary), secondary = norm(rl?.secondary);
    if (!primary && !secondary) continue;
    const name = typeof rl.limitName === "string" && rl.limitName ? rl.limitName
      : typeof rl.limitId === "string" && rl.limitId !== "codex" ? rl.limitId : null;
    const entry = { at, name, planType: rl.planType ?? null, credits: rl.credits ?? null, primary, secondary };
    if (name) ownLimits ??= entry;
    else limits ??= entry;
  }
  return limits || ownLimits ? { limits, ownLimits } : null;
}

function codexProbe(codexHome) {
  return new Promise((resolve) => {
    let buf = "", done = false, child;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child?.kill(); } catch {}
      resolve(v);
    };
    const timer = setTimeout(() => finish({ failed: "timeout" }), 20_000);
    const send = (msg) => { try { child.stdin.write(`${JSON.stringify(msg)}\n`); } catch {} };
    try { child = spawn("codex", ["app-server"], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, CODEX_HOME: codexHome } }); }
    catch { return finish({ failed: "missing" }); }
    child.on("error", () => finish({ failed: "missing" }));
    child.on("close", () => finish({ failed: "closed" }));
    child.stdin.on("error", () => {});
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\n")) >= 0;) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg?.method) continue; // the server's own notifications and requests
        if (msg?.id === 1) { send({ method: "initialized" }); send({ id: 2, method: "account/rateLimits/read" }); }
        else if (msg?.id === 2) finish(msg.result ? { result: msg.result } : { failed: "error" });
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "office-usage", title: "Office usage", version: "1" } } });
  });
}

async function codexLiveLimits(homeDir, appHome, fresh = false) {
  if (process.env.OFFICE_USAGE_QUOTA === "0") return null;
  const codexHome = join(homeDir, ".codex");
  // Only a signed-in Codex has a quota to read.
  if (!existsSync(join(codexHome, "auth.json"))) return null;
  const cacheFile = appHome ? join(appHome, "data", "office-agents", "codex-usage-cache.json") : null;
  const cached = (() => { try { return cacheFile ? JSON.parse(readFileSync(cacheFile, "utf8")) : null; } catch { return null; } })();
  if (cached && !fresh && Date.now() - cached.at < (cached.parsed ? 30 : 60) * 60_000) return cached.parsed;
  const got = await codexProbe(codexHome);
  const parsed = got.result ? parseCodexRateLimits(got.result) : null;
  if (cacheFile) try { writeFileSync(cacheFile, JSON.stringify({ at: Date.now(), parsed }), { mode: 0o600 }); } catch {}
  return parsed;
}

export const tokensOf = (e) => e.input + e.output + e.cacheRead + e.cacheWrite;

// A model's price entry. Logs name dated snapshots ("claude-sonnet-4-5-20250929",
// Vertex "claude-sonnet-4-5@20250929") while the table keys the family; "claude-sonnet-4"
// is keyed "claude-sonnet-4-0". No prefix guessing: a "-mini" must not take its parent's price.
export function priceOf(model, prices) {
  const m = String(model ?? "");
  if (prices?.[m]) return prices[m];
  const base = m.replace(/(?:-|@)\d{8}$/, "");
  return prices?.[base] ?? prices?.[`${base}-0`] ?? null;
}

// USD cost of one event, or null when the model has no price entry.
export function costOf(e, prices) {
  const p = priceOf(e.model, prices);
  if (!p) return null;
  const m = 1_000_000;
  return (e.input * p.input + e.output * p.output + e.cacheRead * (p.cacheRead ?? p.input * 0.1) + e.cacheWrite * (p.cacheWrite ?? p.input * 1.25)) / m;
}

// events -> [{ date, clis: { claude: { tokens, cost, models: { model: { tokens, cost } } } } }],
// newest day first. cost is null when no event that day had a priced model.
export function aggregate(events, prices) {
  const days = new Map();
  for (const e of events) {
    const date = dayKey(e.ts);
    if (!date) continue;
    if (!days.has(date)) days.set(date, new Map());
    const clis = days.get(date);
    if (!clis.has(e.cli)) clis.set(e.cli, { tokens: 0, cost: 0, priced: false, models: new Map() });
    const c = clis.get(e.cli);
    const cost = costOf(e, prices);
    const t = tokensOf(e);
    c.tokens += t;
    if (cost !== null) { c.cost += cost; c.priced = true; }
    if (!c.models.has(e.model)) c.models.set(e.model, { tokens: 0, cost: 0, priced: false });
    const m = c.models.get(e.model);
    m.tokens += t;
    if (cost !== null) { m.cost += cost; m.priced = true; }
  }
  return [...days.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, clis]) => ({
      date,
      clis: Object.fromEntries([...clis.entries()].map(([cli, c]) => [cli, {
        tokens: c.tokens,
        cost: c.priced ? c.cost : null,
        models: Object.fromEntries([...c.models.entries()].map(([model, m]) => [model, { tokens: m.tokens, cost: m.priced ? m.cost : null }])),
      }])),
    }));
}

function* jsonlFiles(root, sinceMs) {
  if (!existsSync(root)) return;
  const walk = function* (dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) yield* walk(p);
      else if (name.endsWith(".jsonl") && st.mtimeMs >= sinceMs) yield p;
    }
  };
  yield* walk(root);
}

function agyAccount(homeDir) {
  try {
    const dir = join(homeDir, ".gemini", "antigravity-cli", "log");
    const files = readdirSync(dir)
      .filter((name) => name.endsWith(".log"))
      .map((name) => ({ path: join(dir, name), at: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at);
    for (const file of files.slice(0, 3)) {
      const account = agyAccountFrom(readFileSync(file.path, "utf8"));
      if (account) return account;
    }
  } catch {}
  return null;
}

function codexAccountFile(homeDir) {
  try { return codexAccount(readFileSync(join(homeDir, ".codex", "auth.json"), "utf8")); } catch { return null; }
}

// Reading the logs. Each kind of log is read line by line with a little state (the model
// in use); what a file gave is kept per file — its events, the newest limits, the state and
// how far it was read — so the next run reads only the lines written since. The logs are
// append-only; a file that shrank or whose first bytes changed is read again from the start.
const newer = (a, b) => (a && (!b || String(a.at) > String(b.at)) ? a : b);
export const LINE = {
  claude(obj, st, acc) { const ev = claudeUsage(obj); if (ev) acc.events.push(ev); },
  codex(obj, st, acc) {
    if (obj?.type === "turn_context" && obj.payload?.model) st.model = obj.payload.model;
    const ev = codexUsage(obj, st.model);
    if (ev) acc.events.push(ev);
    const lim = codexLimits(obj);
    if (lim?.name) acc.ownLimits = newer(lim, acc.ownLimits);
    else if (lim) acc.limits = newer(lim, acc.limits);
  },
  agy(obj, st, acc) {
    st.model = agyModelFrom(obj, st.model);
    const ev = agyUsage(obj, st.model);
    if (ev) acc.events.push(ev);
  },
};

// Events are kept as short arrays in the cache file.
const pack = (e) => [e.cli, e.ts, e.model, e.id, e.input, e.output, e.cacheRead, e.cacheWrite];
const unpack = (a) => ({ cli: a[0], ts: a[1], model: a[2], id: a[3], input: a[4], output: a[5], cacheRead: a[6], cacheWrite: a[7] });

const lines = (text, kind, st, acc) => {
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    LINE[kind](obj, st, acc);
  }
};

// One file, from where `old` stopped when it may. Returns the cache entry, whose `events`
// (packed) are the complete lines' and `tail` the events of an unfinished last line, read
// again next time rather than counted twice.
export function scanFile(file, kind, old = null) {
  let st;
  try { st = statSync(file); } catch { return null; }
  if (old && old.size === st.size && old.mtimeMs === st.mtimeMs) return old;
  let fd;
  try { fd = openSync(file, "r"); } catch { return null; }
  try {
    const headBuf = Buffer.alloc(Math.min(256, st.size));
    readSync(fd, headBuf, 0, headBuf.length, 0);
    const head = headBuf.toString("base64");
    const resume = Boolean(old) && st.size >= old.offset && old.offset > 0 && old.head === head;
    const acc = { events: [], limits: resume ? old.limits ?? null : null, ownLimits: resume ? old.ownLimits ?? null : null };
    const state = resume ? { ...old.state } : {};
    let offset = resume ? old.offset : 0;
    let tail = [];
    const len = st.size - offset;
    if (len > 0) {
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, offset);
      const end = buf.lastIndexOf(10);
      if (end >= 0) { lines(buf.subarray(0, end + 1).toString("utf8"), kind, state, acc); offset += end + 1; }
      const rest = buf.subarray(end + 1).toString("utf8");
      if (rest.trim()) {
        const t = { events: [], limits: acc.limits, ownLimits: acc.ownLimits };
        lines(rest, kind, { ...state }, t);
        tail = t.events.map(pack);
        acc.limits = t.limits; acc.ownLimits = t.ownLimits;
      }
    }
    return {
      size: st.size, mtimeMs: st.mtimeMs, head, offset, state,
      events: [...(resume ? old.events : []), ...acc.events.map(pack)], tail,
      limits: acc.limits, ownLimits: acc.ownLimits,
    };
  } finally { closeSync(fd); }
}

export const entryEvents = (e) => (e ? [...e.events, ...(e.tail ?? [])].map(unpack) : []);

const FILES_CACHE = (appHome) => join(appHome, "data", "office-agents", "usage-files-cache.json");
const loadFiles = (appHome) => { try { return appHome ? JSON.parse(readFileSync(FILES_CACHE(appHome), "utf8"))?.files ?? {} : {}; } catch { return {}; } };
const saveFiles = (appHome, files) => {
  if (!appHome) return;
  try { writeFileSync(FILES_CACHE(appHome), JSON.stringify({ v: 1, files }), { mode: 0o600 }); } catch {}
};

// One conversation's transcript: the full log when there is one, else the plain one —
// never both, or every step would count twice.
function agyTranscript(brainRoot, since) {
  const files = [];
  if (!existsSync(brainRoot)) return files;
  for (const id of readdirSync(brainRoot)) {
    const logs = join(brainRoot, id, ".system_generated", "logs");
    for (const name of ["transcript_full.jsonl", "transcript.jsonl"]) {
      const p = join(logs, name);
      if (existsSync(p) && statSync(p).mtimeMs >= since) { files.push(p); break; }
    }
  }
  return files;
}

// QwenCloud Token Plan quota, for a Claude Code pointed at token-plan.maas.qwencloudapi.com.
// The inference key cannot read it; the console's usage gateway can, with a signed-in
// console session — the same route OmniRoute takes (QWEN_CLOUD_COOKIE). The cookie comes
// from QWEN_CLOUD_COOKIE or <herdr-app>/data/office-agents/qwen-cookie.json
// ({ "cookie": "...", "secToken": "..." }, mode 600); it is sent to qwencloud.com only and
// never printed or shared. The answer is cached for five minutes beside it.
const QWEN_API = "zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage";
const QWEN_URL = `https://cs-data.qwencloud.com/data/api.json?product=sfm_bailian&action=IntlBroadScopeAspnGateway&api=${encodeURIComponent(QWEN_API)}`;
const QWEN_HOST = /(^|\.)qwencloud(api)?\.com$/i;

export const isQwenProvider = (host) => QWEN_HOST.test(String(host ?? ""));

export function qwenForm(secToken) {
  const params = {
    Api: QWEN_API, V: "1.0",
    Data: {
      commodityCode: "sfm_tokenplansolo_public_intl",
      cornerstoneParam: { console: "ONE_CONSOLE", consoleSite: "QWENCLOUD", domain: "home.qwencloud.com", productCode: "p_efm", protocol: "V2", xsp_lang: "en-US" },
    },
  };
  return new URLSearchParams({ product: "sfm_bailian", action: "IntlBroadScopeAspnGateway", sec_token: secToken, region: "ap-southeast-1", params: JSON.stringify(params) }).toString();
}

export const qwenNeedsLogin = (body) => /login|PostonlyOrTokenError/i.test(String(body?.code ?? body?.Code ?? "")) || /ConsoleNeedLogin/.test(JSON.stringify(body ?? ""));

// The window a field suffix stands for: "5Hour" -> 300, "1Week" -> 10080, "BillMonth" -> 43200.
const qwenMins = (suffix) => {
  const h = /(\d+)\s*Hour/i.exec(suffix);
  if (h) return Number(h[1]) * 60;
  if (/day/i.test(suffix)) return (Number(/(\d+)/.exec(suffix)?.[1]) || 1) * 1440;
  if (/week/i.test(suffix)) return 10080;
  if (/month/i.test(suffix)) return 43200;
  return null;
};

// Any per<Window>Percentage / per<Window>ResetTime pair anywhere in the answer: the
// account moved from 5-hour/weekly windows to a monthly one in 2026, and the new field
// names were never published, so the parser reads the pattern rather than fixed keys.
// The used share comes from per<Window>UsedCredits / TotalCredits when the answer has them
// (it does: { per1MonthPercentage: 0.581, per1MonthUsedCredits: 26147, per1MonthTotalCredits:
// 45000 }); else from the percentage, which arrives as a 0-1 fraction.
export function parseQwenUsage(body) {
  const wins = [];
  const seen = new Set();
  const walk = (o, depth) => {
    if (!o || typeof o !== "object" || depth > 8) return;
    for (const [k, v] of Object.entries(o)) {
      const m = /^per(\w+?)Percentage$/.exec(k);
      if (m && v !== null && v !== "" && Number.isFinite(Number(v)) && !seen.has(m[1])) {
        seen.add(m[1]);
        let at = o[`per${m[1]}ResetTime`] ?? null;
        if (typeof at === "string" && /^\d+$/.test(at)) at = Number(at);
        if (typeof at === "number") at = at > 0 ? new Date(at < 1e12 ? at * 1000 : at).toISOString() : null;
        else if (typeof at === "string") { const ms = Date.parse(at.replace(" ", "T")); at = Number.isFinite(ms) ? new Date(ms).toISOString() : null; }
        const used = Number(o[`per${m[1]}UsedCredits`]), total = Number(o[`per${m[1]}TotalCredits`]);
        const credits = Number.isFinite(used) && Number.isFinite(total) && total > 0 ? { used, total } : null;
        const pct = credits ? (used / total) * 100 : Number(v) <= 1 ? Number(v) * 100 : Number(v);
        wins.push({ usedPct: Math.max(0, Math.min(100, pct)), windowMins: qwenMins(m[1]), resetsAt: at, credits });
      }
      if (v && typeof v === "object") walk(v, depth + 1);
    }
  };
  walk(body, 0);
  if (!wins.length) return null;
  wins.sort((a, b) => (a.windowMins ?? 1e9) - (b.windowMins ?? 1e9));
  // The plan's credits left, in the shape Codex's credits line already draws.
  const c = wins[0].credits;
  const n = (x) => Math.round(x).toLocaleString("en-US");
  return { primary: wins[0], secondary: wins[1] ?? null, plan: "QwenCloud Token Plan", ...(c ? { credits: { balance: `${n(c.total - c.used)} / ${n(c.total)}` } } : {}) };
}

// The answer's shape with every string blanked, for --debug-qwen: enough to see the field
// names without printing anything of the account.
export const redactShape = (o, depth = 0) => (depth > 8 ? "…" : Array.isArray(o) ? o.slice(0, 3).map((x) => redactShape(x, depth + 1))
  : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, redactShape(v, depth + 1)]))
  : typeof o === "string" ? (/^[\d.]+$/.test(o) || !Number.isNaN(Date.parse(o)) ? o : `<${o.length} chars>`) : o);

function qwenAuth(appHome) {
  let cfg = {};
  try { cfg = JSON.parse(readFileSync(join(appHome, "data", "office-agents", "qwen-cookie.json"), "utf8")) ?? {}; } catch {}
  const cookie = process.env.QWEN_CLOUD_COOKIE || cfg.cookie || null;
  return cookie ? { cookie: String(cookie).trim(), secToken: process.env.QWEN_CLOUD_SEC_TOKEN || cfg.secToken || null } : null;
}

// The console page carries the sec_token the gateway wants beside the cookie.
async function qwenSecToken(cookie) {
  const res = await fetch("https://home.qwencloud.com/", { headers: { Cookie: cookie }, signal: AbortSignal.timeout(8000) });
  const html = await res.text();
  return /sec_token["'\s]*[:=]\s*["']([\w-]{6,})["']/i.exec(html)?.[1] ?? /secToken["'\s]*[:=]\s*["']([\w-]{6,})["']/i.exec(html)?.[1] ?? null;
}

async function qwenFetch(auth) {
  const secToken = auth.secToken || (await qwenSecToken(auth.cookie).catch(() => null));
  if (!secToken) return { needsLogin: true, body: null };
  const res = await fetch(QWEN_URL, {
    method: "POST",
    headers: { Cookie: auth.cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: "https://home.qwencloud.com", Referer: "https://home.qwencloud.com/" },
    body: qwenForm(secToken),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json();
  return { needsLogin: qwenNeedsLogin(body), body };
}

const QWEN_EXPIRED = "QwenCloud cookie expired or missing sec_token: paste a fresh one into data/office-agents/qwen-cookie.json";

async function qwenLimits(appHome, fresh = false) {
  if (process.env.OFFICE_USAGE_QUOTA === "0") return null;
  const auth = qwenAuth(appHome);
  if (!auth) return null;
  const cacheFile = join(appHome, "data", "office-agents", "qwen-usage-cache.json");
  const cached = (() => { try { return JSON.parse(readFileSync(cacheFile, "utf8")); } catch { return null; } })();
  const from = (c) => (c?.needsLogin ? { note: QWEN_EXPIRED, at: new Date(c.at).toISOString() }
    : { ...(parseQwenUsage(c?.body) ?? { note: "QwenCloud answered without a quota window this meter knows (node usage-collect.mjs --debug-qwen)" }), at: new Date(c.at).toISOString() });
  if (cached && !fresh && Date.now() - cached.at < 30 * 60_000) return from(cached);
  try {
    const got = await qwenFetch(auth);
    const entry = { at: Date.now(), needsLogin: got.needsLogin, body: got.needsLogin ? null : got.body };
    try { writeFileSync(cacheFile, JSON.stringify(entry), { mode: 0o600 }); } catch {}
    return from(entry);
  } catch {
    return cached && Date.now() - cached.at < 60 * 60_000 ? from(cached) : null;
  }
}

export async function collect(homeDir, days = 8, prices = {}, { appHome = null, fresh = false } = {}) {
  // Started first: the probes wait on agy and Codex while the logs are read.
  const agyAsk = agyLimits(homeDir, appHome, fresh).catch(() => null);
  const codexAsk = codexLiveLimits(homeDir, appHome, fresh).catch(() => null);
  const since = Date.now() - days * 86_400_000;
  const events = [];
  const seen = new Set();
  // Files that left the window drop out of the cache with it.
  const old = loadFiles(appHome), kept = {};
  const read = (f, kind) => { const e = scanFile(f, kind, old[f]); if (e) kept[f] = e; return e; };
  for (const f of jsonlFiles(join(homeDir, ".claude", "projects"), since)) {
    for (const ev of entryEvents(read(f, "claude"))) {
      if (ev.id) { if (seen.has(ev.id)) continue; seen.add(ev.id); }
      events.push(ev);
    }
  }
  let limits = null, ownLimits = null;
  for (const f of jsonlFiles(join(homeDir, ".codex", "sessions"), since)) {
    const e = read(f, "codex");
    events.push(...entryEvents(e));
    limits = newer(e?.limits, limits);
    ownLimits = newer(e?.ownLimits, ownLimits);
  }
  for (const brain of [join(homeDir, ".gemini", "antigravity-cli", "brain"), join(homeDir, ".gemini", "antigravity", "brain")]) {
    for (const f of agyTranscript(brain, since)) events.push(...entryEvents(read(f, "agy")));
  }
  saveFiles(appHome, kept);
  const cutoff = dayKey(new Date(since));
  const out = { schema: 2, generatedAt: new Date().toISOString(), days: aggregate(events, prices).filter((d) => d.date >= cutoff) };
  const live = await codexAsk;
  limits = newer(live?.limits, limits);
  ownLimits = newer(live?.ownLimits, ownLimits);
  const lim = {};
  if (limits) lim.codex = limits;
  if (ownLimits) lim.codexOwn = ownLimits;
  const ag = await agyAsk;
  if (ag) lim.agy = ag;
  const cp = claudeProvider(homeDir);
  // A Claude Code on QwenCloud's Token Plan has no Anthropic quota: its plan's is the one.
  const cl = cp && isQwenProvider(cp.provider)
    ? (appHome ? await qwenLimits(appHome, fresh).catch(() => null) : null)
    : await claudeLimits(homeDir, fresh, appHome).catch(() => null);
  if (cl) lim.claude = cl;
  if (Object.keys(lim).length) out.limits = lim;
  const accounts = {};
  const ca = codexAccountFile(homeDir);
  if (ca) accounts.codex = ca;
  const aa = agyAccount(homeDir);
  if (aa) accounts.agy = aa;
  if (cp) accounts.claude = cp;
  if (Object.keys(accounts).length) out.accounts = accounts;
  return out;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
  const here = dirname(fileURLToPath(import.meta.url));
  // This file lives in <herdr-app>/mods/office-agents.
  const appHome = join(here, "..", "..");
  if (args.includes("--debug-qwen")) {
    // The live answer's field names, strings blanked: to check the parser against it.
    const auth = qwenAuth(appHome);
    if (!auth) { console.log("No QwenCloud cookie: set QWEN_CLOUD_COOKIE or write data/office-agents/qwen-cookie.json"); process.exit(1); }
    const got = await qwenFetch(auth).catch((e) => ({ error: String(e?.message ?? e) }));
    console.log(JSON.stringify({ needsLogin: got.needsLogin ?? null, error: got.error ?? null, shape: redactShape(got.body ?? null), parsed: parseQwenUsage(got.body) }, null, 2));
    process.exit(0);
  }
  let prices = {};
  try { prices = JSON.parse(readFileSync(join(here, "usage-prices.json"), "utf8")); } catch {}
  const out = await collect(opt("--home", homedir()), Number(opt("--days", "8")) || 8, prices, { appHome, fresh: args.includes("--fresh") });
  process.stdout.write(JSON.stringify(out));
}
