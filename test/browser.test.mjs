// Tests for office-files' browser helpers (lib.js): the pure parts only —
// which URLs are never taken, which files count as HTML, and file:// URLs.
// No Herdr needed:
//
//     node test/browser.test.mjs

import { SKIP_URL, fileUrl, isHtmlFile } from "./../mods/office-files/lib.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL:", m); } };

ok(SKIP_URL.test("https://github.com/login?next=/x"), "github login skipped");
ok(SKIP_URL.test("https://accounts.google.com/signin"), "google accounts skipped");
ok(SKIP_URL.test("https://myteam.okta.com/app"), "okta skipped");
ok(!SKIP_URL.test("https://github.com/bboydanced/herdr-office/pull/1"), "a PR is not a sign-in page");
ok(!SKIP_URL.test("http://localhost:5173/"), "localhost dev server taken");

ok(isHtmlFile("index.html") && isHtmlFile("a/b.HTM") && !isHtmlFile("app.js") && !isHtmlFile("html.txt"), "html extensions only");
ok(fileUrl("/home/x/my page.html") === "file:///home/x/my%20page.html", "file url encoded per segment");
ok(fileUrl("/a/b#c.html") === "file:///a/b%23c.html", "hash in a name cannot break the url");

console.log(`browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
