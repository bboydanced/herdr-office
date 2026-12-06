// Cmd-click (Ctrl-click) a web link in a terminal: it opens in terminal-browser
// (https://terminal-browser.com), a real browser drawn inside a Herdr pane beside the
// one you clicked, instead of your system browser. A dev server an agent started, a PR,
// a preview deploy, docs an agent printed — you never leave the office.
//
// One browser pane per tab: a second click replaces it, so panes don't pile up.
// Anything this handler cannot serve is passed on ("pass") to the system browser:
// sign-in pages (they need your real browser's cookies and passkeys), and machines
// where terminal-browser is missing or will not start. A failed start is remembered
// for a day, so a blocked install doesn't warn on every click.
//
// The link-handler approach follows herdr-pixel-hq-plus (MIT); see NOTICE.
import { exec, panes, run } from "herdr";

const SKIP = /^https?:\/\/(accounts\.google\.com|login\.microsoftonline\.com|github\.com\/login|id\.atlassian\.com|appleid\.apple\.com|[^/]*okta\.com)\b/i;
const RETRY_AFTER = 24 * 60 * 60 * 1000;
const FIND = 'command -v terminal-browser 2>/dev/null || { [ -x "$HOME/.local/bin/terminal-browser" ] && echo "$HOME/.local/bin/terminal-browser"; }';

const toolKey = (on) => `office-browser.tool.${on ?? "local"}`;
const remember = (on, v) => { try { localStorage.setItem(toolKey(on), JSON.stringify(v)); } catch {} };
const recall = (on) => { try { return JSON.parse(localStorage.getItem(toolKey(on)) ?? "null"); } catch { return null; } };

// The terminal-browser program on that machine, or null when it is missing or won't start.
async function tool(on) {
  const seen = recall(on);
  if (seen?.path) return seen.path;
  if (seen && Date.now() - seen.at < RETRY_AFTER) return null;
  try {
    const found = await exec("sh", ["-lc", FIND], { on, timeout: 5000 });
    const path = found.code === 0 ? (found.stdout ?? "").trim().split("\n")[0] : "";
    if (!path) { remember(on, { path: null, at: Date.now() }); return null; }
    const ok = await exec(path, ["--version"], { on, timeout: 15000 });
    remember(on, { path: ok.code === 0 ? path : null, at: Date.now() });
    return ok.code === 0 ? path : null;
  } catch {
    remember(on, { path: null, at: Date.now() });
    return null;
  }
}

export async function handleLink({ link, source }) {
  const url = link?.raw ?? link?.url ?? "";
  if (!/^https?:\/\//i.test(url) || SKIP.test(url) || !source?.pane) return "pass";
  try {
    const path = await tool(source.machine ?? null);
    if (!path) return "pass";
    const tab = source.tab;
    const mine = `office-browser.pane.${tab}`;
    const before = localStorage.getItem(mine);
    const old = before && panes().find((p) => p.pane === before && p.tab === tab);
    if (old) run("pane.close", { pane: old.pane });
    const made = await run("pane.split", { pane: source.pane, direction: "right", argv: [path, "open", url] });
    if (!made?.pane) return "pass";
    try { localStorage.setItem(mine, made.pane); } catch {}
    run("pane.focus", { pane: made.pane });
    return "handled";
  } catch {
    return "pass";
  }
}
