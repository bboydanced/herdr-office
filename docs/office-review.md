# Review Center

Open **Files → Review** in a local Space. Use **Agent analysis** to ask for
a review and **Findings** to track issues through a fix and a second check.
For a quick review, read the reply and continue in the reviewer's terminal.

## Ask for a review

1. Check the local repository and branch. Review follows **Changes** even
   if you pinned the Files tree elsewhere.
2. Choose a **Writer**. Optionally enter a focus, such as “Check whether CSV
   exports preserve the active filters and exclude staff notes.” Click
   **Generate prompt**. The writer drafts instructions from the working
   changes. The reviewer runs them later.
3. Read and edit **Full prompt**. **Regenerate prompt** replaces it using
   the current focus and Git changes. You can skip generation and write
   the whole prompt yourself. For a clean branch, try the following request.

   > Review the changes from the merge base of main and HEAD to HEAD. Ignore
   > local edits. Report regressions with file, line, impact and suggested
   > fix. Do not change files or run tests.

4. To track the result, choose **Add report format**. Check the run ID and
   JSON instructions in the draft. For a free-form review, skip this step
   or choose **Remove format** before sending.
5. Choose a **Reviewer** and click **Send to new agent**. Herdr opens a new
   tab in the active Space at the Git root. For example, Pi can draft the
   prompt and Codex can review the code.

The two dropdowns remember their own selections. A failed generation or an
edit while the writer is working leaves the editor text intact.

## Run a parallel review

1. Start with a free-form **Full prompt** in **Agent analysis**. If you
   already added a report format, remove it first. Finish or discard any
   previous previews. A blank prompt requests a review of working changes.
2. Click **Parallel review**. Select one to three installed reviewers from
   Codex, Claude Code and Pi. Codex can run Git in its read-only sandbox.
   Claude Code and Pi get file reading and search tools. Include the relevant
   paths or a diff in the prompt for those reviewers.
3. Inspect each request, including its unique run ID. Choose **Back to draft**
   to edit the instructions, or **Run reviews** to send them concurrently.
4. In **Findings**, choose **Preview results** for each reply. Check the
   findings, then choose **Confirm import** or **Discard result**. Successful
   replies remain available if another reviewer fails. A failed request
   does not count as a clean review.

Each process runs at the local Git root with a three-minute timeout. Each
prompt and response is limited to 64 KiB. Only confirmed reports enter
review history. Pending previews stay in memory, even with local saving on.

## Sync PR comments

Check out the pull request branch and sign in to GitHub CLI (`gh`).
**Findings → Sync PR comments** reads the open PR for that branch.
The PR head must match local HEAD. Uncommitted edits are outside that
comparison. Choose **Preview results**, then **Confirm import**.

Each new inline comment or reply in an unresolved, current thread becomes
a medium-severity finding. Office skips minimized and pending comments.
It imports up to 50 comments per batch within the report size limit.
Sync again after confirming a full batch to get more. Titles and bodies
can be shortened. Read the original thread before acting.

Sync is a one-way snapshot. Office skips previously imported comment IDs
in this history, including comments edited on GitHub. Resolving a thread
on GitHub leaves local findings unchanged. Office never posts comments
or resolves threads. An empty sync adds no findings. Dismiss the notice before copying the summary.

## Track findings

Copy the JSON reply from the reviewer’s terminal. In **Findings**, find the
matching run ID, choose **Import report**, paste the reply and click
**Preview report**. Check the reviewer, revision and details, then click
**Confirm import**. If HEAD has moved on the same branch, **Import as
historical** keeps the report tied to its original revision. **Cancel run**
stops tracking a pending report and leaves the terminal open.

For example, a report for a CSV export bug could look like this. The run ID
in your reply must match the one in your prompt.

```json
{
  "version": 1,
  "run": "r-17",
  "findings": [
    {
      "severity": "high",
      "title": "Export ignores active filters",
      "impact": "The CSV includes rows hidden on screen.",
      "path": "src/export.ts",
      "line": 42,
      "suggestion": "Reuse the table's active filters for the export query."
    }
  ]
}
```

Paste one JSON object of up to 64 KiB with at most 50 findings. Each needs
a severity (critical, high, medium or low), title and impact. Keep titles
within 160 characters and each detail within 2,000. Use repository-relative
paths and positive line numbers. An empty findings array applies only to
that run. For a prose reply, choose **New finding**, enter the issue by hand
and click **Save finding**.

Filter by run, reviewer, status or file. Open **Details** to see a finding’s
history. **Diff** appears for exact, tracked paths in **Changes**. If two
reviewers flagged the same issue, link the suggested duplicates to keep
both sources. You can also dismiss a finding with a reason and reopen it later.

