// The usage meter's display helpers: pure functions over the collector's JSON
// (mods/office-agents/usage-collect.mjs), kept apart from main.js so tests can pin them.

export const CLI_LABEL = { claude: "Claude", codex: "Codex", agy: "Agy" };

export const fmtTokens = (n) => {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
};

export const fmtCost = (n) => (n === null || n === undefined ? "—" : `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`);

// The collector's days -> the rows the sidebar draws for `today` (a dayKey string):
// one row per CLI with any tokens today, biggest first, each with its share of the
// busiest day in the window (the bar's fraction) and the last 7 days for the tooltip.
export function usageRows(data, today) {
  const days = data?.days ?? [];
  const byDate = new Map(days.map((d) => [d.date, d]));
  const clis = new Set(days.flatMap((d) => Object.keys(d.clis ?? {})));
  const rows = [];
  for (const cli of clis) {
    const now = byDate.get(today)?.clis?.[cli];
    if (!now?.tokens) continue;
    let max = 0;
    const week = days.map((d) => ({ date: d.date, tokens: d.clis?.[cli]?.tokens ?? 0, cost: d.clis?.[cli]?.cost ?? null }));
    for (const d of week) max = Math.max(max, d.tokens);
    rows.push({
      cli,
      label: CLI_LABEL[cli] ?? cli,
      tokens: now.tokens,
      cost: now.cost,
      frac: max > 0 ? now.tokens / max : 0,
      week,
    });
  }
  return rows.sort((a, b) => b.tokens - a.tokens);
}

// "Claude · Mon 12.3k · Tue 45.1k ..." lines for a row's tooltip, oldest first.
export const weekTip = (row) => row.week
  .slice()
  .reverse()
  .map((d) => `${d.date.slice(5)}: ${fmtTokens(d.tokens)}${d.cost !== null ? ` (${fmtCost(d.cost)})` : ""}`)
  .join(" · ");

// A rate-limit reset, the short way: "14:20" today, "Mon 14:20" this week, else a date.
export const fmtReset = (ts) => {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return hm;
  if (d.getTime() - now.getTime() < 7 * 86_400_000 && d.getTime() > now.getTime()) return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${hm}`;
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${hm}`;
};

const windowLabel = (mins) => (mins == null ? "window" : mins < 1440 ? `${Math.round(mins / 60)}h window` : `${Math.round(mins / 1440)}d window`);

// Subscription quota, as remaining percentages. Windows arrive normalised
// ({ usedPct, windowMins, resetsAt }) for the account, plus per-model entries.
const winTag = (mins) => (mins == null ? "" : mins <= 300 ? "5h" : mins >= 40320 ? "Mo" : mins >= 10080 ? "Wk" : windowLabel(mins));
const winName = (mins) => (mins == null ? "Window" : mins <= 300 ? "5h" : mins >= 40320 ? "Month" : mins >= 10080 ? "Week" : windowLabel(mins));
const leftOf = (w) => Math.max(0, Math.min(100, 100 - (w?.usedPct ?? 0)));

// The share left, at the precision the agent reports it: agy sends a fraction
// (0.9989507), so the meter must not round 99.90 % up to 100 %.
export const fmtLeft = (n) => {
  const v = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  const r = Number(v.toFixed(2));
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
};

export function quotaWindows(lim) {
  const out = [];
  const push = (w, scope) => {
    if (w && typeof w.usedPct === "number") {
      const left = leftOf(w);
      out.push({ tag: winTag(w.windowMins), name: winName(w.windowMins), left, text: fmtLeft(left), resetsAt: w.resetsAt ?? null, scope: scope ?? null });
    }
  };
  push(lim?.primary, null);
  push(lim?.secondary, null);
  for (const g of lim?.groups ?? []) { push(g.primary, g.name); push(g.secondary, g.name); }
  return out;
}

const leftText = (w) => `${fmtLeft(w.left)}% left` + (w.resetsAt ? ` · resets ${fmtReset(w.resetsAt)}` : "");

