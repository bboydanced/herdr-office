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

// The status bar's payload: compact items for the bar itself, and per CLI a tooltip
// with the detail — the day's models, the week, and rate-limit resets where the
// CLI's own logs carry them (Codex does; Claude's and agy's logs do not, so nothing
// is invented for them). Today first; the latest day with usage as the fallback.
export function usageBar(data, today) {
  const days = data?.days ?? [];
  for (const date of [today, ...days.map((d) => d.date)]) {
    const rows = usageRows(data, date);
    if (!rows.length) continue;
    const day = days.find((d) => d.date === date);
    const items = rows.map((r) => {
      const models = Object.entries(day?.clis?.[r.cli]?.models ?? {})
        .sort((a, b) => b[1].tokens - a[1].tokens)
        .map(([m, v]) => `  ${m}: ${fmtTokens(v.tokens)}${v.cost !== null ? ` · ${fmtCost(v.cost)}` : ""}`);
      const lines = [`${r.label} · ${date === today ? "today" : date}: ${fmtTokens(r.tokens)} tokens${r.cost !== null ? ` · ${fmtCost(r.cost)} est.` : ""}`, ...models, `  7 days — ${weekTip(r)}`];
      const lim = r.cli === "codex" ? data?.limits?.codex : null;
      for (const w of [lim?.primary, lim?.secondary]) {
        if (w && w.usedPct !== null && w.resetsAt) lines.push(`  ${windowLabel(w.windowMins)}: ${Math.round(w.usedPct)}% used · resets ${fmtReset(w.resetsAt)}`);
      }
      return {
        cli: r.cli,
        label: r.label,
        text: r.cost !== null && r.cost !== undefined ? `${fmtTokens(r.tokens)} · ${fmtCost(r.cost)}` : fmtTokens(r.tokens),
        tip: lines.join("\n"),
      };
    });
    return { label: date === today ? "USAGE · TODAY" : `USAGE · ${date.slice(5)}`, items };
  }
  return null;
}
