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

// The footer strip's payload: pre-formatted, so office-chrome only has to draw it.
// Today's rows; when today has nothing yet, the most recent day with any usage,
// labelled by its date — an empty strip would look like a broken one.
export function usageStrip(data, today) {
  const days = data?.days ?? [];
  const label = (date) => (date === today ? "USAGE · TODAY" : `USAGE · ${date.slice(5)}`);
  for (const date of [today, ...days.map((d) => d.date)]) {
    const rows = usageRows(data, date);
    if (rows.length) {
      return {
        label: label(date),
        items: rows.map((r) => ({
          label: r.label,
          text: r.cost !== null && r.cost !== undefined ? `${fmtTokens(r.tokens)} · ${fmtCost(r.cost)}` : fmtTokens(r.tokens),
          tip: weekTip(r),
        })),
      };
    }
  }
  return null;
}
