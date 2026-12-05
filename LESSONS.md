# Lessons

What this project has learned the hard way. The retro workflow writes
here; the boss and every hire read this file before starting work (their
rules and tasks say so).

Keep it short: one dated entry per lesson — the rule, then why, in a line
or two, and the layer it binds (harness, loop, graph or memory). Merge
duplicates instead of repeating them. A lesson that no longer applies is
removed, not argued with.

## 2026-11-20 — Build the preview with the python3 that has Pillow

`tools/build-preview.py` needs Pillow from the matching python3; with the
wrong interpreter the preview build fails or silently skips. Say which
python3 in the command, every time. Layer: harness.