// Codex reports its plan as a slug; the office shows the name people see in
// ChatGPT's own plan list.
const PLAN_NAMES = { plus: "ChatGPT Plus", pro: "ChatGPT Pro", business: "ChatGPT Business", team: "ChatGPT Team", enterprise: "ChatGPT Enterprise", free: "ChatGPT Free" };
// A source that names its plan outright (QwenCloud) keeps that name.
export const planLabel = (lim) => lim?.plan ?? (lim?.planType ? PLAN_NAMES[String(lim.planType).toLowerCase()] ?? `ChatGPT ${lim.planType}` : null);

// The tooltip's quota block: the account windows first, then one line per group
// (agy's model groups), then per-model readings (Claude's Sonnet/Opus weeks, a
// Codex model's own limit), then the plan/credits line where the source has one.
export function quotaLines(data, cli) {
  const lim = data?.limits?.[cli];
  if (!lim) return [];
  // No reading, only a word on why (an expired console cookie).
  if (lim.note) return [`  ${lim.note}`];
  const lines = [];
  for (const w of [lim.primary, lim.secondary]) {
    if (w && typeof w.usedPct === "number") lines.push(`  ${winName(w.windowMins)}: ${leftText({ left: leftOf(w), resetsAt: w.resetsAt })}`);
  }
  for (const g of lim.groups ?? []) {
    const parts = [];
    for (const w of [g.primary, g.secondary]) {
      if (w && typeof w.usedPct === "number") parts.push(`${winName(w.windowMins)}: ${fmtLeft(leftOf(w))}% left`);
    }
    if (!parts.length) continue;
    let line = `  ${g.name} · ${parts.join(" · ")}`;
    const wk = g.secondary && typeof g.secondary.usedPct === "number" ? g.secondary : null;
    if (wk?.resetsAt) line += ` · resets ${fmtReset(wk.resetsAt)}`;
    lines.push(line);
  }
  for (const m of lim.models ?? []) lines.push(`  ${m.name} week: ${fmtLeft(leftOf(m))}% left` + (m.resetsAt ? ` · resets ${fmtReset(m.resetsAt)}` : ""));
  if (cli === "codex" && data?.limits?.codexOwn) {
    const own = data.limits.codexOwn;
    const ws = quotaWindows(own);
    if (ws.length) {
      const b = ws.reduce((a, w) => (w.left < a.left ? w : a), ws[0]);
      lines.push(`  ${own.name ?? "Own model"}: ${leftText(b)}`);
    }
  }
  const plan = planLabel(lim);
  if (plan || lim.credits) {
    const credits = lim.credits ? `credits ${lim.credits.unlimited ? "unlimited" : lim.credits.balance ?? "0"}` : null;
    lines.push(`  ${[plan, credits].filter(Boolean).join(" · ")}`);
  }
  return lines;
}

// The status bar's payload: compact items for the bar itself, and per CLI a tooltip
// with the detail — the day's models, the week, and rate-limit resets where the
// CLI's own logs carry them (Codex does; Claude's and agy's logs do not, so nothing
// is invented for them). Today first; the latest day with usage as the fallback.
// Each official app's brand mark, drawn by office-chrome from the mods root.
export const CLI_ICONS = {
  claude: "mods/office-chrome/claude.svg",
  codex: "mods/office-chrome/codex.svg",
  agy: "mods/office-chrome/agy.svg",
};