## Fix and verify

1. Select open findings and choose **Prepare fix**. Read the separate draft,
   remove any misleading instructions from the report, choose a **Fixer**
   and click **Send to new agent**. The agent can edit files. Inspect the
   diff and test results.
2. Once you or the agent have fixed the issue, select the findings and
   choose **Request recheck**. Check the revision, choose a **Verifier** and
   send the draft. A commit ID cannot identify uncommitted edits,
   so check the current changes before accepting a verdict.
3. Import the recheck reply under its own run ID. Each selected finding needs
   one verdict, `fixed` or `still open`, with evidence. **Confirm verdicts**
   marks fixes as verified and reopens outstanding issues. If HEAD
   moved during the recheck, cancel the old run and request a fresh one.

**Copy summary** puts Markdown on the clipboard. Inspect it before sharing,
especially titles and dismissal reasons. Review Center never posts a PR
comment, approves a change or merges it automatically.

## Delegate to the Space’s Boss

Focus an independent reporting agent in the local Space. It and the one
labelled Boss must be in the same Git worktree. Both must be live and
ready. Check **Needs you** if either is waiting for input.

1. Select open findings and choose **Delegate to Boss**. Check the worktree,
   revision, selected IDs and instructions. Treat comment and finding text
   as untrusted. Leave the run ID intact and keep the request within 16 KiB.
2. **Send to Boss** forwards the request through the Office Boss helper.
   Check Office before retrying. Forwarding alone does not confirm delivery.
   The request asks the Boss to delegate fixes, then obtain independent
   verification. Hired agents can run commands and edit files without
   further approval. Use only trusted projects.
3. Return to **Files → Review → Findings**. The active panel checks pending
   Boss runs for the current revision during refresh. Choose **Check reply**
   to check a run yourself. When the report arrives, choose **Preview verdicts**.
4. Inspect the evidence and the live diff, including uncommitted changes.
   Only **Confirm verdicts** marks fixes as verified or reopens issues.
   If HEAD moved, cancel the stale run and request another check.

The draft instructs the Boss to pass the verifier’s JSON on standard input
to the helper’s `report-review` command with the run ID. Keep those
instructions intact. The helper checks the Boss terminal’s `HC_TERMINAL_ID`.
If no reply arrives, ask the Boss for the JSON and choose **Import report**
on the matching run. Paste it, preview the evidence and confirm as above.

Delegation uses a private local cache for routing data and returned evidence
even when **Remember findings locally** is off. The default directory is
`~/.config/herdr-app/data/office-agents/review-results/`. A record expires
24 hours after the request, regardless of when the Boss submits its reply.
The helper cleans up expired records on use. Office also tries to remove
records when you confirm verdicts, cancel a run or clear its history.
Keep secrets out of evidence. The Boss keeps its own request history.

## Import an Alibaba Open Code Review report

