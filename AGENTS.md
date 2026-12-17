# Agent guide

Herdr Office is a layout plus QuickJS mods, not a Node application. Start with [README](README.md) for the user workflow, [architecture](docs/office-architecture.md) for the window map and [RECIPE](RECIPE.md) for installation and side effects.

## Where to edit

- Window tree and appearance options: `layouts/office.json`. Theme: `themes/office-night.json`.
- Sidebar and Boss panel: `mods/office-agents/main.js` (the `wide` prop selects the panel). Space rows and ordering: `mods/office-spaces/`.
- Shared Glass controls and palettes: `mods/office-agents/glass.js`. Keep Aurora and Solid fallbacks. Preserve hover and drag handlers when adding reflections.
- Agent and Swarm previews: `mods/office-agents/desk-window.js` owns the single keyed window. Its header and quick replies live in `mods/office-agents/desk.js`. Do not create a second preview window.
- Waiting prompts: `mods/office-agents/approval.js` serves Boss and Swarm. Preserve the screen and terminal checks before sending. Never auto-answer a prompt.
- Boss behavior: `mods/office-agents/boss.md`, `hiring.js` and `hire.sh`. Keep the playbook, permission disclosures and tests aligned. The [Boss skill](docs/office-boss-skill.md) is separate from Swarm coordination.
- Swarm UI and backend: `mods/office-swarm/main.js` and `mods/office-swarm/swarm.py`. Files, Search and Git: `mods/office-files/`.

## Shared code

QuickJS imports must stay within a mod. Edit shared sources under `mods/office-agents/`, not generated copies. Run `bash tools/sync-shared.sh` before loading a mod directly. For a new shared file, add its destinations to `tools/sync-shared.sh` and `.gitignore`. Installation and `npm test` generate copies automatically.

## Verification

Use Node 22+, Git, Perl and Python 3. Respect the user's verification scope. When permitted:

```sh
npm test                              # sync, Node tests, Swarm self-test, Python tests
herdr-app check mods/office-agents    # repeat for each affected mod with Herdr installed
```

Herdr checks can execute real mod commands. Do not use the installer as a test: it changes user configuration. For UI changes, check the narrow sidebar and wide panel, Glass and non-Glass styles, keyboard focus and pointer actions. Report checks skipped or incomplete.

## Documentation and safety

- CI expects `README.md` changes with mod changes unless the PR title includes `[no-docs]`. Keep the README short; put detailed instructions in [the guide](docs/office-guide.md).
- `test/docs.test.mjs` checks paths, hire commands, task stages, credential/network disclosures and attribution. Keep those disclosures in the README.
- Update `RECIPE.md` for dependency, installer or runtime changes. Keep upstream provenance in `NOTICE` and the relevant `UPSTREAM.md`.
- Do not commit credentials, user configuration, generated helpers or local `.office-swarm/` handoffs. Preserve unrelated working-tree changes.
