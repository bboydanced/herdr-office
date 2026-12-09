# Upstream provenance (draft — final NOTICE entry lands in stage 6)

mods/office-swarm and the accompanying skills/, extensions/, adapters/,
tests/ and scripts/install.py files in this repository are a copy of
herdr-swarm (https://github.com/shentry/herdr-swarm), Copyright (c) 2026
shentry, MIT License — see LICENSE in this folder.

Pinned upstream commit: 743b4d004275737c536389d9c80d315cb6d23206
Imported as-is on 2026-12-09 (fork stage 0). Renames to office-swarm,
the data-home move and UI integration happen in later stages; the full
attribution entry will be added to the repository NOTICE at stage 6.

Deviations from a literal tree copy, to avoid clobbering this repo:
- upstream README.md / RECIPE.md are kept as README.upstream.md /
  RECIPE.upstream.md in this folder (this repo has its own README/RECIPE);
- upstream package.json is kept as package.upstream.json in this folder
  (this repo already has a root package.json);
- upstream .gitignore was not imported (this repo has its own).
