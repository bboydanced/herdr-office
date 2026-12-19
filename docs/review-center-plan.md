# Review Center implementation plan

**Local Review Center · implementation based on main at 4f6c0a3 (#19)**

This document records the design and acceptance checks. See the [user walkthrough](office-review.md) for the implemented controls. The automated suite exercises real Git repositories with mocked agent launches. Live CLI replies and desktop interaction still require a manual check.

A developer should be able to leave a review, return to the right worktree, see which findings still matter and verify each fix. The first release covers one local Git worktree and branch at a time. It supports multiple reviewers through separate runs.

## Where the results come from

Today [Agent analysis](office-review.md) opens an interactive reviewer in a new tab. In [ReviewView](../mods/office-files/changes/review-ui.js), the launch request returns before the tab appears. Office receives no structured completion event from that call. A launch alone says nothing about the verdict.

Keep **Files → Review** and add two views, **Agent analysis** (default) and **Findings**. The existing free-form path stays available. For a tracked review, the developer chooses **Add report format**, previews the resulting **Full prompt** and sends it. The reviewer replies in its own terminal. The developer pastes the report into **Import report**, previews the validated findings and confirms. This manual step works across CLIs without reading terminal history, watching directories or giving reviewers write access to a report file. A **New finding** form covers prose replies.

## Everyday workflow

1. **Start.** Show the active Changes root, branch or detached commit, reviewer and scope. Choose working changes or a user-specified comparison in the prompt. Inserting the report format creates a draft run ID. The control changes to **Remove format** while the block is present. If the user removes it, offer free-form Send. Never append text at launch.
2. **Collect.** Record a tracked run as *Awaiting report* after dispatch. Show its ID, reviewer, start time and original HEAD. Offer Import and Cancel. Cancellation stops tracking only and leaves the agent terminal alone. A second reviewer gets a separate ID. A timeout, closed tab or missing report never means zero findings.
3. **Triage.** Show open counts by severity, then sort by severity and path. Filter by run, reviewer, status and file. Each row shows severity, title, location and status. A detail view shows impact, suggested fix and history. Open the matching Changes diff when available. Otherwise show the path and explain why navigation is unavailable.
4. **Delegate.** Select one or more open findings from the same target. **Prepare fix** builds a separate editable prompt with only the selected IDs, locations, evidence, suggested changes and requested tests. Pick an agent, inspect the prompt, then explicitly send it to a new tab. Preserve the original review draft. Record who was asked and when.
5. **Verify.** After inspecting the changes or applying a fix manually, choose **Request recheck**. Default to a different reviewer from the fixer when available. Show the new target and selected findings before sending. Present imported verdicts with supporting evidence for confirmation. Only confirmed findings change status.
6. **Summarize.** **Copy summary** produces Markdown with the target, run IDs, open counts, pending checks, verified fixes and dismissal reasons. Omit absolute roots and raw prompts. Flag stale or incomplete runs. No automatic PR comment, merge or approval.

**Example.** Two reviewers flag the same CSV filter bug. The developer links the reports, sends one fix request and commits the patch. The original reports retain their old HEAD. A recheck against the new HEAD records the regression test and the developer confirms the fix. Reopening the finding preserves both reports.

## Report and state contracts

The following is a sample reviewer reply for an example project. Office owns target identity, reviewer identity, timestamps, finding IDs and status transitions.

```json
{
  "version": 1,
  "run": "r-17",
  "findings": [
    {
      "severity": "high",
      "path": "src/export.ts",
      "line": 42,
      "title": "Export ignores active filters",
      "impact": "Rows excluded on screen still appear in the CSV.",
      "suggestion": "Pass the active filters to the export query."
    }
  ]
}
```

- Accept one JSON object, optionally inside a single JSON fence. Require a matching pending run, version 1 and an explicit findings array. An empty array is a report with no findings for that run only. A cancelled run cannot accept a result.
- Limit input to 64 KiB, 50 findings, 160 characters per title and 2,000 per detail field. Require critical, high, medium or low severity, a title and impact. Suggestion and location are optional. Require a positive integer line when supplied with a path. Reject invalid batches atomically with a field-specific error and keep the paste for editing.
- Treat output as untrusted plain text. Reject absolute paths, parent traversal and control characters in paths. Navigate only through an exact match in the current Changes entries using literal paths. Never interpret report text as a command, URI, agent choice or permission.
- Import once per run. Repeating the same report is a no-op. Reject a conflicting second payload. Suggest duplicates across runs using normalized title, path and line. Link only on user confirmation and preserve both sources.
- A recheck has its own run ID and a fixed set of finding IDs. Require one verdict per selected ID, either **fixed** or **still open**, with non-empty evidence. Reject unknown, duplicate or missing IDs. An empty general review cannot verify a fix.

| Finding state | Entry condition | Next action |
| --- | --- | --- |
| Open | Imported, entered manually or reopened | Prepare fix, request recheck after a manual fix, or dismiss with reason |
| Fix requested | User dispatched the fix prompt | Request recheck or return to Open |
| Pending verification | User dispatched a recheck | Confirm evidence or cancel back to the previous state |
| Verified | User accepted evidence for the checked revision | Reopen if the problem recurs |
| Dismissed | User recorded a reason | Reopen |

A run can be awaiting a report, imported or cancelled. A failed dispatch keeps the draft and prior finding state. Display **Needs attention** for open critical or high findings, **Pending** for unresolved work, missing reports or outdated targets, and **Reviewed** only after a current report and no unresolved work. Show dismissed counts separately. These labels do not certify a merge.

## Implementation sequence

Each step is a separately testable change in the existing Office Files mod. Keep QuickJS imports within the mod.

| Step | Work | Exit check |
| --- | --- | --- |
| 1. Data and import | Add pure validation, transitions, ID allocation and a versioned local store beside [review-context.js](../mods/office-files/changes/review-context.js). | Valid, empty, malformed, oversized, repeated, mismatched and cross-worktree reports have deterministic tests. |
| 2. Usable review inbox | Extend [review-ui.js](../mods/office-files/changes/review-ui.js) and wire [Panel](../mods/office-files/changes/panel.js) to the two views. Add opt-in tracking, paste preview, manual entry, filters, diff navigation and dismissal. | Two reviewers can report independently. Reopening the panel restores saved findings. Ordinary Send still passes the exact editor text once. |
| 3. Fix and recheck | Reuse the guarded launch path for editable fix and verification drafts. Add linked reports, explicit re-targeting, verdict confirmation and Markdown summary. | One finding completes a fix and recheck cycle. A confirmed still-open verdict reopens it. Unselected findings and unsent drafts stay unchanged. |
| 4. Release checks | Extend [review UI tests](../test/office-review-ui.test.mjs), update [README](../README.md), the [guide](office-guide.md) and [review instructions](office-review.md). Document storage and clearing. | Pass the checks below and record any host or provider gaps. |

### Data boundaries and failure handling

- Follow Changes, independent of the Files pin. Scope history by local Space, Git root and branch, using the commit as the detached key. Save the original HEAD on each run. Keep previous commits visible as history. A changed HEAD requires an explicit new run against the current target. For a recheck, link that new run to the original findings and keep the original revision intact. Never silently move a report between branches.
- Reuse the existing root, Space, draft revision, context and branch/HEAD checks immediately before each launch. Recheck identity before saving imports or verdicts. If HEAD moved, allow historical import only with a visible warning and block verification against the new revision. HEAD cannot identify uncommitted edits. Label working changes as live and require confirmation of the current diff before accepting evidence.
- Keep session data in memory by default. Offer **Remember findings locally** with a disclosure that findings may contain sensitive code details. Use versioned mod-local storage, capped at 20 runs and 256 KiB per target. Ask before pruning history. On quota or decode errors, warn and preserve the existing data. Offer **Clear history** for the current target. Never save raw terminal output, full prompts, diffs or credentials as separate history fields.
- No new background polling, network service, installer dependency or automatic agent action. Stay local-only. Keep report text visibly separated from task instructions in fix prompts and require a final user review before Send.

## Release checklist

- [ ] Run `npm test` with Node 22+ and `git diff --check`. Cover double clicks, stale callbacks, corrupt storage, detached HEAD, branch switches, remote Spaces and a pinned Files tree pointing elsewhere.
- [ ] Run `herdr-app check mods/office-files` in an isolated Herdr setup. Exercise keyboard and pointer controls, narrow and wide layouts, Glass, Aurora and Solid.
- [ ] Try one free-form review and one tracked review with two different CLIs. Verify zero agent launches on import, filtering, dismissal and summary copy. Confirm each explicit Send opens exactly one tab.
- [ ] Reproduce the two-reviewer CSV example, then switch worktrees during a recheck. Confirm that the wrong target receives neither a prompt nor a verdict.

**Later work.** Evaluate opt-in automatic collection through a documented result channel, Boss or Swarm assignment and GitHub review threads after the local workflow is reliable. Those integrations need separate delivery, permission and retry rules.