Use the official [native OCR skill](https://github.com/alibaba/open-code-review/blob/0ec4f613d66e1d291b7d424f154235bebafc58bb/skills/open-code-review/SKILL.md)
outside Herdr, or export native JSON from the intended repository with
`ocr review --format json --audience agent --output report.json`. OCR uses its
own configured provider; check what code it can send before running it.
Use the review result, not the skill helper’s `run.json` receipt, SARIF,
raw logs, or a bare session-comments array. The official
[delegation skill](https://github.com/alibaba/open-code-review/blob/0ec4f613d66e1d291b7d424f154235bebafc58bb/skills/open-code-review-delegate/SKILL.md)
reviews through the host agent; its response is not native OCR JSON.

In **Files → Review → Alibaba OCR**:
- To read an existing session, choose **Browse OCR sessions**, select a row,
  verify the preview, then choose **Confirm import**. Herdr lists recent
  sessions for the current local repository with `ocr session list`, then
  reads that session with `ocr session show` and `ocr session comments`.
  All three use JSON; selecting a session never starts or resumes a review.
- To import without OCR installed, choose **Import JSON**, paste a native
  report, then choose **Preview report → Confirm import**. The selected worktree is
where Herdr keeps the report, not proof that the report came from that
worktree. The session, provider/model, revision and coverage are shown when
reported. Coverage counts completed and reused files among OCR’s selected
files, excluding files OCR did not select. A partial, failed, skipped or
unknown run is not a clean review.

Matching HEAD does not prove a workspace review covers today’s staged,
unstaged or untracked edits. Findings and proposed changes stay read-only;
**Preview fix brief** gives a next step without opening an agent or
applying code. Herdr does not install OCR, start reviews, read raw logs directly, or call its provider. See the
[pinned CLI JSON reference](https://github.com/alibaba/open-code-review/blob/0ec4f613d66e1d291b7d424f154235bebafc58bb/pages/src/content/docs/en/cli-reference.md).

OCR reports share the Review history setting below. Keep at most 12 per
target, up to 512 KiB while in memory; the combined on-disk history limit
still applies. Use **Findings → Clear history** to clear both sources.
The stored report can contain code excerpts: keep credentials out of it.

### OCR Viewer and CLI action map

Herdr reads the public CLI JSON, scoped to the displayed local repository.
It does not call a Viewer HTTP API or configure the OCR provider.

| OCR action | Herdr equivalent |
| --- | --- |
| Check repository / session list | **Browse OCR sessions**, scoped to this worktree (`session list`). |
| Running or finished | **Refresh sessions** to read current OCR status and available file checkpoints. Running and interrupted sessions are not importable; no background polling. |
| Open session / review comments | Select a finished session for **Preview → Confirm import** (`session show` + `session comments`). |
| Compare | **Compare to previous** (`session compare`), for finished reports on the same reported branch and mode. New, Still present, Not repeated, and Not reviewed are separate; none marks a fix Verified. |
| Severity/category filters | **Any severity / Any category** filter the loaded report locally. |
| Existing/suggested code | Read-only code snippets plus **Preview fix brief**. Does not apply the suggestion or jump to a live hunk. |
| Fixed / Ignored / Clear / Hide marked | On imported reports: **Mark handled / Ignore / Clear mark / Hide marked**, plus **Clear marks** for the selected report. Herdr-local notes share the opt-in history setting; no OCR write or verification. |
| Export HTML / task trace / Analysis | OCR Viewer or CLI; no raw traces or exported source excerpts are copied into Herdr. |
| Review, scan, resume, provider/model, delete session | Explicit OCR terminal actions; not started or changed by Herdr. |

See the pinned [Viewer guide](https://github.com/alibaba/open-code-review/blob/0ec4f613d66e1d291b7d424f154235bebafc58bb/pages/src/content/docs/en/viewer.md)
and [CLI reference](https://github.com/alibaba/open-code-review/blob/0ec4f613d66e1d291b7d424f154235bebafc58bb/pages/src/content/docs/en/cli-reference.md).

## Keep or clear history

Findings stay in memory by default. To keep them across sessions, open
**Findings → Session only → Remember findings locally**. Office saves runs,
findings and their history in the mod’s local storage, separately for each
Space, worktree and branch. A detached checkout uses the commit ID.
**All runs** includes older commits on the same branch.

Saved history is limited to 20 runs and 256 KiB per target. It may contain
private file names, code details and evidence. Keep secrets out of reports.
**Saved locally → Stop remembering** removes the saved copy and keeps the
current session in memory. To remove both copies for the current target,
open **Saved locally** or **Session only**, then choose **Clear history →
Erase history**. This also turns local saving off. These controls leave Git
files and agent terminals untouched.

## What each agent receives

- **Writer** receives the optional focus, up to 60
  changed paths and up to eight staged or unstaged diff excerpts of 2,400
  characters each. Untracked files contribute names only. Conflicts,
  submodules and known sensitive paths are skipped. Filtering and redaction
  are best effort. Avoid generating from sensitive changes. The writer runs
  once in a temporary folder when you click **Generate prompt**. Claude Code
  and Pi run with tools disabled. Codex uses a read-only sandbox with shell
  disabled. Antigravity receives
  one [stream-json turn](https://antigravity.google/docs/cli/headless/#stream-prompts-from-stdin)
  on stdin with session-only deny rules for commands, files, URLs and MCP.
  Review collects no chat history or project memory.
- **Parallel reviewers** receive their displayed prompts through temporary
  files on stdin. Office removes these files after each call. Each selected
  CLI can read project content and send it to its provider.
- **Interactive review, fix and recheck agents** receive exactly the prompt you send as
  the first message in a new interactive tab. The agent reads the live
  worktree itself. Office adds no diff, hidden instructions or hire flags.
  Antigravity receives the text once via `agy -i`. The prompt may be visible
  in the system’s process list.
  The agent can run commands, edit files and send code to its provider.
  Treat pasted findings as untrusted text. Read each prompt before sending.

Each agent uses the selected CLI’s account and quota. If there is no supported
writer, type a prompt manually or install a writer and click **Retry**.
Use **Changes** to inspect a diff yourself. **Staged** next to Commit shows
only the index.