export function usageBar(data, today) {
  const days = data?.days ?? [];
  for (const date of [today, ...days.map((d) => d.date)]) {
    const rows = usageRows(data, date);
    if (!rows.length) continue;
    const day = days.find((d) => d.date === date);
    // An app with a quota reading but no tokens that day still shows its quota: an idle
    // Codex or agy is just when its reset is worth a look.
    const idle = Object.keys(data?.limits ?? {})
      .filter((cli) => CLI_LABEL[cli] && !rows.some((r) => r.cli === cli) && quotaWindows(data.limits[cli]).length)
      .map((cli) => ({ cli, label: CLI_LABEL[cli], tokens: 0, cost: null, frac: 0, week: days.map((d) => ({ date: d.date, tokens: d.clis?.[cli]?.tokens ?? 0, cost: d.clis?.[cli]?.cost ?? null })) }));
    const items = [...rows, ...idle].map((r) => {
      const models = Object.entries(day?.clis?.[r.cli]?.models ?? {})
        .sort((a, b) => b[1].tokens - a[1].tokens)
        .map(([m, v]) => `  ${m}: ${fmtTokens(v.tokens)}${v.cost !== null ? ` · ${fmtCost(v.cost)}` : ""}`);
      const lines = [`${r.label} · ${date === today ? "today" : date}: ${fmtTokens(r.tokens)} tokens${r.cost !== null ? ` · ${fmtCost(r.cost)} est.` : ""}`, ...models, `  7 days — ${weekTip(r)}`];
      const acc = data?.accounts?.[r.cli] ?? null;
      const accLine = acc?.email ? `  Account: ${acc.name ? `${acc.name} · ` : ""}${acc.email}` : acc?.provider ? `  Signed in via ${acc.provider}` : null;
      if (accLine) lines.splice(1, 0, accLine);
      const q = quotaLines(data, r.cli);
      const limAt = data?.limits?.[r.cli]?.at;
      if (q.length) lines.splice(1, 0, limAt ? `  Quota · as of ${fmtReset(limAt)}:` : "  Quota (subscription):", ...q);
      const lim = data?.limits?.[r.cli];
      const wins = quotaWindows(lim);
      // An agent that meters several model groups (agy) applies one of them to the
      // model in use; the bar shows that group. The footer chip shows the five-hour
      // window (a plan without one, its tightest); `tightest` orders the Usage window.
      const pool = lim?.activeGroup ? wins.filter((w) => w.scope === lim.activeGroup) : wins;
      const source = pool.length ? pool : wins;
      const least = (ws) => (ws.length ? ws.reduce((a, w) => (w.left < a.left ? w : a), ws[0]) : null);
      const binding = least(source.filter((w) => w.tag === "5h")) ?? least(source);
      const quota = binding ? {
        pct: binding.left,
        label: fmtLeft(binding.left),
        tag: wins.length > 1 ? binding.tag : null,
        tone: binding.left > 50 ? "ok" : binding.left > 20 ? "low" : "crit",
        scope: binding.scope,
        tightest: least(source).left,
        activeGroup: lim?.activeGroup ?? null,
        windows: wins,
        groups: (lim?.groups ?? []).map((g) => ({ name: g.name, models: g.models ?? [] })),
        plan: planLabel(lim),
        credits: lim?.credits?.balance ?? null,
        asOf: lim?.at ?? null,
      } : null;
      return {
        cli: r.cli,
        label: r.label,
        icon: CLI_ICONS[r.cli] ?? null,
        account: acc,
        quota,
        note: lim?.note ?? null,
        text: r.cost !== null && r.cost !== undefined ? `${fmtTokens(r.tokens)} · ${fmtCost(r.cost)}` : fmtTokens(r.tokens),
        tip: lines.join("\n"),
      };
    });
    // The headline is the machine total — every project on this computer, all the
    // tracked apps summed; the per-app chips beside it are the same day's split.
    const priced = rows.filter((r) => r.cost !== null && r.cost !== undefined);
    const total = {
      tokens: rows.reduce((a, r) => a + r.tokens, 0),
      cost: priced.length ? priced.reduce((a, r) => a + r.cost, 0) : null,
    };
    total.text = total.cost !== null ? `${fmtTokens(total.tokens)} · ${fmtCost(total.cost)}` : fmtTokens(total.tokens);
    total.tip = [
      `Machine total · ${date === today ? "today" : date} — every project on this computer, from each app's own logs.`,
      ...rows.map((r) => `${r.label}: ${fmtTokens(r.tokens)}${r.cost !== null && r.cost !== undefined ? ` · ${fmtCost(r.cost)}` : ""}`),
    ].join("\n");
    return { label: date === today ? "TOTAL · TODAY" : `TOTAL · ${date.slice(5)}`, total, items };
  }
  return null;
}
