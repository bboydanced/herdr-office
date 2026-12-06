// office-files' link handler (declared in mod.json): cmd-click (Ctrl-click) a web
// link in a terminal and it opens in a browser pane beside the click, through
// browser.js. Anything it cannot serve is passed on ("pass") to the system
// browser: sign-in pages, and machines without terminal-browser.
import { SKIP_URL } from "./lib.js";
import { openBrowserPane } from "./browser.js";

export async function handleLink({ link, source }) {
  const url = link?.raw ?? link?.url ?? "";
  if (!/^https?:\/\//i.test(url) || SKIP_URL.test(url) || !source?.pane) return "pass";
  const opened = await openBrowserPane({ pane: source.pane, tab: source.tab, on: source.machine ?? null, url }).catch(() => false);
  return opened ? "handled" : "pass";
}
