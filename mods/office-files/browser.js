// Opening web pages inside Herdr, for office-files: cmd-clicked links in terminals
// (link.js, this mod's link handler) and "Open in browser pane" on an HTML file's
// right-click menu both land here. The page opens in terminal-browser
// (https://terminal-browser.com), a real browser drawn inside a pane beside the one
// you were in — a dev server, a PR, a preview deploy, a local HTML file.
//
// One browser pane per tab: the next open replaces it, so panes don't pile up.
// Sign-in pages are never taken (they need your real browser's cookies and
// passkeys), and a machine where terminal-browser is missing or will not start
// falls back to the system browser; a failed start is remembered for a day, so a
// blocked install doesn't warn on every click.
//
// The link-handler approach follows herdr-pixel-hq-plus (MIT); see NOTICE.
import { exec, panes, run } from "herdr";

const RETRY_AFTER = 24 * 60 * 60 * 1000;
const FIND = 'command -v terminal-browser 2>/dev/null || { [ -x "$HOME/.local/bin/terminal-browser" ] && echo "$HOME/.local/bin/terminal-browser"; }';

const toolKey = (on) => `office-browser.tool.${on ?? "local"}`;
const remember = (on, v) => { try { localStorage.setItem(toolKey(on), JSON.stringify(v)); } catch {} };
const forget = (on) => { try { localStorage.removeItem(toolKey(on)); } catch {} };
const recall = (on) => { try { return JSON.parse(localStorage.getItem(toolKey(on)) ?? "null"); } catch { return null; } };

// The terminal-browser program on that machine, or null when it is missing or won't start.
export async function browserTool(on) {
  // Either answer is trusted for a day, then looked up again: the tool may have been
  // installed, moved or removed since.
  const seen = recall(on);
  if (seen && Date.now() - (seen.at ?? 0) < RETRY_AFTER) return seen.path ?? null;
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

// Open `url` in the tab's browser pane, split right of `pane`. True when it opened;
// false when the caller should fall back to the system browser.
export async function openBrowserPane({ pane, tab, on, url }) {
  const path = await browserTool(on ?? null);
  if (!path || !pane) return false;
  try {
    const mine = `office-browser.pane.${tab}`;
    const before = localStorage.getItem(mine);
    const old = before && panes().find((p) => p.pane === before && p.tab === tab);
    if (old) run("pane.close", { pane: old.pane });
    const made = await run("pane.split", { pane, direction: "right", argv: [path, "open", url] });
    // A path that no longer starts is looked up afresh next time.
    if (!made?.pane) { forget(on ?? null); return false; }
    try { localStorage.setItem(mine, made.pane); } catch {}
    run("pane.focus", { pane: made.pane });
    return true;
  } catch {
    forget(on ?? null);
    return false;
  }
}
