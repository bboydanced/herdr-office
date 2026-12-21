import assert from "node:assert/strict";
import test from "node:test";
import { formatHandoff } from "../mods/office-agents/lib.js";

test("formatHandoff produces a clean 4-point editable template with optional notes", () => {
  const base = formatHandoff({ space: "Front UI", tab: "main", branch: "feat/filters", agent: "Claude Code" });
  assert.equal(base, [
    "Context: Front UI › main · feat/filters · Claude Code",
    "- Goal: ",
    "- Verified: ",
    "- Checked: ",
    "- Next: ",
  ].join("\n"));

  const filled = formatHandoff({
    space: "API",
    tab: "service",
    goal: "Keep filter across pages",
    verified: "UI drops query param on page 2",
    checked: "Read UI diff; tests not run",
    next: "Check API contract (read-only)",
    note: "Line 1\nLine 2",
  });
  assert.ok(filled.includes("Context: API › service"));
  assert.ok(filled.includes("- Goal: Keep filter across pages"));
  assert.ok(filled.includes("Notes:\nLine 1\nLine 2"));

  const bare = formatHandoff();
  assert.equal(bare, ["- Goal: ", "- Verified: ", "- Checked: ", "- Next: "].join("\n"));
});
