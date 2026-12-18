# Office Review · Agent analysis

Open **Files → Review**. The writer drafts a review prompt; the reviewer
runs it in a new terminal. You choose each agent separately. For example,
use Pi to prepare a prompt and Codex to review the code.

## Ask for a review

1. Check the local repository and branch. Review follows **Changes**, not a
   separately pinned Files tree.
2. Choose a **Writer**. Optionally enter a focus, such as “Check whether CSV
   exports preserve the active filters and exclude staff notes.” Click
   **Generate prompt**. This asks AI to write a prompt from the working
   changes, not to perform the review.
3. Read and edit **Full prompt**. **Regenerate prompt** replaces it using
   the current focus and Git changes, not the draft text. You can skip
   generation and write the whole prompt yourself. For a clean branch, try:

   > Review the changes from the merge base of main and HEAD to HEAD. Ignore
   > local edits. Report regressions with file, line, impact and suggested
   > fix. Do not change files or run tests.

4. Choose a **Reviewer** and click **Send to new agent**. Herdr opens a new
   tab in the active Space at the Git root. Read the reply and continue there.

The two dropdowns remember their own selection. Drafts and focus text stay
in panel memory per worktree and branch. A failed generation or an edit
while the writer is working leaves the editor text intact.

## What each agent receives

- **Writer:** only on Generate, Office sends the optional focus, up to 60
  changed paths and up to eight staged or unstaged diff excerpts of 2,400
  characters each. Untracked files contribute names only. Conflicts,
  submodules and known sensitive paths are skipped. Filtering and redaction
  are best effort; do not generate from sensitive changes. The writer runs
  once in a temporary folder. Claude Code and Pi run with tools disabled;
  Codex uses a read-only sandbox with shell disabled. Antigravity receives
  one [stream-json turn](https://antigravity.google/docs/cli/headless/#stream-prompts-from-stdin)
  on stdin with session-only deny rules for commands, files, URLs and MCP.
  Review collects no chat history or project memory.
- **Reviewer:** only on Send, Office passes exactly **Full prompt** as the
  first message of a new interactive agent. The reviewer reads the live
  worktree itself. Office adds no diff, hidden instructions or hire flags.
  Antigravity receives the text once via `agy -i`, not as a positional
  argument. The prompt may be visible in the system’s process list.
  The agent can run commands, edit files and send code to its provider.
  Read the generated prompt before sending; instructions are not a sandbox.

Both steps use the selected CLI’s account and quota. If there is no supported
writer, type a prompt manually or install a writer and click **Retry**.
Use **Changes** to inspect a diff yourself; **Staged** next to Commit shows
only the index.
