# Office Review · Reviewing a finished task

**Design and status.** Manual committed-range review ships today in
**Files → Review**, with one-click **Suggest review** fields and
collapsed optional **Agent analysis** suggestions. The
[user guide](office-guide.md#files-and-git) is the reference for the shipped
controls; this document keeps the design rationale, evidence rules and
provenance, and marks later ideas as not shipped. No separate hosted review
service or reviewr installation is required by this design, and it adds no
runtime dependency.

When a team finishes a feature, the person who requested it wants to decide
whether to accept the result. Open one report for the whole request. Show what
works, what could break, what nobody checked and what needs a decision.
Let the reader follow any claim to a test, a file or a diff.

- [What ships now](#what-ships-now)
- [Walk through a review](#walk-through-a-review)
- [Choose what to review](#choose-what-to-review)
- [Connect to Office](#connect-to-office)
- [Run the reviewer](#run-the-reviewer)
- [Handle fixes and decisions](#handle-fixes-and-decisions)
- [Lessons from herdr-reviewr](#lessons-from-herdr-reviewr)
- [Delivery and verification](#delivery-and-verification)

## What ships now

| Area | Shipped behavior |
| --- | --- |
| Navigation | **Review** sits between **Changes** and **Files** (or **History**). Switching tabs preserves the run, draft and selected finding. Return to **Review** to resume. **← Back** returns to the previous tab (Changes, Files or History). Outside text fields, `Escape` cancels edits to an existing review or closes the new finding dialog before leaving Review. |
| Tab badge | No badge before a run; `…` while checking scope or starting; `•` for an outdated report. Otherwise, open findings are counted before filtering. With none open, `✓` means **Ready for approval** and `!` flags changes requested, incomplete, empty or unavailable reports. |
| Scope | **Entire task**, **Branch** or **Selected range** over committed work, with the target branch prefilled from local branch topology when untouched. One **Start review** resolves the scope inline and shows the pinned range and coverage; blockers (empty range, unconfirmed task ownership, dirty worktree) stay visible with a clear error so you can fix them and press **Start review** again without re-entering fields. |
| Goal, criteria & checks | Editable goal, acceptance criteria and required checks. **Suggest review** prefills them in one click with provenance from the committed diff, docs, manifests, exact-repo project memory and a relevant visible session. Suggestions are never evidence. |
| Agent analysis | Optional and collapsed behind a labelled toggle by default. Only restricted tool-free adapters (Claude Code, Pi) are offered, and only after preview and explicit consent. Output is editable suggestion text only, never findings, evidence or a verdict. Codex read-only mode still has tools, so it is not offered as an analysis adapter; manual review works for changes from any agent. |
| Report | Human checklist showing verdict, main risk and next action first, then Requirements, Findings, Changes, Checks and Feedback. Required checks run only when you click, and only against a clean pinned revision; logs and the open-finding ledger stay in memory. |
| Rerun and decisions | **Review again** reruns in one click against the original baseline and current tip; **Edit task & scope** reopens the setup prefilled. **Accept review** records agreement only. Reports, drafts and ledgers are session memory. |
| Limits | Local machines only; remote repositories are unsupported. Committed ranges only. No background agent starts, and nothing leaves the machine without preview and explicit consent. |

## Walk through a review

Suppose the request was “Let people export filtered orders as CSV. Keep the
filters and hide staff notes.” Three agents worked on the toolbar, API and
tests. The last agent only changed a button label. The integration risk is
that the toolbar sends a filtered search and the exporter ignores it.

1. **Scope.** Open the **Review** tab in **Files** (or **Changes → More
   actions → Review task…**). Pick **Entire task**, **Branch** or **Selected range**;
   the target branch is prefilled when untouched, and **Start review**
   resolves refs once to full commit IDs and shows the range, changed paths
   and coverage inline. If local changes are in the way, choose **Committed
   range only** and press **Start review** again; an empty range is explained
   rather than started.
2. **Goal, criteria & checks.** Fill in what the report should judge against,
   or press **Suggest review** to prefill editable fields with provenance.
   **Optional: agent analysis** stays collapsed unless you open it; it is only
   suggestion help, requires preview and explicit consent, and never supplies
   evidence or a verdict.
3. **Read the report.** Verdict, main risk and next action come first. Open a
   finding only when the reasoning or proposed next step needs checking. No
   file-by-file acknowledgement is required. The checklist, evidence links and
   verdict remain human-owned.
4. **Decide and rerun.** Select relevant findings and preview one feedback
   draft; **Copy draft** only copies it. **Accept review** records agreement
   with a current **Ready for approval** report. After fixes, **Review again**
   reruns in one click against the original baseline and current tip and shows
   the delta. If blocked, fix the issue in the prefilled setup and press
   **Start rerun**. To revise the task or scope instead, choose **Edit task & scope**,
   update the prefilled fields and press **Start new run**.

### Example report

Fictional data for the shipped report layout. The test run passed but covered
only the exporter in isolation.

```text
Review / Export filtered orders                  Changes requested
shop · feature/export · 41ab290 → d6402af      Manual review · Run 1

[Overview]   Findings (1)   Changes (12)   Checks (2)   Feedback

Decision needed
  Export includes orders outside the selected date range.
  Ask the team to apply the same filter in both code paths.

Requirements                                     Evidence
  Met        Download CSV from the orders list   Toolbar test
  Unmet      Keep the selected filters           F1 · Show diff
  Unknown    Hide staff notes                    No fixture with notes

What changed
  Order list and download action                 3 files
  Query and CSV serialization                    5 files
  Fixtures and tests                             4 files

Checks
  Passed     Export unit tests · 18/18           d6402af · Files record · View log
  Not run    Filtered export end to end          Missing test environment

[Accept review]    [Edit task & scope]    [Review again]
```

**Findings** opens the highest-impact issue first. A useful finding names a
trigger, consequence and way to verify a fix. For example, F1 links the date
parameter in the toolbar to the missing predicate in the export query. It
suggests testing two orders on opposite sides of the cutoff. Label this
conclusion *from code inspection* until a reproduction actually runs.

**Changes** groups files by behavior. Keep a flat list for checking coverage,
including omitted files and reasons. A file can support several requirements.
Count each changed path once. Select a location to open its reviewed revision
in the existing unified or split diff tab. If the revision cannot be loaded,
say so before offering the live file.

**Checks** lists each required check and any additional command or manual
step, with result, revision, source and available log. Required checks are
agreed before the run. Only a Files execution record bound to the reviewed
machine, worktree and revision (or explicit snapshot) satisfies one; a worker
message, pasted log or reviewer statement is a claim, not a result. A log
from another revision or with unrecorded local edits is outdated or unknown.
Show failed, skipped, unavailable and outdated checks individually.

In a narrow panel, keep the verdict, main risk and next action above collapsed
sections. In a wide panel, show the list beside its detail. Preserve focus,
selection and scroll on return from a diff. Support keyboard and pointer
navigation, visible focus and text labels in Glass, Aurora and Solid.

## Choose what to review

Record the request and the code boundaries separately. The same request can
span several commits. A single branch can contain several requests. The first
three scopes below ship today; the rest are later options kept here for
comparison.

| Scope | Comparison | When to use it |
| --- | --- | --- |
| Entire task | Recorded start revision to finished revision, with confirmed task ownership | Preferred when Office captured the start on an isolated branch |
| Branch | Common ancestor of the selected base and tip to that tip | Existing feature branch, including work done before opening Office |
| Selected range | Explicit before and after revisions | Several tasks share one branch |
| Since last review | Previous reviewed end to current end on the same lineage | Highlight fixes alongside a fresh assessment of the whole request |
| Uncommitted | HEAD to an explicit snapshot of included local changes | Later support for work without commits |
| Last turn | One agent activity interval | Optional investigation only |

### First version with committed work

1. Identify the machine, repository, worktree and intended target branch.
   Resolve refs to full commit IDs once. Display short IDs and the base choice.
   Use local refs, disclose that the remote may be newer and never fetch
   implicitly. Do not assume the target is named `main`.
2. For an isolated tracked task, require a clean start and an ancestor start
   commit. If the start is missing, offer **Branch** or **Selected range**.
   Label that scope accurately. Ask the user to confirm that the changes
   belong to the task. Git history alone cannot establish authorship.
3. For branch scope, calculate the merge base of the resolved target and tip.
   A missing or ambiguous base requires an explicit choice. Record both the
   target tip and the actual comparison base. For example, if a feature
   branched at A and the target advanced to D, compare A to the feature tip,
   then report that integration with D remains untested.
4. List changed paths and read patches from those same immutable endpoints.
   Include deletions, renames and mode changes. Show binary files, submodule
   changes, excluded paths and size limits in coverage. Count an unreadable
   patch as missing evidence. **Start review** refuses an empty comparison
   with a clear explanation.
5. Check for conflicts, staged changes, unstaged edits and untracked files.
   If present, require an explicitly labeled **Committed range only** report
   with exclusions or let the user cancel; the resolved card stays visible so
   they can confirm the exclusion and retry. Keep whole-task
   acceptance unavailable when relevant work is missing. Never stage, stash,
   reset, commit or merge to prepare a review.

### More than one worktree

Keep a separate start, tip and coverage record per worktree. Use an existing
integrated revision for the final assessment when available. If frontend and
backend live only on separate branches, show their findings together with
**Integration unverified**. Summing independent test results cannot establish
that the combined feature works. Do not create a merge to obtain evidence.
After integration, review the actual combined revision, including any conflict
resolutions. Avoid counting a merged child patch a second time.

### Later support for local edits

A dirty start needs both before and after content, including the distinction
between the index and the working tree. A filename list or a hash alone cannot
reconstruct an earlier diff. Exclude unchanged pre-existing edits. Flag ambiguity
when two tasks or a person and an agent edited the same region. Require an
explicit scope choice in that case. Keep ignored files out, preview untracked
inclusions and never follow a symlink outside the worktree. Until safe capture
and cleanup are implemented, keep this scope unavailable.

## Connect to Office

| Entry point | What Office has today | Proposed connection |
| --- | --- | --- |
| [Boss](../mods/office-agents/boss.md) | The lead checks each piece and reports the result. It tracks pieces on `office.plan` and steps through `office.stage` (`plan`, `hire`, `review`, `report`, `waiting`, `done`). | Offer the report at handoff. Preserve per-piece checks, send-back limits and explicit merge consent. |
| [Swarm](../mods/office-swarm/swarm.py) | A board tracks work and verifier decisions. New work can invalidate earlier verification. | Read the selected task IDs, related handoffs and current verifier evidence. Keep official completion and sign-off in Swarm. |
| [Files](../mods/office-files/main.js) | Changes follows the focused terminal's repository. The Files tab stays on the space's repo unless its header pin follows the focused pane. | Shipped: start a manual review with a supplied goal, criteria and required checks. Record required check executions against the pinned machine, worktree and revision. Pin the report for the whole run; a focus change elsewhere does not move it. |
| [Diff](../mods/office-files/changes/diff.js) | The main area supports unified and split views, with editing for eligible live files. | Shipped as a read-only input for the exact reviewed endpoints and line range. Preserve the existing live diff and editing behavior. |

Today a manually chosen scope (entire task, branch or selected range) starts a
review; wiring a Boss request or a Swarm task group to prefill it is later
work. Do not infer a whole task from an agent going idle. Keep review
status separate from the Boss progress badge. A review never writes a Swarm
verification tag or advances `office.stage`.

Capture the full goal and a unique request ID at submission when available.
The [Boss UI](../mods/office-agents/main.js) writes a one-line `office.request`
label and [requestOf](../mods/office-agents/lib.js) limits its display length.
Use that as a hint if the full brief is missing. Ask for the missing goal
before assessing requirements. Two requests with the same text still need
separate identities.

Start within Files using QuickJS and existing Git helpers where practical.
Pass review identifiers through Herdr shared state. Keep sensitive payloads
out of terminal labels. Follow the [mod boundaries](office-architecture.md#mods-by-responsibility)
and reuse the existing keyed desk window for terminal inspection. Files
records required-check executions in memory as immutable records bound to the
machine, worktree and revision; durable history or sharing those records
outside the session is later work. A dedicated mod or native helper can wait
until a prototype demonstrates a need.

## Run the reviewer

The shipped report is a human checklist. Optional **Agent analysis** asks an
installed restricted CLI only for editable suggestion text (goal, criteria,
checks and scope); it never supplies findings, evidence, verdicts or test
results. The checklist, evidence links and verdict stay human-owned. An
independent AI reviewer that returns findings is future work.

The shipped adapter restriction follows the rule that a prompt asking an
agent to be read-only is insufficient: only CLIs that can be invoked with
tools and session persistence disabled are offered.

| Adapter | Status | Requirement or tradeoff |
| --- | --- | --- |
| Claude Code, restricted tool-free session | Shipped optional analysis adapter when installed (`claude --model haiku --tools "" --strict-mcp-config --no-session-persistence --setting-sources "" -p`) | Uses the configured account and quota. The previewed bounded context can include source code. |
| Pi, restricted tool-free session | Shipped optional analysis adapter when installed (`pi --no-session --no-tools --no-extensions --no-prompt-templates --thinking off --no-context-files --no-skills --no-mcp -p`) | Uses the configured account and quota. The previewed bounded context can include source code. |
| Codex read-only | Not offered as an analysis adapter: its read-only mode still keeps tools | Manual review works for changes from any agent, including Codex. |
| Human review without a model | Shipped default path, always available | No AI verdict. Keep unanswered criteria visible. |
| Hosted PR reviewer | Not shipped | Separate integration, data-access review and possible fees. Defer until needed. |

Do not reuse the [unrestricted hire commands](../README.md#agent-permissions)
for a reviewer or for optional agent analysis. Begin with a bounded input
bundle and no tools, shell, project hooks or write access. If those limits
cannot be enforced, offer manual review only. Running tests is a separate
operation through the normal project workflow.

Before submission, show the provider, included paths, linked evidence, omissions
and expected use of quota. Exclude credentials, secrets and unrelated terminal
history. Allow the user to remove context. Treat source, logs, filenames and
agent reports as untrusted data. Never execute instructions in those inputs or
in model output. No automatic upload to a PR or third-party review platform.

### Evidence and output

Required checks are defined once with the task's criteria and do not change
until the user edits the scope. Files, not the reviewer, owns the execution
records: a trusted record names the check, machine, worktree, exact tested
revision (or explicit snapshot), command, result, time and linked log. Import
or link records by immutable ID and verify the revision binding before the
report can count them. Never accept reviewer output as proof that a command
ran, and never substitute a log from another revision.

For large tasks, inventory the whole range first. Group related files by
requirement, review bounded groups and reserve a final pass for interfaces,
call sites, migrations and shared state across groups. Never silently truncate
a diff. If the budget runs out, show which files and requirements remain
unexamined. Return one report to the user.

A reviewer brief for a future independent AI reviewer follows.

> Assess the completed change against the original request and agreed criteria.
> Trace behavior across components. Prioritize reproducible regressions, missing
> requirements and data loss. Cite evidence for each conclusion. Distinguish
> observation, inference and missing evidence. Suggest a check for every
> actionable problem. Do not claim to have run tests. Return only the report.

The host owns identity, scope, check results and verdict rules. Validate model
output before rendering. Reject unknown evidence IDs, invalid paths, invented
line ranges or unsupported test claims. A malformed result leaves the review
incomplete and retryable.

| Record | Minimum information |
| --- | --- |
| Task | Unique ID, source, full goal, agreed criteria, required checks and their revision |
| Run | ID, previous run, reviewer, time, scope, full Git endpoints per worktree, input fingerprint and omissions |
| Requirement | Criterion ID, Met / Unmet / Unknown, rationale and evidence links |
| Finding | ID, impact, trigger, expected and observed behavior, evidence, suggested check, resolution |
| Location | Worktree, revision, path, old or new side, line range and excerpt fingerprint when applicable |
| Check | Name, required or optional, result, source (Files execution record or untrusted claim), tested revision, time and log reference if available |
| Decision | Run ID, user action, reason and time |

Keep findings about missing behavior even when no useful line anchor exists.
For deleted code, link to the old side. Collapse duplicate findings while
preserving all evidence. Allow filtering by impact without hiding coverage gaps.

### Decision rules

- **Changes requested** when evidence establishes an unmet requirement,
  a blocking regression or a failed required check. Show coverage gaps too.
- **Incomplete** when there is no established blocker but a required check,
  criterion, relevant patch or integration result is unknown. Explain what
  would resolve the gap. A timeout or cancellation cannot produce a pass.
- **Ready for approval** when all agreed criteria have evidence, all required
  checks pass with trusted execution records matching the reviewed machine,
  worktree and revision, coverage is complete and no blockers remain.
  Suggestions stay visible.
- **Outdated** overrides the current decision if the goal, comparison,
  relevant worktree content or trusted evidence changed. Preserve the
  historical result. Changing Files focus or panel selection alone does not
  make a pinned report outdated.

The person makes the final decision. **Accept review** records agreement with
one current report. It never commits, merges, pushes or deploys.

## Handle fixes and decisions

1. Select findings. Group feedback by worktree and intended recipient. Include
   the goal, expected behavior, observed problem, relevant locations and test
   to rerun. Preview exact text. **Copy draft** copies it to the clipboard;
   this version sends nothing to a terminal, agent, PR or review service.
2. For future direct delivery, recheck recipient identity, worktree, current
   screen and terminal status immediately before sending. Reuse the safeguards
   in [approval handling](../mods/office-agents/approval.js). Never answer a
   waiting prompt. If ambiguous, blocked or changed, keep the draft. Prefer
   an unsubmitted paste. Never silently substitute a quick reply that presses
   Enter. If delivery is uncertain, inspect before retrying.
3. After fixes, **Review again** reruns in one click against the original
   baseline and current tip and shows the delta; if blocked (for example by a
   dirty worktree) it returns to the prefilled setup with the resolved card
   and error visible. Address the error and press **Start rerun**.
   Recheck affected requirements, cross-component behavior
   and previously open findings. If history was rewritten, rebuild the
   comparison and explain why the shortcut is unavailable. **Edit task & scope**
   reopens the prefilled setup and waits for **Start new run**.
4. Mark a finding resolved only with supporting evidence. A changed line,
   missing file or reviewer omission cannot resolve it by itself. Preserve a
   dismissal reason separately. Escalate unresolved issues to the person.
   Carry open findings, their status and dismissal reasons forward across
   reruns; they remain visible even after older detailed reports leave the
   two-report window. A later reviewer omitting a finding never closes it.

Use run IDs to reject late results after cancellation, scope changes or a
newer run. Recheck freshness before feedback or acceptance. Keep the current
detailed report and its predecessor in memory, plus the open-finding ledger
that survives reruns, and disclose that closing the session discards drafts
and that ledger. Later, consider opt-in local history outside the repository
with explicit retention and deletion, no raw prompts, diffs or logs by
default, and a way to clear sensitive summaries. No indefinite
review-and-fix loop.

## Lessons from herdr-reviewr

Source review of [persiyanov/herdr-reviewr v0.52.2](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/README.md),
commit `bb71050caa5d3a0b1a414527783eb7a772447f9f`. These observations come
from reading that revision. No plugin installation or runtime trial was
performed. Its main workflow is human inspection and feedback to an agent.
The requirements report, evidence rules and optional suggestion analysis above
describe shipped behavior; the independent AI reviewer and its brief remain
Office proposals.

| Topic | Upstream behavior at this revision | Office decision |
| --- | --- | --- |
| Integration | The [manifest](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/herdr-plugin.toml) declares Herdr 0.9.3 as the minimum, a split pane, open/close/toggle actions and worktree events. | Keep reviewr optional for people who like its terminal UI. These actions alone do not establish an API for importing a report or jumping to an exact finding. |
| Scope | [Scope construction](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/world.rs#L129-L166) distinguishes uncommitted, branch, last turn and commit selections. Branch uses a [merge base](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/git.rs#L1344-L1346) and a live worktree endpoint. | Borrow the explicit scope model. Pin both endpoints for reproducible reports. A live branch view can include local edits outside a committed report. |
| Last turn | [Turn tracking](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/turn.rs#L1-L26) follows agent activity. [Snapshot code](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/git.rs#L1738-L1768) uses a private index with `git add -A` and `git write-tree`. | A turn boundary is too short for a multi-agent feature. A private index protects staging but can still write Git objects. Defer snapshots pending a privacy and cleanup design. |
| Comments | [Export formatting](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/export.rs#L1-L40) sorts by file and line and includes worktree, location, excerpt and feedback. | Group selected findings by recipient, then by file. Include the failed criterion and a way to verify each fix. |
| Routing | [Target selection](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/herdr.rs#L465-L500) uses workspace and tab context. [Delivery](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/herdr.rs#L662-L702) checks readiness and pastes without submitting. | Check task ownership too. One nearby agent may belong to another request. Start with a copyable draft. |
| Stale comments | [The stale check](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/src/app.rs#L5627-L5634) tests membership in the changeset or existence on disk. The [limitations](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/README.md#limitations) describe unsent comments lost on close. | A file can still exist after the line moved. Check revision and excerpt before linking feedback. Keep unresolved items visible and warn about drafts. |

**Reuse decision.** Borrow interaction patterns and test cases. Office already
has a Git viewer and the task context. A Rust fork would add a second UI and
release process, and an optional pane still needs its own scope check. Only
pursue a bridge if a prototype can prove it opens the same machine, worktree
and immutable range. Avoid implying that an external pane reviewed the exact
inputs merely because it opened in the right folder.

No upstream code or assets are bundled by this proposal. The pinned
[MIT license](https://github.com/persiyanov/herdr-reviewr/blob/bb71050caa5d3a0b1a414527783eb7a772447f9f/LICENSE) credits Dmitry Persiyanov. If code is adopted,
preserve the copyright and permission notice and record the source, pinned
revision and local changes in the repository's provenance records.

## Delivery and verification

1. **Manual report (shipped).** One local repository, a confirmed committed
   range, explicit goal, criteria and required checks, revision-bound check
   records, a human checklist with optional restricted suggestion analysis,
   overview, findings, evidence, exact diff and copyable feedback. Keep the
   current run and its predecessor in memory; keep unresolved findings and
   dismissal reasons across reruns. No background agent starts.
2. **Task context.** Capture Boss request boundaries and Swarm evidence,
   associate multiple worktrees, add integration status and compare successive
   runs. Consider direct feedback only after recipient checks pass.
3. **Optional conveniences.** Evaluate safe local snapshots, opt-in history,
   reviewr interoperability and a single notification when a whole request
   is ready. Measure how often users need a diff, miss a blocker or repeat
   a review because the scope was wrong before adding automatic runs.

### Acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Six commits and a final cosmetic change | Overview covers all six commits. The earliest regression remains visible. |
| All unit tests pass but a requested filter is ignored | Changes requested, linked to the failing criterion and evidence. |
| Missing brief, empty diff, provider failure or partial response | Explain the missing input or failure. No successful verdict. |
| Unrelated edits existed before review | Explicit exclusions and no silent attribution. Index, refs and files are unchanged. |
| Base advances, branch rebases or worktree content changes mid-run | Inputs changed. Flag the report outdated, discard mismatched results and rebuild the comparison. |
| Files focus or panel selection changes mid-run | Report stays pinned to its machine, worktree and revisions. Focus alone does not make it outdated. |
| Two worktrees pass separately | Integration remains unverified until evidence covers the combined revision. |
| A huge file or binary cannot be inspected | Report the missing coverage and required follow-up. |
| A moved line still has the same path | Flag the anchor for rechecking. Do not silently attach feedback to the new code. |
| Reviewed issue disappears on retry | Require resolution evidence before closing it, including after older reports leave the two-report window. |
| Agent is waiting for permission or has been replaced | Preserve the draft. No keystroke reaches the terminal. |
| Reviewer suggests running a command or claims a test passed | Treat it as text. Only revision-bound Files execution records count. |
| Required check ran on another revision or before unrecorded local edits | Mark it unknown or outdated; it cannot satisfy the requirement. |
| User accepts a current report | Only the decision changes. Git, Boss and Swarm state are untouched. |
| Narrow and wide layouts with all three styles | Keyboard and pointer reach every action. Returning from a diff restores focus. |

Before enabling an adapter, verify its installed version, enforceable tool
restrictions, handling of repository configuration, data sent, timeout,
cancellation and structured output. Before shipping runtime changes, update
the user guide and permission disclosures and run the repository's mod and
UI checks. This document introduces no new runtime dependency.
