// Office Review's Files UI and Git-backed controller. The pure report rules
// live in review.js; this file pins one repository/worktree/revisions, reads
// coverage, runs user-triggered checks through Files, and renders the report.
// No background agent starts and nothing is sent to a terminal or service.
import { div, svg } from "gpui-kit";
import { Input, InputState, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { exec, props, settings, spaces, notify, home, knownAgents, writeTextFile } from "herdr";
import * as G from "./git.js";
import * as R from "./review.js";
import * as C from "./review-context.js";
import { icon } from "./menu.js";
import { showInTab } from "./diff.js";
import { palette, alpha, LAMP } from "./office.js";
import { panelGlass } from "../glass.js";
import { ink } from "../card.js";
import { actions, button } from "../detail.js";

const mono = () => settings().font_family ?? "JetBrains Mono";
const firstLine = (s) => String(s ?? "").split("\n").find((l) => l.trim()) ?? "";
const short = (oid) => R.shortOid(oid);
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

export class ReviewView {
  init(cx, { panel = null, cwd = "", on = null } = {}) {
    this.panel = panel;
    this.cwd = cwd;
    this.on = on ?? null;
    this.spaceId = spaces().find((s) => s.active)?.id ?? null;
    this.root = null; this.repoError = null; this.ready = false; this.loadingRepo = false;
    this.branches = []; this.currentBranch = "";
    this.handle = cx.focus_handle();
    this.focusedField = null;
    this.task = R.createTask();
    this.checkParseErrors = [];
    this.editVersion = 0; this.applyingSuggestion = false;
    this.suggesting = false; this.suggestSerial = 0; this.suggestion = null; this.suggestionError = null; this.suggestNote = null; this.suggestedValues = null;
    this.agentProviders = []; this.agentProvider = null; this.agentAgentsLoaded = false; this.agentAgentsLoading = false; this.agentAgentsPromise = null;
    this.agentOpen = false; this.agentPreviewing = false; this.agentPreview = null; this.agentConsent = false; this.agentRunning = false; this.agentError = null; this.agentNote = null; this.agentPromptOpen = false; this.agentSerial = 0;
    this.goalState = this.field(cx, TextareaState, { placeholder: "What did the user ask for?" }, 2, 8);
    this.criteriaState = this.field(cx, TextareaState, { placeholder: "One acceptance criterion per line" }, 2, 8);
    this.checksState = this.field(cx, TextareaState, { placeholder: "One per line: Check name | command\nPrefix optional: for optional checks" }, 2, 8);
    for (const st of [this.goalState, this.criteriaState, this.checksState]) {
      st.on("change", (_e, cx) => {
        if (!this.applyingSuggestion) { this.editVersion++; this.agentConsent = false; }
        this.syncTask(cx); cx.notify();
      });
    }
    this.scopeMode = "branch";
    this.beforeState = this.field(cx, InputState, { placeholder: "Before revision (branch, tag, SHA)" });
    this.afterState = this.field(cx, InputState, { placeholder: "After revision (default HEAD)" });
    this.afterState.set_value("HEAD");
    this.baseState = this.field(cx, InputState, { placeholder: "Target branch (not fetched)" });
    this.tipState = this.field(cx, InputState, { placeholder: "Tip revision" });
    this.tipState.set_value("HEAD");
    this.startState = this.field(cx, InputState, { placeholder: "Recorded start revision" });
    this.finishState = this.field(cx, InputState, { placeholder: "Finished revision" });
    this.finishState.set_value("HEAD");
    for (const st of [this.beforeState, this.afterState, this.baseState, this.tipState, this.startState, this.finishState]) {
      st.on("change", (_e, cx) => {
        if (!this.applyingSuggestion) {
          this.editVersion++; this.agentConsent = false;
          this.resolved = null; this.resolvedKey = null; this.resolveError = null; this.formError = null;
          this.rerunOwnershipScope = null;
          if (this.scopeMode === "task") this.ownershipConfirmed = false;
        }
        cx.notify();
      });
    }
    this.ownershipConfirmed = false;
    this.committedOnly = false;
    this.resolved = null; this.resolvedKey = null;
    this.resolveError = null; this.formError = null;
    this.setupSnapshot = null; this.rerunOwnershipScope = null; this.setupRetry = false;
    this.resolving = false; this.starting = false; this.startAttempt = 0; this.freshnessBusy = false; this.lastFreshCheck = 0;
    this.records = []; // Files execution records, immutable once appended
    this.ledger = []; // open/dismissed findings, survives reruns in this session
    this.current = null; this.previous = null; this.runCounter = 0;
    this.showSetup = true;
    this.section = "overview";
    this.selectedFinding = null; this.selectedCriterion = null; this.selectedCheck = null; this.selectedFile = null;
    this.newFindingOpen = false; this.savingFinding = false; this.findingError = null;
    this.findingDetailStates = new Map();
    this.criterionStates = new Map();
    this.groupBy = "behavior";
    this.impactFilter = "all";
    this.logOpen = null; this.runningCheck = null; this.checkNote = null;
    this.draftSelection = new Set();
    this.recipientState = this.field(cx, InputState, { placeholder: "Recipient (copy only, optional)" });
    this.actionNote = null; this.copiedDraft = null;
    this.nfImpact = "major"; this.nfSide = "new";
    this.nfTriggerState = this.field(cx, InputState, { placeholder: "Trigger: what action or input starts it?" });
    this.nfExpectedState = this.field(cx, InputState, { placeholder: "Expected behavior" });
    this.nfObservedState = this.field(cx, InputState, { placeholder: "Observed behavior" });
    this.nfSuggestedState = this.field(cx, InputState, { placeholder: "Check or test to rerun after a fix" });
    this.nfPathState = this.field(cx, InputState, { placeholder: "Changed path (optional)" });
    this.nfLinesState = this.field(cx, InputState, { placeholder: "Lines, e.g. 12 or 12-18 (optional)" });
    this.nfEvidenceState = this.field(cx, InputState, { placeholder: "Evidence: file:path, check:K1, record:E1" });
    this.decisionReasonState = this.field(cx, InputState, { placeholder: "Optional decision note" });
  }

  field(cx, Ctor, opts, minRows, maxRows) {
    const state = Ctor.new(opts);
    if (minRows && typeof state.set_auto_grow === "function") state.set_auto_grow(minRows, maxRows);
    state.on("focus", (_e, cx) => { this.focusedField = state; cx.notify(); });
    state.on("blur", (_e, cx) => { if (this.focusedField === state) { this.focusedField = null; cx.notify(); } });
    return state;
  }

  // --- opening and pinning ---------------------------------------------------

  open(cx) {
    if (this.root || this.loadingRepo || this.repoError) return;
    if (this.on) {
      this.repoError = `Review works only on this machine; ${this.on} is a remote machine and is not supported.`;
      return;
    }
    this.loadingRepo = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: this.cwd, on: this.on }).catch(() => null);
        if (!r || r.code !== 0 || !r.stdout.trim()) {
          this.repoError = "Not a git repository. Open Review from a repository in Files.";
          return;
        }
        this.root = r.stdout.trim();
        this.spaceId = spaces().find((s) => s.active)?.id ?? this.spaceId;
        const [br, cur] = await Promise.all([
          exec("git", [...R.READ, ...R.branchListArgs()], { cwd: this.root, on: this.on }).catch(() => null),
          exec("git", [...R.READ, ...R.currentBranchArgs()], { cwd: this.root, on: this.on }).catch(() => null),
        ]);
        this.branches = br?.code === 0 ? br.stdout.split("\n").map((s) => s.trim()).filter(Boolean) : [];
        this.currentBranch = cur?.code === 0 ? cur.stdout.trim() : "";
        // Prefill an untouched branch scope from local topology (never fetched,
        // never marked as a suggestion or edit). Custom fields and modes stay.
        if (this.scopeMode === "branch" && !this.baseState.value().trim()) {
          const hint = C.suggestScope({ branches: this.branches, currentBranch: this.currentBranch });
          if (hint.scope && hint.scope.mode === "branch") {
            this.applyingSuggestion = true;
            try {
              this.baseState.set_value(hint.scope.base);
              const tip = this.tipState.value().trim();
              if (!tip || tip === "HEAD") this.tipState.set_value(hint.scope.tip || this.currentBranch);
            } finally { this.applyingSuggestion = false; }
          }
        }
        this.ready = true;
        cx.spawn(async (cx) => {
          try { await this.ensureRestrictedAgents(); }
          finally { cx.notify(); }
        });
      } finally {
        this.loadingRepo = false;
        cx.notify();
      }
    });
  }

  taskFromInputs() {
    const goal = this.goalState.value();
    const criteria = R.parseCriteriaLines(this.criteriaState.value());
    const parsed = R.parseCheckLines(this.checksState.value());
    return { task: { ...this.task, goal, criteria, checks: parsed.checks }, errors: parsed.errors };
  }

  syncTask(cx, notifyChange = true) {
    const { task, errors } = this.taskFromInputs();
    this.task = task;
    this.checkParseErrors = errors;
    // Defer invalidation until the report view is active (submit/cancel): edits
    // in the setup are restored on Cancel and never silently outdated a report.
    if (!this.showSetup && this.current && !this.current.outdated && R.taskFingerprint(this.task) !== this.current.taskFingerprint) {
      this.markOutdated(["Task goal, criteria or required checks changed."], cx);
      if (notifyChange) cx.notify();
    }
  }

  // --- one-click suggestions and optional restricted agent analysis ---------

  homeDir() {
    try { const h = home(); return h ? String(h).replace(/\/+$/, "") : ""; }
    catch { return ""; }
  }

  contextFormKey() {
    return JSON.stringify({
      root: this.root, on: this.on ?? null, scopeMode: this.scopeMode, scope: this.scopeValues(),
      goal: this.goalState.value(), criteria: this.criteriaState.value(), checks: this.checksState.value(),
      ownership: this.ownershipConfirmed, current: this.current?.id ?? null, runCounter: this.runCounter,
      edit: this.editVersion,
    });
  }

  async worktreeFingerprint() {
    if (!this.root || this.on) return null;
    const r = await exec("git", [...R.READ, ...R.STATUS], { cwd: this.root, on: null }).catch(() => null);
    if (!r || r.code !== 0) return null;
    const override = this.contextScopeOverride();
    const names = override.mode === "range" ? ["before", "after"] : override.mode === "task" ? ["start", "finish"] : ["base", "tip"];
    const refs = [];
    for (const name of names) {
      const ref = String(override[name] ?? "").trim();
      if (!ref) { refs.push(""); continue; }
      const rr = await exec("git", [...R.READ, ...R.resolveRefArgs(ref)], { cwd: this.root, on: null }).catch(() => null);
      refs.push(rr && rr.code === 0 ? String(rr.stdout).trim() : "");
    }
    return R.fingerprint(`${R.statusFingerprint(r.stdout)}|${refs.join("|")}`);
  }

  contextScopeOverride() {
    if (this.scopeMode === "branch") {
      const base = this.baseState.value().trim();
      const tip = this.tipState.value().trim() || "HEAD";
      if (!base) {
        const hint = C.suggestScope({ branches: this.branches, currentBranch: this.currentBranch });
        if (hint.scope && hint.scope.mode === "branch") return { mode: "branch", base: hint.scope.base, tip: hint.scope.tip || tip };
      }
      return { mode: "branch", base, tip };
    }
    if (this.scopeMode === "range")
      return { mode: "range", before: this.beforeState.value().trim(), after: this.afterState.value().trim() || "HEAD" };
    return {
      mode: "task", start: this.startState.value().trim(), finish: this.finishState.value().trim() || "HEAD",
      confirmed: this.ownershipConfirmed,
    };
  }

  docPathsForContext(treePaths, files) {
    const changed = new Set();
    const sensitivePaths = C.sensitiveEntryPaths(files);
    for (const f of files ?? []) { if (f.path) changed.add(f.path); if (f.oldPath) changed.add(f.oldPath); }
    const preferred = ["README.md", "AGENTS.md", "CLAUDE.md", "LESSONS.md"];
    const scored = [];
    for (const p of treePaths ?? []) {
      if (!/\.(md|mdx)$/i.test(p) || C.isSensitivePath(p) || sensitivePaths.has(p)) continue;
      let priority = 9;
      if (preferred.includes(p)) priority = 0;
      else if (changed.has(p)) priority = 1;
      else if (/^docs?\//i.test(p)) priority = 2;
      else continue;
      scored.push({ p, priority });
    }
    scored.sort((a, b) => a.priority - b.priority || a.p.localeCompare(b.p));
    return scored.slice(0, C.LIMITS.maxDocs).map((x) => x.p);
  }

  async gatherSessionsAndMemory(context, clues) {
    const homeDir = this.homeDir();
    if (!homeDir) {
      context.omitted.push({ kind: "session", label: "project session/memory", reason: "Home folder is not available." });
      return;
    }
    const projectDir = C.claudeProjectDir(homeDir, this.root);
    const listed = await exec("sh", ["-c", C.LIST_CLAUDE_SESSIONS, "office-files", projectDir, String(C.LIMITS.maxSessionMetaFiles)], { cwd: this.root, on: null }).catch(() => null);
    const sessionFiles = [];
    if (listed && listed.code === 0 && typeof listed.stdout === "string") {
      const parts = listed.stdout.split("\0");
      for (let i = 0; i + 1 < parts.length; i += 2) {
        const mtime = Number(parts[i]) * 1000;
        const path = parts[i + 1];
        if (path) sessionFiles.push({ path, mtime: Number.isFinite(mtime) ? mtime : 0 });
      }
    }
    sessionFiles.sort((a, b) => b.mtime - a.mtime);
    const evidence = [];
    const exactMetaFiles = [];
    const seenPaths = new Set();
    for (const file of sessionFiles) {
      if (seenPaths.has(file.path)) continue;
      seenPaths.add(file.path);
      const metaRes = await exec("sh", ["-c", C.READ_HEAD, "office-files", file.path, String(C.LIMITS.maxSessionMetaChars)], { cwd: this.root, on: null }).catch(() => null);
      if (!metaRes || metaRes.code !== 0 || typeof metaRes.stdout !== "string") {
        evidence.push({ cwd: null, ambiguous: true });
        context.skippedSessions.push({ provider: "claude", reason: "session metadata could not be read" });
        continue;
      }
      const meta = C.sessionCwdFromMeta(metaRes.stdout);
      evidence.push({ cwd: meta.cwd, ambiguous: meta.ambiguous });
      if (!C.sameRepo(meta.cwd, this.root) || meta.ambiguous) {
        context.skippedSessions.push({ provider: "claude", reason: meta.cwd && !meta.ambiguous ? "different repository" : "repository metadata is missing or ambiguous" });
        continue;
      }
      exactMetaFiles.push(file);
    }
    const candidates = [];
    for (const file of exactMetaFiles.slice(0, C.LIMITS.maxSessionCandidates)) {
      const fullRes = await exec("sh", ["-c", C.READ_SESSION, "office-files", file.path, String(C.LIMITS.maxSessionHeadChars), String(C.LIMITS.maxSessionTailChars)], { cwd: this.root, on: null }).catch(() => null);
      if (!fullRes || fullRes.code !== 0 || typeof fullRes.stdout !== "string") {
        evidence.push({ cwd: null, ambiguous: true });
        context.skippedSessions.push({ provider: "claude", reason: "session excerpt could not be read" });
        continue;
      }
      const parsed = C.parseClaudeSession(fullRes.stdout);
      if (!C.sameRepo(parsed.cwd, this.root) || parsed.ambiguous) {
        evidence.push({ cwd: parsed.cwd, ambiguous: true });
        context.skippedSessions.push({ provider: "claude", reason: "conflicting repository metadata" });
        continue;
      }
      parsed.mtime = file.mtime;
      parsed.id = parsed.sessionId || file.path.split("/").pop()?.replace(/\.jsonl$/, "") || null;
      parsed.path = file.path;
      candidates.push(parsed);
    }
    if (exactMetaFiles.length > C.LIMITS.maxSessionCandidates)
      context.skippedSessions.push({ provider: "claude", reason: "session excerpt limit reached; older matching sessions were not read" });
    const selected = C.selectRelevantSession(candidates, { repoRoot: this.root, ...clues });
    for (const s of selected.skipped ?? [])
      if (!context.skippedSessions.some((x) => x.reason === s.reason && x.provider === s.provider)) context.skippedSessions.push(s);
    if (selected.session) {
      context.session = {
        provider: "claude", sessionId: selected.session.sessionId ?? selected.session.id ?? null,
        mtime: selected.session.mtime, relevance: selected.session.relevance,
        messages: selected.session.messages ?? [],
      };
    }
    const ownership = C.projectMemoryAllowed(evidence, this.root);
    if (ownership.allowed) {
      const memDir = C.claudeMemoryDir(homeDir, this.root);
      const memList = await exec("sh", ["-c", C.LIST_MEMORY_FILES, "office-files", memDir, String(C.LIMITS.maxMemoryFiles)], { cwd: this.root, on: null }).catch(() => null);
      let files = memList && memList.code === 0 && typeof memList.stdout === "string" ? memList.stdout.split("\0").filter(Boolean) : [];
      files = files.filter((p) => !C.isSensitivePath(p));
      files.sort((a, b) => (/^MEMORY\.md$/i.test(a.split("/").pop()) ? 0 : 1) - (/^MEMORY\.md$/i.test(b.split("/").pop()) ? 0 : 1) || a.localeCompare(b));
      let used = 0;
      for (const p of files.slice(0, C.LIMITS.maxMemoryFiles)) {
        if (used >= C.LIMITS.maxTotalMemoryChars) {
          context.omitted.push({ kind: "memory", label: "project memory", reason: `project memory bounded to ${C.LIMITS.maxTotalMemoryChars} characters` });
          break;
        }
        const room = Math.min(C.LIMITS.maxMemoryChars, C.LIMITS.maxTotalMemoryChars - used);
        const r = await exec("sh", ["-c", C.READ_HEAD, "office-files", p, String(room)], { cwd: this.root, on: null }).catch(() => null);
        if (!r || r.code !== 0 || typeof r.stdout !== "string") continue;
        const safe = C.safeExcerpt(r.stdout, room);
        if (!safe.text.trim()) continue;
        const label = p.startsWith(memDir) ? p.slice(memDir.length + 1) : p.split("/").pop();
        context.memory.push({ path: p, label: `memory/${label}`, text: safe.text, truncated: safe.truncated, redactions: safe.redactions });
        used += safe.text.length;
        if (safe.truncated) context.omitted.push({ kind: "memory", label: `memory/${label}`, reason: `project memory excerpt bounded to ${C.LIMITS.maxMemoryChars} characters` });
      }
    } else if (sessionFiles.length) {
      context.omitted.push({ kind: "memory", label: "project memory", reason: ownership.reason || "project memory ownership could not be verified" });
    }
  }

  // Collect only bounded, redacted excerpts from the reviewed revisions, root
  // docs, manifests, exact-repository project memory and a relevant visible
  // session summary. Never writes, stages, or spends provider quota.
  async gatherContext() {
    const root = this.root;
    const git = (args, opts = {}) => exec("git", [...R.READ, ...args], { cwd: root, on: null, ...opts }).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    const context = {
      repoRoot: root,
      scope: { mode: this.scopeMode, branch: this.currentBranch, files: [], commits: null },
      patches: [], docs: [], memory: [], session: null, skippedSessions: [], log: { subjects: [] },
      manifests: {}, manifestTruncated: {}, omitted: [],
      branchInfo: { branches: this.branches.slice(), currentBranch: this.currentBranch },
    };
    const override = this.contextScopeOverride();
    let res = null, scopeError = null;
    try { res = await this.resolveNow(override); }
    catch (e) { scopeError = String(e?.message ?? e); }
    let baseOid = null, tipOid = null, files = [];
    if (res) {
      baseOid = res.compareBaseOid; tipOid = res.tipOid; files = res.files;
      context.scope = {
        mode: res.mode, branch: res.branchName || this.currentBranch, baseRef: res.baseRef, tipRef: res.tipRef,
        compareBaseOid: baseOid, tipOid, commits: res.commits, files: files.map((f) => ({ ...f })),
      };
    } else {
      context.omitted.push({ kind: "scope", label: "diff context", reason: scopeError || "Scope revisions are not set." });
      const head = await git(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
      if (head.code === 0 && /^[0-9a-f]{7,64}$/.test(String(head.stdout).trim())) tipOid = String(head.stdout).trim();
    }
    if (res) {
      const logRes = await git(["log", "--format=%s", "-n", "20", `${baseOid}..${tipOid}`]);
      if (logRes.code === 0) {
        const raw = C.bounded(logRes.stdout, C.LIMITS.maxLogChars);
        context.log.subjects = raw.text.split("\n").map((s) => C.redactSecrets(s).text.trim()).filter(Boolean);
        context.log.truncated = raw.truncated;
        if (raw.truncated) context.omitted.push({ kind: "log", label: "commit log", reason: "commit subjects bounded to the most recent 20 commits" });
      }
    }
    let treePaths = [];
    if (tipOid) {
      const tree = await git(["ls-tree", "-r", "--name-only", "-z", tipOid]);
      if (tree.code === 0 && typeof tree.stdout === "string") treePaths = tree.stdout.split("\0").filter(Boolean);
    }
    if (res) {
      const sensitive = files.filter((f) => C.isSensitiveEntry(f)).length;
      if (sensitive) context.omitted.push({ kind: "sensitive", label: "sensitive paths", reason: `${sensitive} changed path${sensitive === 1 ? "" : "s"} omitted as secret-like or private (including rename source paths)` });
      const uninspectable = files.filter((f) => !C.isSensitiveEntry(f) && (f.binary || f.submodule || f.unreadable || (f.add || 0) + (f.del || 0) > R.MAX_PATCH_LINES)).length;
      if (uninspectable) context.omitted.push({ kind: "diff", label: "uninspectable paths", reason: `${uninspectable} changed path${uninspectable === 1 ? "" : "s"} not included (binary, submodule, unreadable or too large)` });
      const candidates = files.filter((f) => !C.isSensitiveEntry(f) && !f.binary && !f.submodule && !f.unreadable && (f.add || 0) + (f.del || 0) <= R.MAX_PATCH_LINES);
      let used = 0, included = 0, boundedOut = false;
      for (const f of candidates) {
        if (included >= C.LIMITS.maxDiffFiles || used >= C.LIMITS.maxTotalDiffChars) { boundedOut = true; break; }
        const p = await git(R.patchArgs(baseOid, tipOid, f.path, f.oldPath), { timeout: 30000 });
        if (p.code !== 0) {
          context.omitted.push({ kind: "diff", label: f.path, reason: "patch could not be read from the reviewed revisions" });
          continue;
        }
        const room = Math.min(C.LIMITS.maxPatchChars, C.LIMITS.maxTotalDiffChars - used);
        const safe = C.safeExcerpt(p.stdout ?? "", room);
        if (!safe.text.trim()) continue;
        context.patches.push({ path: f.path, oldPath: f.oldPath ?? null, text: safe.text, truncated: safe.truncated, redactions: safe.redactions });
        used += safe.text.length;
        included++;
      }
      if (boundedOut) context.omitted.push({ kind: "diff", label: "remaining diff", reason: `diff context bounded to ${C.LIMITS.maxDiffFiles} files and ${C.LIMITS.maxTotalDiffChars} characters` });
    }
    const sensitivePaths = C.sensitiveEntryPaths(files);
    for (const p of this.docPathsForContext(treePaths, files)) {
      if (!tipOid) break;
      if (C.isSensitivePath(p) || sensitivePaths.has(p)) continue;
      const r = await git(["show", `${tipOid}:${p}`], { timeout: 15000 });
      if (r.code !== 0 || typeof r.stdout !== "string") {
        context.omitted.push({ kind: "doc", label: p, reason: "document could not be read at the reviewed revision" });
        continue;
      }
      const safe = C.safeExcerpt(r.stdout, C.LIMITS.maxDocChars);
      context.docs.push({ path: p, text: safe.text, truncated: safe.truncated, redactions: safe.redactions });
      if (safe.truncated) context.omitted.push({ kind: "doc", label: p, reason: `document excerpt bounded to ${C.LIMITS.maxDocChars} characters` });
    }
    const manifestNames = [["packageJson", "package.json"], ["makefile", "Makefile"], ["cargoToml", "Cargo.toml"], ["goMod", "go.mod"], ["pyproject", "pyproject.toml"], ["pytestIni", "pytest.ini"]];
    if (tipOid) for (const [key, name] of manifestNames) {
      if (!treePaths.includes(name) || C.isSensitivePath(name) || sensitivePaths.has(name)) continue;
      const r = await git(["show", `${tipOid}:${name}`], { timeout: 15000 });
      if (r.code !== 0 || typeof r.stdout !== "string") continue;
      const safe = C.safeExcerpt(r.stdout, C.LIMITS.maxManifestChars);
      context.manifests[key] = safe.text;
      if (safe.truncated) {
        context.manifestTruncated[key] = true;
        context.omitted.push({ kind: "manifest", label: name, reason: `manifest excerpt bounded to ${C.LIMITS.maxManifestChars} characters` });
      }
    }
    await this.gatherSessionsAndMemory(context, {
      changedPaths: files.filter((f) => !C.isSensitiveEntry(f)).map((f) => f.path),
      commitSubjects: context.log.subjects,
      branch: context.scope.branch || this.currentBranch,
    });
    if (!context.session) {
      const reasons = context.skippedSessions.map((s) => s.reason);
      const reason = reasons.includes("not relevant to this task's changed paths, commits or branch")
        ? "No session was relevant to this task's changed paths, commits or branch; unrelated sessions were not used."
        : "No recent relevant visible session for this exact repository was found.";
      context.omitted.push({ kind: "session", label: "analysis session", reason });
    }
    return context;
  }

  suggestionCurrent() {
    return {
      goal: this.goalState.value(), criteria: this.criteriaState.value(), checks: this.checksState.value(),
      scopeMode: this.scopeMode,
      scopeBase: this.scopeMode === "branch" ? this.baseState.value() : this.scopeMode === "range" ? this.beforeState.value() : this.startState.value(),
      scopeTip: this.scopeMode === "branch" ? this.tipState.value() : this.scopeMode === "range" ? this.afterState.value() : this.finishState.value(),
    };
  }

  applyMergedSuggestionValues(merged, cx) {
    this.applyingSuggestion = true;
    try {
      if (merged.applied.scope) {
        this.scopeMode = merged.values.scopeMode;
        if (this.scopeMode === "branch") { this.baseState.set_value(merged.values.scopeBase); this.tipState.set_value(merged.values.scopeTip); }
        else if (this.scopeMode === "range") { this.beforeState.set_value(merged.values.scopeBase); this.afterState.set_value(merged.values.scopeTip); }
        else { this.startState.set_value(merged.values.scopeBase); this.finishState.set_value(merged.values.scopeTip); }
        this.resolved = null; this.resolvedKey = null; this.resolveError = null;
      }
      if (merged.applied.goal) this.goalState.set_value(merged.values.goal);
      if (merged.applied.criteria) this.criteriaState.set_value(merged.values.criteria);
      if (merged.applied.checks) this.checksState.set_value(merged.values.checks);
    } finally { this.applyingSuggestion = false; }
    this.syncTask(cx, false);
    this.suggestedValues = this.suggestionCurrent();
    this.agentConsent = false;
  }

  suggestNow(cx) {
    if (this.on) { this.suggestionError = "Suggestions work only on this machine; remote repositories are not supported."; cx.notify(); return; }
    if (!this.root) { this.suggestionError = "Open a local repository first."; cx.notify(); return; }
    if (this.suggesting) return;
    this.suggesting = true; this.suggestionError = null; this.suggestion = null;
    this.suggestNote = "Reading local Git, docs, project memory and a recent relevant visible session…";
    const serial = ++this.suggestSerial;
    const formBefore = this.contextFormKey();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const wtBefore = await this.worktreeFingerprint();
        if (!wtBefore) {
          this.suggestNote = "Could not verify the worktree state, so nothing was applied. Check Git status and click Suggest review again.";
          return;
        }
        const context = await this.gatherContext();
        const wtAfter = await this.worktreeFingerprint();
        if (serial !== this.suggestSerial || this.contextFormKey() !== formBefore || !wtAfter || wtAfter !== wtBefore) {
          this.suggestNote = "Inputs, scope, edits or worktree changed while suggestions were gathered; nothing was applied. Click Suggest review again.";
          return;
        }
        const result = C.buildLocalSuggestions(context);
        const criteriaText = result.criteria.map((c) => c.text).join("\n");
        const checksText = result.checks.map((k) => `${k.required ? "" : "optional: "}${k.name} | ${k.command}`).join("\n");
        const scopeIn = result.scope ? { mode: result.scope.mode, base: result.scope.base, tip: result.scope.tip ?? "HEAD" } : null;
        const merged = C.mergeSuggestionValues(this.suggestionCurrent(), this.suggestedValues, {
          goal: result.goal, criteria: criteriaText, checks: checksText, scope: scopeIn,
        });
        this.applyMergedSuggestionValues(merged, cx);
        const scopeApplied = Boolean(merged.applied.scope);
        const curScope = this.suggestionCurrent();
        const sameScope = Boolean(result.scope) && curScope.scopeMode === result.scope.mode &&
          curScope.scopeBase === (result.scope.base ?? "") && curScope.scopeTip === (result.scope.tip ?? "HEAD");
        const scopeProvenance = scopeApplied ? (result.scopeProvenance ?? [])
          : merged.kept.includes("scope") && sameScope
            ? [{ kind: "kept", label: "Scope matches", detail: "the current scope already matches the suggested target and tip" }]
            : merged.kept.includes("scope") ? [{ kind: "kept", label: "Scope kept", detail: "your existing scope fields were already set; suggestion not applied" }]
              : (result.scopeProvenance ?? []);
        this.suggestion = {
          kind: "local", ...result, scope: scopeApplied ? result.scope : null, scopeProvenance,
          applied: merged.applied, kept: merged.kept,
          sources: result.sources ?? C.summarizeSources(context),
          omissions: result.omissions ?? context.omitted ?? [],
          generatedAt: Date.now(),
        };
        this.suggestNote = null;
      } catch (e) {
        this.suggestionError = String(e?.message ?? e);
        this.suggestNote = null;
      } finally {
        if (serial === this.suggestSerial) this.suggesting = false;
        cx.notify();
      }
    });
  }

  async ensureRestrictedAgents() {
    if (this.agentAgentsLoaded) return this.agentProviders;
    if (this.agentAgentsPromise) return this.agentAgentsPromise;
    this.agentAgentsLoading = true;
    this.agentAgentsPromise = (async () => {
      try {
        const known = await knownAgents().catch(() => []);
        this.agentProviders = C.restrictedAgentsOf(known);
        this.agentAgentsLoaded = true;
        if (!this.agentProvider || !this.agentProviders.some((p) => p.key === this.agentProvider))
          this.agentProvider = this.agentProviders[0]?.key ?? null;
        return this.agentProviders;
      } finally {
        this.agentAgentsLoading = false;
        this.agentAgentsPromise = null;
      }
    })();
    return this.agentAgentsPromise;
  }

  selectAgentProvider(key, cx) {
    if (this.agentPreviewing || this.agentRunning) return;
    if (!this.agentProviders.some((p) => p.key === key)) return;
    this.agentProvider = key;
    this.agentPreview = null; this.agentConsent = false; this.agentError = null; this.agentNote = null;
    cx.notify();
  }

  toggleAgentConsent(cx) {
    const preview = this.agentPreview;
    if (!preview || this.agentRunning || this.contextFormKey() !== preview.formKey) { cx.notify(); return; }
    this.agentConsent = !this.agentConsent;
    this.agentError = null;
    cx.notify();
  }

  prepareAgentPreview(cx) {
    if (this.on) { this.agentError = "Agent analysis works only on this machine; remote repositories are not supported."; cx.notify(); return; }
    if (!this.root) { this.agentError = "Open a local repository first."; cx.notify(); return; }
    if (this.agentPreviewing || this.agentRunning) return;
    const serial = ++this.agentSerial;
    this.agentPreviewing = true; this.agentError = null; this.agentNote = null; this.agentConsent = false; this.agentPreview = null;
    const formBefore = this.contextFormKey();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const providers = await this.ensureRestrictedAgents();
        const provider = providers.find((p) => p.key === this.agentProvider) ?? providers[0] ?? null;
        if (!provider) {
          this.agentError = "No restricted tool-free CLI found. Install Claude Code or Pi, or use Suggest review locally. Codex read-only mode is not offered because it keeps tools.";
          return;
        }
        this.agentProvider = provider.key;
        const wtBefore = await this.worktreeFingerprint();
        if (!wtBefore) {
          this.agentNote = "Could not verify the worktree state; preview was not prepared and nothing was sent.";
          return;
        }
        const context = await this.gatherContext();
        const bundle = C.buildAgentBundle(context, { provider: provider.key });
        const wtAfter = await this.worktreeFingerprint();
        if (serial !== this.agentSerial || this.contextFormKey() !== formBefore || !wtAfter || wtAfter !== wtBefore) {
          this.agentNote = "Inputs, scope, edits or worktree changed while preparing the preview; preview discarded. Prepare it again.";
          return;
        }
        this.agentPreview = {
          provider: { key: provider.key, name: provider.name }, bundle,
          formKey: formBefore, worktree: wtBefore, preparedAt: Date.now(),
        };
        this.agentConsent = false; this.agentPromptOpen = false;
      } catch (e) {
        this.agentError = String(e?.message ?? e);
      } finally {
        if (serial === this.agentSerial) this.agentPreviewing = false;
        cx.notify();
      }
    });
  }

  applyAgentSuggestions(parsed, provider, bundle, cx) {
    const criteriaText = parsed.criteria.join("\n");
    const checksText = parsed.checks.map((k) => `${k.required ? "" : "optional: "}${k.name} | ${k.command}`).join("\n");
    let scopeIn = null;
    if (parsed.scope) {
      if (parsed.scope.mode === "branch") scopeIn = { mode: "branch", base: parsed.scope.base, tip: parsed.scope.tip };
      else if (parsed.scope.mode === "range") scopeIn = { mode: "range", base: parsed.scope.before, tip: parsed.scope.after };
      else if (parsed.scope.mode === "task") scopeIn = { mode: "task", base: parsed.scope.start, tip: parsed.scope.finish };
    }
    const merged = C.mergeSuggestionValues(this.suggestionCurrent(), this.suggestedValues, {
      goal: parsed.goal, criteria: criteriaText, checks: checksText, scope: scopeIn,
    });
    this.applyMergedSuggestionValues(merged, cx);
    const prov = (detail) => ({ kind: "agent", label: `${provider.name} suggestion (unverified)`, detail });
    const criteria = parsed.criteria.map((text) => ({ text, provenance: [prov("editable agent suggestion; not evidence and not tested")] }));
    const checks = parsed.checks.map((k) => ({ ...k, provenance: [prov("suggested command; not run and not auto-executed")] }));
    const scopeApplied = Boolean(merged.applied.scope);
    const scopeProvenance = scopeApplied ? [prov("editable scope suggestion; resolved automatically when you press Start review")]
      : merged.kept.includes("scope") ? [prov("editable scope suggestion not applied; your existing scope was kept")] : [];
    this.suggestion = {
      kind: "agent",
      provider: { key: provider.key, name: provider.name },
      goal: parsed.goal,
      goalProvenance: parsed.goal ? [prov("editable agent suggestion; not evidence")] : [],
      criteria, checks,
      scope: scopeApplied ? parsed.scope : null,
      scopeProvenance,
      warnings: parsed.ignored?.length ? [`Ignored non-suggestion fields from the agent: ${parsed.ignored.join(", ")}.`] : [],
      applied: merged.applied, kept: merged.kept,
      sources: bundle.sources, omissions: bundle.omissions,
      skippedSessions: [], generatedAt: Date.now(),
    };
    this.agentPreview = null; this.agentConsent = false;
  }

  runAgentAnalysis(cx) {
    if (this.agentRunning) return;
    if (this.on) { this.agentError = "Agent analysis works only on this machine; remote repositories are not supported."; cx.notify(); return; }
    const preview = this.agentPreview;
    if (!preview) { this.agentError = "Prepare and review the agent preview before sending anything."; cx.notify(); return; }
    if (this.contextFormKey() !== preview.formKey) {
      this.agentError = "Inputs, scope or edits changed since the preview. Prepare a new preview and consent before sending anything.";
      cx.notify(); return;
    }
    const provider = this.agentProviders.find((p) => p.key === preview.provider.key);
    if (!provider) { this.agentError = "The chosen restricted CLI is no longer available."; cx.notify(); return; }
    if (!this.agentConsent) {
      this.agentError = `Review the preview and confirm consent before sending anything to ${provider.name}. Nothing was sent.`;
      cx.notify(); return;
    }
    const serial = ++this.agentSerial;
    this.agentRunning = true; this.agentError = null; this.agentNote = `Analyzing with ${provider.name} through a restricted tool-free CLI…`;
    cx.notify();
    cx.spawn(async (cx) => {
      let isoDir = null;
      try {
        const wtNow = await this.worktreeFingerprint();
        if (serial !== this.agentSerial || this.contextFormKey() !== preview.formKey || !wtNow || wtNow !== preview.worktree) {
          this.agentNote = "Inputs, scope, edits or worktree changed after preview; analysis was not sent.";
          return;
        }
        const mk = await exec("sh", ["-c", C.MAKE_ISOLATED_DIR, "office-files"], { cwd: this.root, on: null })
          .catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
        if (!mk || mk.code !== 0 || !String(mk.stdout ?? "").trim()) throw new Error("Could not create an isolated working folder; nothing was sent.");
        isoDir = String(mk.stdout).trim();
        const promptFile = `${isoDir}/${C.AGENT_PROMPT_FILE}`;
        try { await writeTextFile(promptFile, preview.bundle.prompt); }
        catch { throw new Error("Could not write the prompt into the isolated folder; nothing was sent."); }
        const r = await exec("sh", ["-c", C.AGENT_EXEC, "office-files-review", promptFile, ...provider.argv], { cwd: isoDir, on: null, timeout: 120000 });
        const wtAfter = await this.worktreeFingerprint();
        if (serial !== this.agentSerial || this.contextFormKey() !== preview.formKey || !wtAfter || wtAfter !== preview.worktree) {
          this.agentNote = "Inputs, scope, edits or worktree changed while analysis ran; the late result was discarded and fields were not changed.";
          return;
        }
        if (!r || r.code !== 0) throw new Error(firstLine(r?.stderr) || firstLine(r?.stdout) || `${provider.name} exited ${r?.code ?? "without a status"}`);
        const parsed = C.parseAgentSuggestions(r.stdout ?? "", { provider: provider.key });
        if (!parsed.ok) { this.agentError = parsed.error; this.agentNote = null; return; }
        this.applyAgentSuggestions(parsed, provider, preview.bundle, cx);
        this.agentNote = `Applied ${provider.name} suggestions to editable fields. They are unverified suggestions only: no tools or commands ran, no evidence was created and no tests were executed.`;
      } catch (e) {
        this.agentError = String(e?.message ?? e);
        this.agentNote = null;
      } finally {
        if (isoDir) {
          try { await exec("sh", ["-c", C.REMOVE_ISOLATED_DIR, "office-files", isoDir], { cwd: this.root, on: null }); } catch { /* ignore cleanup failure */ }
        }
        if (serial === this.agentSerial) this.agentRunning = false;
        cx.notify();
      }
    });
  }

  scopeValues() {
    if (this.scopeMode === "range") return { before: this.beforeState.value().trim(), after: this.afterState.value().trim() };
    if (this.scopeMode === "task") return { start: this.startState.value().trim(), finish: this.finishState.value().trim(), confirmed: this.ownershipConfirmed };
    return { base: this.baseState.value().trim(), tip: this.tipState.value().trim() };
  }

  scopeKey() { return JSON.stringify([this.scopeMode, this.scopeValues()]); }

  // Resolve refs once to full commit IDs and read the immutable endpoints.
  async resolveNow(override = null) {
    if (this.on) throw new Error("Review works only on this machine; remote repositories are not supported.");
    if (!this.root) throw new Error("No repository is pinned.");
    const git = (args, opts = {}) => exec("git", [...R.READ, ...args], { cwd: this.root, on: this.on, ...opts })
      .catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    const field = (name, state) => override
      ? String(override[name] ?? "").trim()
      : String(state?.value?.() ?? "").trim();
    const resolve = async (value, label) => {
      const ref = String(value ?? "").trim();
      if (!ref) throw new Error(`${label} revision is not set.`);
      const r = await git(R.resolveRefArgs(ref));
      const oid = r.code === 0 ? r.stdout.trim() : "";
      if (!/^[0-9a-f]{7,64}$/.test(oid)) {
        const hint = mode === "task" ? " Choose Branch or Selected range, or enter a recorded start commit." : "";
        throw new Error(`Cannot resolve ${label.toLowerCase()} revision “${ref}”. ${firstLine(r.stderr)}`.trim() + hint);
      }
      return oid;
    };
    let mode = override?.mode ?? this.scopeMode, baseRef, tipRef, baseRefOid, tipRefOid, compareBaseOid, tipOid, targetRef = null, targetTipOid = null;
    if (mode === "range") {
      baseRef = field("before", this.beforeState); tipRef = field("after", this.afterState) || "HEAD";
      baseRefOid = await resolve(baseRef, "Before"); tipRefOid = await resolve(tipRef, "After");
      compareBaseOid = baseRefOid; tipOid = tipRefOid;
    } else if (mode === "task") {
      baseRef = field("start", this.startState); tipRef = field("finish", this.finishState) || "HEAD";
      baseRefOid = await resolve(baseRef, "Start"); tipRefOid = await resolve(tipRef, "Finish");
      const anc = await git(R.isAncestorArgs(baseRefOid, tipRefOid));
      if (anc.code !== 0) throw new Error("Start revision is not an ancestor of the finish revision. Use Branch or Selected range instead.");
      compareBaseOid = baseRefOid; tipOid = tipRefOid;
    } else {
      mode = "branch";
      baseRef = field("base", this.baseState); tipRef = field("tip", this.tipState) || "HEAD";
      baseRefOid = await resolve(baseRef, "Target branch"); tipRefOid = await resolve(tipRef, "Tip");
      const mb = await git(R.mergeBaseArgs(baseRefOid, tipRefOid));
      const mergeBase = mb.code === 0 ? mb.stdout.trim() : "";
      if (!/^[0-9a-f]{7,64}$/.test(mergeBase)) throw new Error(`No common ancestor between ${baseRef} and ${tipRef}. Choose Selected range instead.`);
      compareBaseOid = mergeBase; tipOid = tipRefOid; targetRef = baseRef; targetTipOid = baseRefOid;
    }
    const statusRes = await git(R.STATUS);
    if (statusRes.code !== 0) throw new Error(`Cannot read git status: ${firstLine(statusRes.stderr) || "git failed"}`);
    const parsedStatus = R.parseStatusZ(statusRes.stdout);
    const exclusions = R.exclusionList(parsedStatus.entries);
    const [ns, num, raw] = await Promise.all([
      git(R.nameStatusArgs(compareBaseOid, tipOid)),
      git(R.numstatArgs(compareBaseOid, tipOid)),
      git(R.rawArgs(compareBaseOid, tipOid)),
    ]);
    if (ns.code !== 0 || num.code !== 0 || raw.code !== 0)
      throw new Error(`Cannot read the changed paths: ${firstLine(ns.stderr || num.stderr || raw.stderr) || "git failed"}`);
    const files = R.buildChangedFiles({ nameStatus: ns.stdout, numstat: num.stdout, raw: raw.stdout });
    for (const f of files) f.rev = short(tipOid);
    // Read each inspectable patch once from the immutable endpoints, bounded.
    const patchChecks = Math.min(files.length, R.MAX_REVIEW_FILES);
    for (let i = 0; i < patchChecks; i++) {
      const f = files[i];
      if (C.isSensitiveEntry(f) || f.binary || f.submodule || (f.add || 0) + (f.del || 0) > R.MAX_PATCH_LINES) continue;
      const p = await git(R.patchArgs(compareBaseOid, tipOid, f.path, f.oldPath), { timeout: 30000 });
      if (p.code !== 0) f.unreadable = firstLine(p.stderr) || `git exited ${p.code}`;
      else if ((p.stdout ?? "").length > 2_500_000) f.unreadable = "Patch exceeded the 2.5 MB read limit";
    }
    const gaps = R.coverageGaps(files, { maxLines: R.MAX_PATCH_LINES, maxFiles: R.MAX_REVIEW_FILES });
    if (!files.length) gaps.push({ kind: "empty", id: "empty", message: `Empty comparison: ${short(compareBaseOid)} → ${short(tipOid)} changes no paths.`, followUp: "Check the chosen revisions or select a different scope." });
    const integrationUntested = mode === "branch" && targetTipOid !== compareBaseOid;
    let commits = null;
    const cnt = await git(R.commitCountArgs(compareBaseOid, tipOid));
    if (cnt.code === 0) commits = Number(cnt.stdout.trim()) || 0;
    const branchName = parsedStatus.branch?.head ?? (this.currentBranch && this.currentBranch !== "HEAD" ? this.currentBranch : (this.currentBranch || "detached"));
    const res = {
      mode, root: this.root, machine: this.on,
      baseRef, tipRef, baseRefOid, tipRefOid, compareBaseOid, tipOid, targetRef, targetTipOid,
      branchName, commits, files, gaps,
      dirtyEntries: parsedStatus.entries, exclusions,
      clean: parsedStatus.entries.length === 0,
      worktreeState: { headOid: parsedStatus.branch?.oid ?? null, statusFingerprint: R.statusFingerprint(statusRes.stdout) },
      integrationUntested,
      ownershipConfirmed: mode === "task" ? Boolean(override ? override.confirmed : this.ownershipConfirmed) : null,
      resolvedAt: Date.now(),
    };
    return res;
  }

  setScopeMode(mode, cx) {
    this.scopeMode = mode;
    this.ownershipConfirmed = false;
    this.rerunOwnershipScope = null;
    this.resolved = null; this.resolvedKey = null; this.resolveError = null; this.formError = null;
    this.agentConsent = false; this.agentPreview = null;
    cx.notify();
  }

  toggleOwnership(cx) { this.ownershipConfirmed = !this.ownershipConfirmed; cx.notify(); }
  toggleCommittedOnly(cx) { this.committedOnly = !this.committedOnly; cx.notify(); }

  // --- starting a run and rerunning ------------------------------------------

  startReview(cx, { fallbackToSetup = false } = {}) {
    if (this.on) {
      this.formError = "Review works only on this machine; remote repositories are not supported.";
      if (fallbackToSetup) this.showSetup = true;
      cx.notify(); return;
    }
    if (!this.root || this.starting || this.resolving) { cx.notify(); return; }
    this.starting = true; this.formError = null; this.resolveError = null;
    const attempt = ++this.startAttempt;
    cx.notify();
    cx.spawn(async (cx) => {
      const stale = () => this.startAttempt !== attempt;
      try {
        this.syncTask(cx, false);
        if (!String(this.task.goal).trim()) throw new Error("Add the original goal before starting the review.");
        if (!this.task.criteria.length) throw new Error("Add at least one acceptance criterion before starting.");
        if (this.checkParseErrors.length) throw new Error(this.checkParseErrors[0].message);
        const key = this.scopeKey();
        // Always re-read refs and status on Start/retry so a stale resolved card
        // or Committed-range choice from an earlier attempt is never trusted.
        const prev = this.resolved && this.resolvedKey === key ? this.resolved : null;
        let res;
        try {
          res = await this.resolveNow();
        } catch (e) {
          if (stale()) return;
          this.resolved = null; this.resolvedKey = null;
          this.resolveError = String(e?.message ?? e);
          if (fallbackToSetup) this.showSetup = true;
          return;
        }
        if (stale()) return;
        if (this.scopeKey() !== key) {
          this.resolved = null; this.resolvedKey = null;
          this.resolveError = "Scope changed while resolving; check it again.";
          if (fallbackToSetup) this.showSetup = true;
          return;
        }
        const sameResolution = (a, b) => Boolean(a && b) &&
          a.mode === b.mode && a.baseRef === b.baseRef && a.tipRef === b.tipRef &&
          a.baseRefOid === b.baseRefOid && a.tipRefOid === b.tipRefOid &&
          a.compareBaseOid === b.compareBaseOid && a.tipOid === b.tipOid &&
          a.targetRef === b.targetRef && a.targetTipOid === b.targetTipOid &&
          a.worktreeState?.headOid === b.worktreeState?.headOid &&
          a.worktreeState?.statusFingerprint === b.worktreeState?.statusFingerprint &&
          JSON.stringify(a.exclusions ?? []) === JSON.stringify(b.exclusions ?? []) &&
          a.ownershipConfirmed === b.ownershipConfirmed;
        if (!sameResolution(prev, res)) this.committedOnly = false;
        this.resolved = res; this.resolvedKey = key;
        if (!res.files.length) {
          const emptyGap = (res.gaps ?? []).find((g) => g.kind === "empty");
          throw new Error(`${emptyGap?.message || "Empty comparison: no paths changed between these revisions."} ${emptyGap?.followUp || "Choose different revisions or scope."}`.trim());
        }
        const carriedOwnership = this.rerunOwnershipScope;
        if (res.mode === "task" && carriedOwnership && this.ownershipConfirmed) {
          if (res.baseRef !== carriedOwnership.baseRef || res.baseRefOid !== carriedOwnership.baseRefOid) {
            this.ownershipConfirmed = false;
            this.rerunOwnershipScope = null;
            this.resolved = { ...res, ownershipConfirmed: false };
            this.resolvedKey = this.scopeKey();
            throw new Error("The task start revision changed since the last confirmed run. Confirm that these changes belong to this task before starting.");
          }
          if (carriedOwnership.tipOid && res.tipOid !== carriedOwnership.tipOid) {
            const git = (args) => exec("git", [...R.READ, ...args], { cwd: this.root, on: this.on }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
            const ancestor = await git(R.isAncestorArgs(carriedOwnership.tipOid, res.tipOid));
            if (stale()) return;
            if (ancestor.code !== 0) {
              this.ownershipConfirmed = false;
              this.rerunOwnershipScope = null;
              this.resolved = { ...res, ownershipConfirmed: false };
              this.resolvedKey = this.scopeKey();
              throw new Error("The previously reviewed revision is not an ancestor of the current finish revision. Confirm that these changes belong to this task before starting.");
            }
          }
        }
        if (res.mode === "task" && !this.ownershipConfirmed)
          throw new Error("Confirm that these changes belong to this task before starting.");
        if (res.exclusions.length && !this.committedOnly)
          throw new Error("Local changes are present. Choose Committed range only or commit them first.");
        const scope = {
          mode: res.mode, root: this.root, worktree: this.root, machine: this.on,
          baseRef: res.baseRef, tipRef: res.tipRef, baseRefOid: res.baseRefOid, tipRefOid: res.tipRefOid,
          compareBaseOid: res.compareBaseOid, tipOid: res.tipOid,
          targetRef: res.targetRef, targetTipOid: res.targetTipOid,
          branch: res.branchName, commits: res.commits,
          committedOnly: res.exclusions.length > 0 && this.committedOnly,
          exclusions: res.exclusions,
          integrationUntested: res.integrationUntested,
          ownershipConfirmed: res.mode === "task" ? true : null,
          resolvedAt: res.resolvedAt,
        };
        const pendingPrevious = this.current;
        let previousDelta = null, rewriteDetected = false;
        if (pendingPrevious) {
          const git = (args) => exec("git", [...R.READ, ...args], { cwd: this.root, on: this.on }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
          const anc = await git(R.isAncestorArgs(pendingPrevious.scope.tipOid, scope.tipOid));
          if (stale()) return;
          const baseAnc = await git(R.isAncestorArgs(pendingPrevious.scope.compareBaseOid, scope.compareBaseOid));
          if (stale()) return;
          if (anc.code === 0 && baseAnc.code === 0) {
            const d = await git(R.nameStatusArgs(pendingPrevious.scope.tipOid, scope.tipOid));
            if (stale()) return;
            previousDelta = {
              rewritten: false,
              files: d.code === 0 ? R.parseNameStatusZ(d.stdout).map((x) => ({
                path: x.path, oldPath: x.oldPath, status: x.status,
                mark: x.status === "A" ? "A" : x.status === "D" ? "D" : x.status === "R" || x.status === "C" ? "R" : "M",
              })) : [],
            };
          } else rewriteDetected = true;
        }
        const runNumber = (this.runCounter ?? 0) + 1;
        const created = R.createRun({
          task: this.task, scope, files: res.files, gaps: res.gaps,
          previous: pendingPrevious, ledger: this.ledger, records: this.records, runNumber,
        });
        const run = created.run;
        run.worktreeState = clone(res.worktreeState);
        run.omissions = clone(res.gaps);
        run.inputFingerprint = R.fingerprint(JSON.stringify({ task: run.taskFingerprint, scope: run.scope, worktree: run.worktreeState }));
        run.previousDelta = previousDelta;
        run.historyRewrite = rewriteDetected;
        run.branch = res.branchName;
        if (pendingPrevious) {
          await this.recheckCarried(run, res);
          if (stale()) return;
        }
        if (stale()) return;
        if (pendingPrevious && !pendingPrevious.archivedVerdict)
          pendingPrevious.archivedVerdict = R.evaluateReport(pendingPrevious, this.records).verdict;
        this.previous = pendingPrevious;
        this.current = run;
        this.runCounter = runNumber;
        this.showSetup = false; this.section = "overview";
        this.setupSnapshot = null; this.rerunOwnershipScope = null; this.setupRetry = false;
        this.selectedFinding = null; this.selectedCriterion = run.checklist[0]?.id ?? null;
        this.selectedCheck = null; this.selectedFile = null;
        this.newFindingOpen = false; this.findingError = null; this.logOpen = null;
        this.runningCheck = null; this.checkNote = null; this.actionNote = null; this.copiedDraft = null;
        this.findingDetailStates = new Map(); this.criterionStates = new Map();
        this.draftSelection = new Set(run.findings.filter((f) => f.status === "open").map((f) => f.id));
        this.ensureCriterionStates(cx);
        this.ensureFindingStates(cx);
        this.syncLedger(cx);
        this.lastReport = R.evaluateReport(run, this.records);
        this.lastFreshCheck = Date.now();
      } catch (e) {
        if (stale()) return;
        this.formError = String(e?.message ?? e);
        if (fallbackToSetup) this.showSetup = true;
      } finally {
        if (this.startAttempt === attempt) {
          this.starting = false;
          cx.notify();
        }
      }
    });
  }

  async recheckCarried(run, res) {
    if (!(run.findings ?? []).some((f) => (f.locations ?? []).length)) return;
    const cache = new Map();
    const getText = async (rev, path) => {
      const key = `${rev}:${path}`;
      if (cache.has(key)) return cache.get(key);
      const r = await exec("git", [...R.READ, ...R.showFileArgs(rev, path)], { cwd: this.root, on: this.on }).catch(() => null);
      const value = r && r.code === 0 ? r.stdout : { error: firstLine(r?.stderr) || "Cannot read the file at the reviewed revision" };
      cache.set(key, value);
      return value;
    };
    for (const f of run.findings) for (const loc of f.locations ?? []) {
      const entry = R.findEntry(res.files, loc.path);
      const side = loc.side === "old" ? "old" : "new";
      const revision = side === "old" ? res.compareBaseOid : res.tipOid;
      const revisionPath = entry ? R.revisionPathFor(entry, side) : (side === "old" ? (loc.oldPath ?? loc.path) : loc.path);
      if (typeof revisionPath === "string" && revisionPath) await getText(revision, revisionPath);
    }
    const viewFor = (loc) => {
      const entry = R.findEntry(res.files, loc.path);
      const side = loc.side === "old" ? "old" : "new";
      const revision = side === "old" ? res.compareBaseOid : res.tipOid;
      const revisionPath = entry ? R.revisionPathFor(entry, side) : (side === "old" ? (loc.oldPath ?? loc.path) : loc.path);
      const got = cache.get(`${revision}:${revisionPath}`);
      const text = typeof got === "string" ? got : null;
      return { text, inFiles: Boolean(entry), revision, revisionPath, error: got && typeof got === "object" ? got.error : null };
    };
    const rechecked = R.recheckFindings(run.findings, viewFor);
    run.findings = rechecked;
  }

  // --- freshness --------------------------------------------------------------

  markOutdated(reasons, cx) {
    const run = this.current;
    if (!run || run.outdated || !reasons?.length) return;
    const prior = R.evaluateReport(run, this.records).verdict;
    run.outdated = { reasons, at: Date.now(), previousVerdict: prior };
    if (cx?.notify) cx.notify();
  }

  async freshReasons(run, task = run.task) {
    const git = (args) => exec("git", [...R.READ, ...args], { cwd: this.root, on: this.on }).catch(() => ({ code: 1, stdout: "", stderr: "" }));
    const refs = {};
    const rb = await git(R.resolveRefArgs(run.scope.baseRef));
    const rt = await git(R.resolveRefArgs(run.scope.tipRef));
    if (rb.code !== 0 || !rb.stdout.trim()) refs.error = `Base ref ${run.scope.baseRef} no longer resolves.`;
    else if (rt.code !== 0 || !rt.stdout.trim()) refs.error = `Tip ref ${run.scope.tipRef} no longer resolves.`;
    else { refs.baseRefOid = rb.stdout.trim(); refs.tipRefOid = rt.stdout.trim(); }
    const st = await git(R.STATUS);
    const worktree = st.code === 0
      ? { headOid: R.parseStatusZ(st.stdout).branch?.oid ?? null, statusFingerprint: R.statusFingerprint(st.stdout) }
      : { error: "Cannot verify the pinned worktree state." };
    return R.outdatedReasons(run, { task, refs, worktree, records: this.records });
  }

  verifyFreshness(cx) {
    const run = this.current;
    if (!run || run.outdated || this.freshnessBusy || this.showSetup) return;
    if (R.taskFingerprint(this.task) !== run.taskFingerprint) {
      this.markOutdated(["Task goal, criteria or required checks changed."], cx);
      return;
    }
    this.freshnessBusy = true;
    this.lastFreshCheck = Date.now();
    cx.spawn(async (cx) => {
      try {
        const reasons = await this.freshReasons(run);
        if (this.current === run && !this.showSetup && reasons.length) this.markOutdated(reasons, cx);
      } finally {
        this.freshnessBusy = false;
        cx.notify();
      }
    });
  }

  considerFreshness(cx) {
    if (!this.current || this.current.outdated || this.freshnessBusy) return;
    if (Date.now() - this.lastFreshCheck > 1500) this.verifyFreshness(cx);
  }

  // --- checks -----------------------------------------------------------------

  runCheck(cx, checkId) {
    const run = this.current;
    if (!run || this.runningCheck) return;
    const check = (run.task.checks ?? []).find((c) => c.id === checkId);
    if (!check) return;
    if (this.on) {
      this.checkNote = { checkId, text: "Checks run only on this machine; remote machines are not supported." };
      cx.notify(); return;
    }
    if (run.outdated) { this.checkNote = { checkId, text: "Inputs changed. Review again before running checks." }; cx.notify(); return; }
    if (!String(check.command ?? "").trim()) { this.checkNote = { checkId, text: "This check has no command to run." }; cx.notify(); return; }
    this.runningCheck = checkId; this.checkNote = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const git = (args) => exec("git", [...R.READ, ...args], { cwd: this.root, on: this.on }).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
        const fresh = await this.freshReasons(run);
        if (fresh.length) {
          this.markOutdated(fresh, cx);
          this.checkNote = { checkId, text: "Check not run: review inputs changed. Review again first." };
          return;
        }
        const headBeforeRes = await git(["rev-parse", "HEAD"]);
        const statusBeforeRes = await git(R.STATUS);
        if (headBeforeRes.code !== 0 || statusBeforeRes.code !== 0) {
          this.checkNote = { checkId, text: "Cannot read HEAD and status; the check was not run." };
          return;
        }
        const headBefore = headBeforeRes.stdout.trim();
        const before = R.parseStatusZ(statusBeforeRes.stdout);
        if (headBefore !== run.scope.tipOid) {
          this.checkNote = { checkId, text: `Check not run: HEAD is ${short(headBefore)}, not the reviewed tip ${short(run.scope.tipOid)}.` };
          return;
        }
        if (before.entries.length) {
          this.checkNote = { checkId, text: `Check not run: the worktree has ${before.entries.length} local change${before.entries.length === 1 ? "" : "s"} (unrecorded edits).` };
          return;
        }
        const startedAt = Date.now();
        let res = null, error = null;
        try { res = await exec("sh", ["-c", check.command], { cwd: this.root, on: this.on, timeout: 600000 }); }
        catch (e) { error = String(e?.message ?? e); res = null; }
        const endedAt = Date.now();
        const postHeadRes = await git(["rev-parse", "HEAD"]);
        const postStatusRes = await git(R.STATUS);
        const headAfter = postHeadRes.code === 0 ? postHeadRes.stdout.trim() : null;
        const cleanAfter = postStatusRes.code === 0 ? R.parseStatusZ(postStatusRes.stdout).entries.length === 0 : false;
        let output = res ? `${res.stdout ?? ""}${res.stderr ? (res.stdout ? "\n" : "") + res.stderr : ""}` : "";
        if (error && !output) output = error;
        const lg = R.truncateLog(output);
        let result, reason = "";
        if (!res || typeof res.code !== "number") { result = "unavailable"; reason = error || "The command did not return an exit code."; }
        else if (res.code === 0) result = "passed";
        else result = "failed";
        const record = {
          id: R.nextRecordId(this.records),
          checkId: check.id, name: check.name, command: check.command, required: check.required !== false,
          source: "files-execution",
          machine: this.on, worktree: this.root,
          revision: run.scope.tipOid,
          headBefore, headAfter, cleanBefore: true, cleanAfter,
          result, exitCode: res && typeof res.code === "number" ? res.code : null,
          reason: reason || (cleanAfter ? "" : "The worktree changed while the check ran."),
          startedAt, endedAt, log: lg.log, logTruncated: lg.truncated, logRef: null,
        };
        if (headAfter !== run.scope.tipOid && result === "passed") {
          record.result = "unavailable"; record.reason = "HEAD changed while the check ran; this result is not trusted.";
        }
        record.logRef = `record:${record.id}`;
        this.records.push(record);
        this.checkNote = null;
        this.logOpen = record.id;
        this.syncLedger(cx);
        const reasons = await this.freshReasons(run);
        if (reasons.length) this.markOutdated(reasons, cx);
      } finally {
        this.runningCheck = null;
        cx.notify();
      }
    });
  }

  // --- criteria and findings --------------------------------------------------

  ensureCriterionStates(cx) {
    const run = this.current;
    if (!run) return;
    for (const c of run.task.criteria ?? []) {
      const entry = run.checklist.find((x) => x.id === c.id);
      if (!entry || this.criterionStates.has(c.id)) continue;
      const noteState = this.field(cx, InputState, { placeholder: "Rationale (observation, inference or missing evidence)" });
      const evidenceState = this.field(cx, InputState, { placeholder: "Evidence: F1, file:path, check:K1, record:E1" });
      noteState.set_value(entry.rationale ?? "");
      evidenceState.set_value(entry.evidence ?? "");
      noteState.on("change", (_e, cx) => { entry.rationale = noteState.value(); cx.notify(); });
      evidenceState.on("change", (_e, cx) => { entry.evidence = evidenceState.value(); cx.notify(); });
      this.criterionStates.set(c.id, { noteState, evidenceState });
    }
  }

  setCriterionStatus(id, status, cx) {
    const run = this.current;
    const entry = run?.checklist?.find((x) => x.id === id);
    if (!entry) return;
    entry.status = status;
    cx.notify();
  }

  setCriterionNote(id, value, cx) {
    const st = this.criterionStates.get(id);
    if (st) st.noteState.set_value(value);
    const entry = this.current?.checklist?.find((x) => x.id === id);
    if (entry) entry.rationale = value;
    cx?.notify?.();
  }

  setCriterionEvidence(id, value, cx) {
    const st = this.criterionStates.get(id);
    if (st) st.evidenceState.set_value(value);
    const entry = this.current?.checklist?.find((x) => x.id === id);
    if (entry) entry.evidence = value;
    cx?.notify?.();
  }

  ensureFindingStates(cx) {
    const run = this.current;
    if (!run) return;
    for (const f of run.findings ?? []) {
      if (this.findingDetailStates.has(f.id)) continue;
      const resState = this.field(cx, InputState, { placeholder: "Resolution evidence: file:path, check:K1, record:E1" });
      const disState = this.field(cx, InputState, { placeholder: "Why dismiss this finding?" });
      resState.set_value(f.resolutionEvidence ?? (Array.isArray(f.resolution?.evidence) ? f.resolution.evidence.join(", ") : ""));
      disState.set_value(f.dismissalReason ?? "");
      this.findingDetailStates.set(f.id, { resolutionEvidenceState: resState, dismissReasonState: disState });
    }
  }

  syncLedger(cx) {
    if (!this.current) return;
    this.ensureFindingStates(cx);
    this.ledger = R.syncLedger(this.ledger, this.current, this.records);
  }

  selectCriterion(id, cx) { this.selectedCriterion = id; cx.notify(); }
  selectFinding(id, cx) { this.selectedFinding = id; this.newFindingOpen = false; this.section = "findings"; this.ensureFindingStates(cx); cx.notify(); }
  selectCheck(id, cx) { this.selectedCheck = id; this.section = "checks"; cx.notify(); }
  toggleLog(id, cx) { this.logOpen = this.logOpen === id ? null : id; cx.notify(); }
  toggleDraftFinding(id, cx) {
    if (this.draftSelection.has(id)) this.draftSelection.delete(id); else this.draftSelection.add(id);
    this.copiedDraft = null;
    cx.notify();
  }

  openNewFinding(cx) {
    this.section = "findings"; this.newFindingOpen = true; this.findingError = null;
    if (this.selectedFile && !this.nfPathState.value().trim()) this.nfPathState.set_value(this.selectedFile);
    cx.notify();
  }

  newFindingFromInputs() {
    return {
      impact: this.nfImpact,
      trigger: this.nfTriggerState.value().trim(),
      expected: this.nfExpectedState.value().trim(),
      observed: this.nfObservedState.value().trim(),
      suggestedCheck: this.nfSuggestedState.value().trim(),
      path: this.nfPathState.value().trim(),
      side: this.nfSide,
      lines: this.nfLinesState.value().trim(),
      evidence: this.nfEvidenceState.value(),
    };
  }

  saveFinding(cx) {
    const run = this.current;
    if (!run || this.savingFinding) return;
    this.findingError = null;
    const draft = this.newFindingFromInputs();
    if (!draft.trigger) { this.findingError = "Give the finding a trigger."; cx.notify(); return; }
    if (!draft.observed) { this.findingError = "Describe the observed behavior."; cx.notify(); return; }
    const tokens = R.parseEvidenceTokens(draft.evidence);
    const id = R.nextFindingId(run, this.ledger);
    if (!draft.path && draft.lines) { this.findingError = "Give a path for the line range or leave lines empty."; cx.notify(); return; }
    if (!draft.path && !tokens.length) { this.findingError = "Add a location or evidence (file:, check: or record:)."; cx.notify(); return; }
    if (tokens.some((t) => /^F\d+$/.test(t))) { this.findingError = "Finding evidence must cite a file, check or record, not another finding."; cx.notify(); return; }
    const ev = R.directEvidence(run, this.records, tokens, { selfId: id });
    if (ev.invalid.length) { this.findingError = `Evidence ${ev.invalid[0].ref}: ${ev.invalid[0].reason}`; cx.notify(); return; }
    this.savingFinding = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        let locations = [];
        if (draft.path) {
          const entry = R.findEntry(run.files, draft.path);
          if (!entry) throw new Error(`Path is not in the reviewed change: ${draft.path}`);
          const side = draft.side === "old" ? "old" : "new";
          if (side === "old" && entry.status === "A") throw new Error(`${entry.path} is new; the old side has no file.`);
          if (side === "new" && entry.status === "D") throw new Error(`${entry.path} was deleted; use the old side.`);
          const revision = side === "old" ? run.scope.compareBaseOid : run.scope.tipOid;
          let fileText = null;
          if (draft.lines) {
            const revPath = R.revisionPathFor(entry, side);
            const r = await exec("git", [...R.READ, ...R.showFileArgs(revision, revPath)], { cwd: this.root, on: this.on }).catch(() => null);
            if (!r || r.code !== 0) throw new Error(`Cannot read ${revPath} at ${short(revision)} to verify the line range.`);
            fileText = r.stdout;
          }
          const made = R.makeLocation({ path: draft.path, side, lines: draft.lines }, run.files, fileText, { worktree: this.root, revision });
          if (made.error) throw new Error(made.error);
          locations = [made.location];
        }
        if (!locations.length && !ev.valid.length) throw new Error("Add a location or valid evidence.");
        const finding = R.makeFinding({
          id, impact: draft.impact, trigger: draft.trigger, expected: draft.expected, observed: draft.observed,
          suggestedCheck: draft.suggestedCheck, locations, evidence: ev.valid.map((x) => x.ref), status: "open", now: Date.now(),
        });
        run.findings.push(finding);
        this.selectedFinding = id;
        this.draftSelection.add(id);
        this.newFindingOpen = false; this.findingError = null; this.actionNote = null;
        this.nfTriggerState.set_value(""); this.nfExpectedState.set_value(""); this.nfObservedState.set_value("");
        this.nfSuggestedState.set_value(""); this.nfPathState.set_value(""); this.nfLinesState.set_value(""); this.nfEvidenceState.set_value("");
        this.ensureFindingStates(cx);
        this.syncLedger(cx);
      } catch (e) {
        this.findingError = String(e?.message ?? e);
      } finally {
        this.savingFinding = false;
        cx.notify();
      }
    });
  }

  resolveFinding(cx, id) {
    const run = this.current;
    const f = run?.findings?.find((x) => x.id === id);
    if (!f) return;
    const st = this.findingDetailStates.get(id) ?? {};
    const tokens = R.parseEvidenceTokens(st.resolutionEvidenceState?.value() ?? f.resolutionEvidence ?? "");
    if (!tokens.length) { this.findingError = "Add valid supporting evidence before resolving."; cx.notify(); return; }
    if (tokens.some((t) => /^F\d+$/.test(t) && t !== id)) { this.findingError = "Resolution evidence must cite a file, check or record."; cx.notify(); return; }
    const ev = R.directEvidence(run, this.records, tokens, { selfId: id });
    if (ev.invalid.length || !ev.valid.length) {
      this.findingError = ev.invalid[0] ? `Resolution evidence ${ev.invalid[0].ref}: ${ev.invalid[0].reason}` : "Add valid supporting evidence before resolving.";
      cx.notify(); return;
    }
    f.status = "resolved";
    f.resolutionEvidence = tokens;
    f.resolution = { evidence: ev.valid.map((x) => x.ref), reason: "", at: Date.now(), source: "human" };
    f.updatedAt = Date.now();
    this.findingError = null;
    this.syncLedger(cx);
    cx.notify();
  }

  dismissFinding(cx, id, reasonOverride = null) {
    const run = this.current;
    const f = run?.findings?.find((x) => x.id === id);
    if (!f) return;
    const st = this.findingDetailStates.get(id) ?? {};
    const reason = String(reasonOverride ?? st.dismissReasonState?.value() ?? "").trim();
    if (!reason) { this.findingError = "Give a dismissal reason."; cx.notify(); return; }
    f.status = "dismissed";
    f.dismissalReason = reason;
    f.updatedAt = Date.now();
    this.findingError = null;
    this.syncLedger(cx);
    cx.notify();
  }

  reopenFinding(cx, id) {
    const run = this.current;
    const f = run?.findings?.find((x) => x.id === id);
    if (!f) return;
    f.status = "open";
    f.resolution = null;
    f.resolutionEvidence = "";
    f.updatedAt = Date.now();
    this.findingError = null;
    this.syncLedger(cx);
    cx.notify();
  }

  // --- diff, feedback, decisions ---------------------------------------------

  openDiff(cx, path, lineRange = null) {
    const run = this.current;
    if (!run) return;
    const entry = R.findEntry(run.files, path);
    if (!spaceId(this)) { this.actionNote = "Open a Space to show the diff tab."; cx.notify(); return; }
    const item = {
      area: "review",
      base: run.scope.compareBaseOid,
      tip: run.scope.tipOid,
      path: entry?.path ?? path,
      oldPath: entry?.oldPath ?? null,
      lineRange: lineRange ? { start: lineRange.start, end: lineRange.end, side: lineRange.side || "new" } : null,
      reviewRun: run.id,
    };
    this.selectedFile = item.path;
    this.returnFocus = true;
    this.diffOpenedAt = Date.now();
    showInTab(spaceId(this), item, { root: this.root, on: this.on });
    cx.notify();
  }

  copyDraft(cx) {
    const run = this.current;
    if (!run) return;
    if (run.outdated) { this.actionNote = "Inputs changed. Review again before copying feedback."; cx.notify(); return; }
    this.actionNote = "Checking freshness before copying…";
    cx.notify();
    cx.spawn(async (cx) => {
      const reasons = await this.freshReasons(run);
      if (reasons.length) {
        this.markOutdated(reasons, cx);
        this.actionNote = "Inputs changed; the report is outdated. Review again before copying feedback.";
        cx.notify();
        return;
      }
      const text = R.buildFeedbackDraft(run, [...this.draftSelection], { recipient: this.recipientState.value().trim() });
      if (!text) { this.actionNote = "Select at least one finding to copy feedback."; cx.notify(); return; }
      cx.write_to_clipboard(text);
      this.copiedDraft = Date.now();
      this.actionNote = "Feedback draft copied. Copy only: nothing was sent to a terminal, agent or service. Drafts stay in memory.";
      cx.notify();
    });
  }

  async checkFresh(run) {
    if (R.taskFingerprint(this.task) !== run.taskFingerprint) return ["Task goal, criteria or required checks changed."];
    return this.freshReasons(run);
  }

  acceptReview(cx) {
    const run = this.current;
    if (!run) return;
    if (run.decision) { this.actionNote = "This review is already accepted."; cx.notify(); return; }
    const report = R.evaluateReport(run, this.records);
    if (run.outdated || report.verdict !== R.VERDICTS.READY) {
      this.actionNote = "Only a current Ready for approval report can be accepted.";
      cx.notify(); return;
    }
    cx.spawn(async (cx) => {
      const reasons = await this.checkFresh(run);
      if (reasons.length) {
        this.markOutdated(reasons, cx);
        this.actionNote = "Inputs changed; the report is outdated and was not accepted.";
        cx.notify(); return;
      }
      if (this.current !== run || run.decision) return cx.notify();
      const nowReport = R.evaluateReport(run, this.records);
      if (nowReport.verdict !== R.VERDICTS.READY) {
        this.actionNote = "Only a current Ready for approval report can be accepted.";
        cx.notify(); return;
      }
      run.decision = {
        runId: run.id,
        action: "accept",
        reason: this.decisionReasonState.value().trim() || "Accepted a Ready for approval report",
        time: Date.now(),
      };
      this.actionNote = "Review accepted. Only the decision changed; Git, Boss and Swarm state were untouched.";
      cx.notify();
    });
  }

  // Snapshot the setup fields before opening the prefilled setup from a report,
// so Cancel restores them and never leaves the report marked outdated.
  snapshotSetup() {
    if (!this.current) { this.setupSnapshot = null; return; }
    const val = (st) => String(st.value?.() ?? "");
    this.setupSnapshot = {
      goal: val(this.goalState), criteria: val(this.criteriaState), checks: val(this.checksState),
      scopeMode: this.scopeMode,
      before: val(this.beforeState), after: val(this.afterState),
      base: val(this.baseState), tip: val(this.tipState),
      start: val(this.startState), finish: val(this.finishState),
      ownershipConfirmed: this.ownershipConfirmed, committedOnly: this.committedOnly,
      resolved: this.resolved, resolvedKey: this.resolvedKey,
      resolveError: this.resolveError, formError: this.formError,
      task: clone(this.task), checkParseErrors: clone(this.checkParseErrors),
      editVersion: this.editVersion, agentOpen: this.agentOpen,
    };
  }

  restoreSetupSnapshot() {
    const snap = this.setupSnapshot;
    this.setupSnapshot = null;
    if (!snap) return false;
    this.applyingSuggestion = true;
    try {
      this.goalState.set_value(snap.goal);
      this.criteriaState.set_value(snap.criteria);
      this.checksState.set_value(snap.checks);
      this.beforeState.set_value(snap.before); this.afterState.set_value(snap.after);
      this.baseState.set_value(snap.base); this.tipState.set_value(snap.tip);
      this.startState.set_value(snap.start); this.finishState.set_value(snap.finish);
    } finally { this.applyingSuggestion = false; }
    this.scopeMode = snap.scopeMode;
    this.ownershipConfirmed = snap.ownershipConfirmed; this.committedOnly = snap.committedOnly;
    this.resolved = snap.resolved; this.resolvedKey = snap.resolvedKey;
    this.resolveError = snap.resolveError; this.formError = snap.formError;
    this.task = snap.task; this.checkParseErrors = snap.checkParseErrors;
    this.editVersion = snap.editVersion; this.agentOpen = snap.agentOpen;
    this.rerunOwnershipScope = null;
    return true;
  }

  // Prefill the setup from the current run without showing it: same task and
  // scope. Range/task baselines are pinned to the reviewed commit OID so a
  // symbolic start (e.g. HEAD~1) cannot shift after new commits; tips use HEAD
  // so a checkout after the last run resolves fresh. Branch scope keeps its
  // refs so new commits on them are included.
  applyRunToSetup({ keepOwnership = false } = {}) {
    const run = this.current;
    const sc = run?.scope;
    const pinnedBase = sc?.compareBaseOid || sc?.baseRefOid || sc?.baseRef || "";
    this.rerunOwnershipScope = keepOwnership && run?.task && sc?.mode === "task" ? { baseRef: pinnedBase, baseRefOid: pinnedBase, tipOid: sc.tipOid } : null;
    this.applyingSuggestion = true;
    try {
      if (sc) {
        this.scopeMode = R.SCOPES.includes(sc.mode) ? sc.mode : "branch";
        if (sc.mode === "range") { this.beforeState.set_value(pinnedBase); this.afterState.set_value("HEAD"); }
        else if (sc.mode === "task") { this.startState.set_value(pinnedBase); this.finishState.set_value("HEAD"); this.ownershipConfirmed = keepOwnership ? true : false; }
        else { this.baseState.set_value(sc.baseRef ?? ""); this.tipState.set_value(sc.tipRef || "HEAD"); }
      }
      if (run?.task) {
        this.goalState.set_value(run.task.goal ?? "");
        this.criteriaState.set_value((run.task.criteria ?? []).map((c) => c.text).join("\n"));
        this.checksState.set_value((run.task.checks ?? []).map((k) => `${k.required === false ? "optional: " : ""}${k.name} | ${k.command}`).join("\n"));
      }
    } finally { this.applyingSuggestion = false; }
    if (run?.task) {
      this.task = clone(run.task);
      this.checkParseErrors = [];
    }
    this.resolved = null; this.resolvedKey = null; this.resolveError = null; this.formError = null;
    this.committedOnly = false; this.agentOpen = false; this.section = "overview";
  }

  // Edit task & scope: open the setup prefilled, without starting anything.
  beginAgain(cx) {
    if (!this.current) return;
    this.snapshotSetup();
    this.setupRetry = false;
    this.applyRunToSetup({ keepOwnership: false });
    this.showSetup = true;
    cx.notify();
  }

  // Review again: one-click rerun. Falls back to the prefilled setup with the
  // error and resolved card visible if the rerun is blocked.
  reviewAgain(cx) {
    if (!this.current || this.starting || this.resolving) { cx.notify?.(); return; }
    this.snapshotSetup();
    if (this.on) {
      this.showSetup = true;
      this.setupRetry = true;
      this.applyRunToSetup({ keepOwnership: true });
      this.formError = "Review works only on this machine; remote repositories are not supported.";
      cx.notify(); return;
    }
    this.setupRetry = true;
    this.applyRunToSetup({ keepOwnership: true });
    this.startReview(cx, { fallbackToSetup: true });
  }

  cancelSetup(cx) {
    if (!this.current) return;
    // Invalidate any start/rerun still resolving scope so its late result cannot
    // replace the current report after the user canceled.
    this.startAttempt++;
    this.starting = false;
    if (!this.restoreSetupSnapshot()) { this.formError = null; this.resolveError = null; }
    this.showSetup = false;
    this.setupRetry = false;
    cx.notify();
  }

  back(cx) {
    this.panel?.closeReview?.(cx);
  }

  onKey(e, cx) {
    if (this.focusedField) return;
    const key = e.key ?? "";
    if (key === "escape") {
      if (this.current && (this.showSetup || this.starting)) this.cancelSetup(cx);
      else if (this.newFindingOpen) { this.newFindingOpen = false; cx.notify(); }
      else {
        if (this.starting) { this.startAttempt++; this.starting = false; }
        this.back(cx);
      }
      cx.stop_propagation?.(); return;
    }
    const sections = ["overview", "findings", "changes", "checks", "feedback"];
    if (/^[1-5]$/.test(key)) {
      this.section = sections[Number(key) - 1];
      cx.notify(); cx.stop_propagation?.(); return;
    }
    const run = this.current;
    if (!run) return;
    if (key === "arrowdown" || key === "arrowup") {
      const delta = key === "arrowdown" ? 1 : -1;
      if (this.section === "findings" && run.findings.length) {
        const i = Math.max(0, run.findings.findIndex((f) => f.id === this.selectedFinding));
        const next = run.findings[Math.max(0, Math.min(run.findings.length - 1, i + (this.selectedFinding == null ? 0 : delta)))];
        this.selectFinding(next.id, cx);
        cx.stop_propagation?.();
      } else if (this.section === "checks" && run.task.checks.length) {
        const i = Math.max(0, run.task.checks.findIndex((c) => c.id === this.selectedCheck));
        const next = run.task.checks[Math.max(0, Math.min(run.task.checks.length - 1, i + (this.selectedCheck == null ? 0 : delta)))];
        this.selectCheck(next.id, cx);
        cx.stop_propagation?.();
      }
      return;
    }
    if (key === "enter" && this.section === "findings" && this.selectedFinding) {
      const f = run.findings.find((x) => x.id === this.selectedFinding);
      const loc = f?.locations?.[0];
      if (loc) this.openDiff(cx, loc.path, loc.start != null ? { start: loc.start, end: loc.end, side: loc.side } : null);
      cx.stop_propagation?.();
    }
  }

  // --- rendering helpers ------------------------------------------------------

  colors() {
    const g = this.panel?.glass ?? (props()?.aurora === true ? panelGlass(this) : null);
    const t = g ? { ...palette(), glass: g, background: g.card, chrome: g.card, raised: g.bar,
      tag: g.input, border: g.edge, rule: g.rule, selected: g.selected, hover: g.hover } : palette();
    const c = g ? { ...ink(), glass: g, sheet: g.popup, tab: g.bar, edge: g.edge, rule: g.rule,
      hover: g.hover, pick: g.selected, tag: g.input } : ink();
    return { g, t, c };
  }

  card(el, t) {
    return el.rounded(t.glass ? 13 : 8).bg(t.background).border(1).border_color(t.border).overflow_hidden();
  }

  heading(id, title, c, count = null, iconName = null) {
    return h_flex().id(id).h(28).flex_none().px(8).gap(6).items_center().bg(c.tab).border_b(1).border_color(c.rule)
      .when(Boolean(iconName), (e) => e.child(svg(icon(iconName)).size(13).flex_none().text_color(LAMP)))
      .child(div().flex_1().min_w(0).truncate().text_size(10).font_bold().text_color(c.muted).child(title))
      .when(count != null, (e) => e.child(div().flex_none().px(5).rounded(4).bg(c.tag).text_size(10.5).text_color(c.muted).child(String(count))));
  }

  pill(c, t, id, label, active, run, { disabled = false, tip = null, tone = null } = {}) {
    const color = disabled ? c.dim : tone ?? (active ? c.text : c.muted);
    const el = h_flex().id(id).h(24).flex_none().items_center().justify_center().px(7).gap(4).rounded(t.glass ? 9 : 6)
      .role("button").accessibility_label(tip || label).tooltip(tip || label).disabled(Boolean(disabled))
      .text_size(10.5).font_semibold().text_color(color).border(1)
      .border_color(active ? LAMP : t.glass?.edge ?? c.edge)
      .when(active, (e) => e.bg(t.glass ? t.glass.selected : c.pick))
      .when(!active, (e) => e.bg(t.glass ? t.glass.raised : c.sheet))
      .when(!disabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.glass?.hover ?? c.hover).text_color(tone ?? c.text)))
      .when(!disabled && !!t.glass, (e) => t.glass.shine(e, id, 9))
      .on_click((_ev, cx) => { if (!disabled) { this.handle?.focus?.(); run(cx); } })
      .child(label);
    return el;
  }

  inputBox(c, t, id, state, { multiline = false, label = "", tip = "", hint = "" } = {}) {
    const focused = this.focusedField === state;
    const box = div().id(id).flex_1().min_w(0).rounded(t.glass ? 10 : 6).border(1)
      .border_color(focused ? LAMP : t.glass?.edge ?? c.edge).bg(t.glass ? (focused ? "#30264ca6" : t.glass.input) : c.tag)
      .px(7).py(multiline ? 5 : 0).min_h(multiline ? 48 : 26).flex().items_center();
    const control = (multiline ? Textarea.new(state) : Input.new(state))
      .w_full().text_size(11.5).text_color(c.text).font_family(mono()).accessibility_label(label || tip || id);
    return v_flex().gap(3).flex_1().min_w(0)
      .when(Boolean(label), (e) => e.child(div().text_size(10.5).font_semibold().text_color(c.muted).child(label)))
      .child(box.child(control))
      .when(Boolean(hint), (e) => e.child(div().text_size(10).text_color(c.dim).child(hint)));
  }

  statusColor(status, t, c) {
    if (status === "Met" || status === "met" || status === "passed" || status === "Ready for approval" || status === "resolved") return c.tick;
    if (status === "Unmet" || status === "unmet" || status === "failed" || status === "Changes requested" || status === "blocker") return c.red;
    if (status === "Outdated" || status === "outdated") return LAMP;
    return c.muted;
  }

  evidenceRow(ev, run, c, t, idPrefix) {
    const label = ev.kind === "file" ? `${ev.ref} · Show diff` : ev.kind === "finding" ? `${ev.ref} · Show` : ev.ref;
    if (!ev.valid) return h_flex().id(idPrefix).h(22).px(5).items_center().rounded(4).text_size(10.5).text_color(c.red)
      .tooltip(ev.reason || "Rejected evidence").child(`${ev.ref}: ${ev.reason || "invalid"}`);
    return h_flex().id(idPrefix).h(22).px(5).items_center().rounded(4).border(1).border_color(c.edge).bg(c.tag)
      .role("button").accessibility_label(label).tooltip(ev.kind === "file" ? "Open the reviewed diff" : "Show this evidence")
      .text_size(10.5).text_color(c.text).cursor_pointer().hover((s) => s.bg(c.hover))
      .on_click((_e, cx) => {
        if (ev.kind === "file") this.openDiff(cx, ev.path);
        else if (ev.kind === "finding") this.selectFinding(ev.findingId, cx);
        else { this.selectedCheck = ev.checkId ?? null; if (ev.recordId) this.logOpen = ev.recordId; this.section = "checks"; cx.notify(); }
      })
      .child(label);
  }

  renderSuggestions(c, t) {
    const s = this.suggestion;
    if (!s) return null;
    const isAgent = s.kind === "agent";
    const provLine = (id, label, rows) => h_flex().id(id).gap(5).items_start()
      .child(div().w(64).flex_none().text_size(10).text_color(c.muted).child(label))
      .child(v_flex().gap(1).flex_1().min_w(0)
        .when(!rows.length, (e) => e.child(div().text_size(10).text_color(c.dim).child("none")))
        .children(rows.slice(0, 8).map((r) => div().text_size(10).text_color(c.muted).child(`${r.label}${r.detail ? ` · ${r.detail}` : ""}`))));
    const criteriaProv = (s.criteria ?? []).map((item, i) => {
      const p = item.provenance?.[0] ?? {};
      return { label: `C${i + 1} ${item.text.slice(0, 60)}`, detail: p.detail ? `${p.label || ""}${p.label ? ": " : ""}${p.detail}` : (p.label || "") };
    });
    const checksProv = (s.checks ?? []).map((item, i) => {
      const p = item.provenance?.[0] ?? {};
      return { label: `K${i + 1} ${item.name} | ${item.command}`, detail: p.detail ? `${p.label || ""}${p.label ? ": " : ""}${p.detail}` : (p.label || "") };
    });
    const scopeProv = [...(s.scopeProvenance ?? [])];
    if (!s.scope && s.scopeNote) scopeProv.push({ label: "Scope not prefilled", detail: s.scopeNote });
    if (!scopeProv.length) scopeProv.push({ label: "Scope", detail: "current scope fields kept" });
    const kept = s.kept ?? [];
    const sources = s.sources ?? [];
    const omissions = s.omissions ?? [];
    const skipped = s.skippedSessions ?? [];
    const warnings = [...(s.warnings ?? [])];
    if (skipped.length) warnings.push(`${skipped.length} session${skipped.length === 1 ? "" : "s"} skipped by exact-repository and task-relevance filters (${[...new Set(skipped.map((x) => x.reason))].join("; ")}).`);
    return this.card(v_flex().id("review-suggestions").flex_none(), t)
      .child(this.heading("review-suggestions-head", isAgent ? `AGENT SUGGESTIONS · ${s.provider?.name ?? "CLI"}` : "LOCAL SUGGESTIONS", c, null, "check"))
      .child(v_flex().p(8).gap(5)
        .child(div().id("review-suggestion-note").text_size(10.5).text_color(c.muted)
          .child(isAgent
            ? `Suggested by ${s.provider?.name ?? "agent"} through a restricted tool-free CLI: unverified and editable. No tools or commands ran, no tests were executed and no evidence was created.`
            : "Prefilled from local Git, docs, exact-repo project memory and a relevant visible session: editable, no provider was called, no tests ran and no evidence was created."))
        .when(kept.length > 0, (e) => e.child(div().text_size(10.5).text_color(LAMP).child(`Kept your edited field${kept.length === 1 ? "" : "s"}: ${kept.join(", ")}.`)))
        .child(provLine("review-suggestion-scope-provenance", "Scope", scopeProv))
        .child(provLine("review-suggestion-goal-provenance", "Goal", s.goalProvenance ?? []))
        .child(provLine("review-suggestion-criteria-provenance", "Criteria", criteriaProv))
        .child(provLine("review-suggestion-checks-provenance", "Checks", checksProv))
        .when(warnings.length > 0, (e) => e.child(v_flex().id("review-suggestion-warnings").gap(1)
          .children(warnings.map((w) => div().text_size(10).text_color(LAMP).child(w)))))
        .when(sources.length > 0, (e) => e.child(v_flex().id("review-suggestion-sources").gap(1)
          .child(div().text_size(10).font_semibold().text_color(c.muted).child("INCLUDED CONTEXT"))
          .children(sources.slice(0, 16).map((src) => div().text_size(10).text_color(c.dim)
            .child(`${src.kind} · ${src.label} · ${src.chars} chars${src.truncated ? " · truncated" : ""}${src.redactions ? ` · ${src.redactions} redacted line${src.redactions === 1 ? "" : "s"}` : ""}`)))))
        .when(omissions.length > 0, (e) => e.child(v_flex().id("review-suggestion-omissions").gap(1)
          .child(div().text_size(10).font_semibold().text_color(c.muted).child("OMITTED / MISSING"))
          .children(omissions.slice(0, 12).map((o) => div().text_size(10).text_color(c.dim).child(`${o.label || o.kind}: ${o.reason}`))))));
  }

  renderAgentAnalysis(cx, c, t) {
    const open = Boolean(this.agentOpen);
    const toggle = this.pill(c, t, "review-agent-toggle", open ? "Hide agent analysis" : "Optional: agent analysis", open,
      (cx) => { this.agentOpen = !this.agentOpen; cx.notify(); },
      { tip: open ? "Collapse optional agent analysis" : "Show optional agent analysis: preview and explicit consent are required before anything is sent" });
    const rows = [];
    if (!open) {
      rows.push(div().id("review-agent-collapsed").text_size(10.5).text_color(c.muted)
        .child("Optional: ask an installed restricted Claude Code or Pi CLI for editable suggestions. Nothing is sent without preview and explicit consent."));
      return this.card(v_flex().id("review-agent").flex_none(), t)
        .child(this.heading("review-agent-head", "OPTIONAL · AGENT ANALYSIS", c, null, "branch"))
        .child(v_flex().p(8).gap(5).child(h_flex().gap(5).items_center().flex_wrap().child(toggle)).children(rows));
    }
    const providers = this.agentProviders ?? [];
    const provider = providers.find((p) => p.key === this.agentProvider) ?? providers[0] ?? null;
    rows.push(div().text_size(10.5).text_color(c.muted)
      .child("Agent analysis reads the same bounded, redacted context and asks one installed restricted CLI for editable suggestion text. No tools are enabled and no commands run."));
    if (!this.agentAgentsLoaded && !providers.length) {
      rows.push(div().id("review-agent-checking").text_size(10.5).text_color(c.dim).child("Checking installed restricted CLIs…"));
    } else if (!providers.length) {
      rows.push(div().id("review-agent-none").text_size(10.5).text_color(c.dim)
        .child("No restricted tool-free CLI found. Install Claude Code or Pi, or use Suggest review locally. Codex read-only mode, Gemini and OpenCode keep tools and are not offered."));
    } else {
      rows.push(h_flex().id("review-agent-providers").gap(4).items_center().flex_wrap()
        .child(div().text_size(10.5).text_color(c.muted).child("Provider"))
        .children(providers.map((p) => this.pill(c, t, `review-agent-provider-${p.key}`, p.name, provider?.key === p.key,
          (cx) => this.selectAgentProvider(p.key, cx), { disabled: this.agentPreviewing || this.agentRunning, tip: p.note }))));
      if (provider) rows.push(div().text_size(10).text_color(c.dim).child(provider.note));
      rows.push(h_flex().gap(5).items_center().flex_wrap()
        .child(button(c, "review-agent-preview", this.agentPreviewing ? "Preparing preview…" : "Preview agent context",
          "Read the same local context and show exactly what could be sent. Nothing leaves this machine during preview.",
          (cx) => this.prepareAgentPreview(cx), { icon: icon("search"), enabled: Boolean(this.root) && !this.on && !this.agentPreviewing && !this.agentRunning }))
        .child(div().flex_1()));
      const preview = this.agentPreview;
      if (preview) {
        const stale = this.contextFormKey() !== preview.formKey;
        const bundle = preview.bundle;
        const prompt = this.agentPromptOpen ? bundle.prompt : `${bundle.prompt.slice(0, 4000)}${bundle.chars > 4000 ? "\n… (show the full preview to inspect the rest)" : ""}`;
        rows.push(this.card(v_flex().id("review-agent-preview-box").flex_none(), t)
          .child(this.heading("review-agent-preview-head", `PREVIEW FOR ${preview.provider.name.toUpperCase()}`, c, null, "check"))
          .child(v_flex().p(8).gap(5)
            .child(div().id("review-agent-preview-summary").text_size(10.5).text_color(c.text)
              .child(`${preview.provider.name} · ${bundle.chars} characters · ${bundle.sources.length} source${bundle.sources.length === 1 ? "" : "s"} · ${bundle.omissions.length} omission${bundle.omissions.length === 1 ? "" : "s"}`))
            .when(stale, (e) => e.child(div().id("review-agent-stale").text_size(10.5).text_color(LAMP)
              .child("Inputs, scope or edits changed since this preview. Prepare a new preview and consent again before sending anything.")))
            .child(div().text_size(10).text_color(c.dim).child("Nothing has been sent yet. This is the bounded, redacted context that would be sent:"))
            .children(bundle.sources.map((src, i) => div().id(`review-agent-source-${i}`).text_size(10).text_color(c.muted)
              .child(`${src.kind} · ${src.label} · ${src.chars} chars${src.truncated ? " · truncated" : ""}${src.redactions ? ` · ${src.redactions} redacted line${src.redactions === 1 ? "" : "s"}` : ""}${src.detail ? ` · ${src.detail}` : ""}`)))
            .when(bundle.omissions.length > 0, (e) => e.child(v_flex().id("review-agent-omissions").gap(1)
              .child(div().text_size(10).font_semibold().text_color(c.muted).child("OMITTED"))
              .children(bundle.omissions.map((o, i) => div().id(`review-agent-omission-${i}`).text_size(10).text_color(c.dim).child(`${o.label || o.kind}: ${o.reason}`)))))
            .child(h_flex().gap(5).items_center()
              .child(button(c, "review-agent-prompt-toggle", this.agentPromptOpen ? "Hide full prompt" : "Show full prompt",
                "Inspect the exact text the CLI would receive", (cx) => { this.agentPromptOpen = !this.agentPromptOpen; cx.notify(); }, { icon: icon("file-text") }))
              .child(div().text_size(10).text_color(c.dim).child(`${bundle.prompt.length} characters`)))
            .child(v_flex().id("review-agent-prompt").gap(2).p(6).rounded(6).bg(c.tag).border(1).border_color(c.rule)
              .child(div().font_family(mono()).text_size(10).text_color(c.text).child(prompt)))
            .child(div().text_size(10.5).text_color(c.muted)
              .child(`Sending uses ${preview.provider.name}'s configured account and quota and sends only the previewed text to its provider. It runs in an isolated empty folder with tools disabled; no repository command, hook or tool starts. Output is validated as editable suggestions only, never evidence or check results.`))
            .child(h_flex().gap(5).items_center().flex_wrap()
              .child(this.pill(c, t, "review-agent-consent", this.agentConsent ? "✓ Consent given for this preview" : `I consent: send this preview to ${preview.provider.name}`,
                this.agentConsent && !stale, (cx) => this.toggleAgentConsent(cx), { disabled: stale || this.agentRunning, tip: "Explicit consent is required before any provider call; nothing is sent without it" }))
              .child(button(c, "review-agent-run", this.agentRunning ? "Analyzing…" : `Run analysis with ${preview.provider.name}`,
                "Send only the previewed context to the restricted tool-free CLI",
                (cx) => this.runAgentAnalysis(cx), { icon: icon("check"), enabled: this.agentConsent && !stale && !this.agentRunning })))));
      }
    }
    if (this.agentPreviewing) rows.push(div().id("review-agent-preparing").text_size(10.5).text_color(c.dim).child("Preparing the local preview; nothing has been sent."));
    if (this.agentRunning) rows.push(div().id("review-agent-running").text_size(10.5).text_color(LAMP).child(`Analyzing with ${provider?.name ?? "the provider"} through the restricted tool-free CLI…`));
    if (this.agentNote) rows.push(div().id("review-agent-note").text_size(10.5).text_color(c.muted).child(this.agentNote));
    if (this.agentError) rows.push(div().id("review-agent-error").p(5).rounded(5).bg(alpha(c.red, "22")).text_size(10.5).text_color(c.red).child(this.agentError));
    return this.card(v_flex().id("review-agent").flex_none(), t)
      .child(this.heading("review-agent-head", "AGENT ANALYSIS (OPTIONAL · TOOL-FREE CLI)", c, null, "branch"))
      .child(v_flex().p(8).gap(5).child(h_flex().gap(5).items_center().flex_wrap().child(toggle)).children(rows));
  }

  // --- setup render -----------------------------------------------------------

  renderSetup(cx, c, t, wide) {
    const res = this.resolved && this.resolvedKey === this.scopeKey() ? this.resolved : null;
    const title = this.current ? `Edit task & scope · Run ${this.runCounter + 1}` : "Review task";
    const fieldRow = (label, id, state, tip = "") => this.inputBox(c, t, id, state, { label, tip });
    const step = (id, number, label) => h_flex().id(id).gap(6).items_center()
      .child(div().size(18).flex_none().flex().items_center().justify_center().rounded(9).bg(alpha(LAMP, "26")).text_size(10).font_bold().text_color(LAMP).child(number))
      .child(div().flex_1().min_w(0).text_size(11).font_semibold().text_color(c.muted).child(label));
    const modePill = (mode, label) => this.pill(c, t, `review-scope-${mode}`, label, this.scopeMode === mode, (cx) => this.setScopeMode(mode, cx),
      { tip: mode === "task" ? "Recorded start to finished revision; requires task ownership confirmation"
        : mode === "branch" ? "Merge base of the target and tip to tip; local refs only, never fetches"
          : "Explicit before and after revisions" });
    const scopeFields = [];
    if (this.scopeMode === "task") {
      scopeFields.push(h_flex().gap(6).items_end().flex_wrap()
        .child(fieldRow("Start revision", "review-start-ref", this.startState))
        .child(fieldRow("Finish revision", "review-finish-ref", this.finishState)));
      scopeFields.push(h_flex().gap(6).items_center().flex_wrap()
        .child(this.pill(c, t, "review-ownership", this.ownershipConfirmed ? "✓ These changes belong to this task" : "Confirm these changes belong to this task",
          this.ownershipConfirmed, (cx) => this.toggleOwnership(cx), { tip: "Git history alone cannot establish task authorship" })));
    } else if (this.scopeMode === "branch") {
      scopeFields.push(h_flex().gap(6).items_end().flex_wrap()
        .child(fieldRow("Target branch", "review-base-ref", this.baseState))
        .child(fieldRow("Tip revision", "review-tip-ref", this.tipState)));
      scopeFields.push(div().text_size(10).text_color(c.dim)
        .child(`Compares the merge base of target and tip to tip. Local refs only: the remote may be newer and is not fetched.${this.branches.length ? ` Local branches: ${this.branches.slice(0, 12).join(", ")}${this.branches.length > 12 ? `, +${this.branches.length - 12} more` : ""}` : ""}`));
    } else {
      scopeFields.push(h_flex().gap(6).items_end().flex_wrap()
        .child(fieldRow("Before revision", "review-before-ref", this.beforeState))
        .child(fieldRow("After revision", "review-after-ref", this.afterState)));
    }
    const setup = this.card(v_flex().id("review-setup").flex_none().mx(8).mt(8), t)
      .child(this.heading("review-setup-head", title.toUpperCase(), c, null, "check"))
      .child(v_flex().p(8).gap(10)
        .child(div().text_size(11).text_color(c.muted).child(`Pinned repository: ${this.root || this.cwd || "(none)"}${this.on ? ` on ${this.on}` : ""}`))
        .child(v_flex().id("review-step-scope").gap(6)
          .child(step("review-step-scope-head", "1", "Scope"))
          .child(h_flex().gap(4).items_center().flex_wrap().children([
            modePill("task", "Entire task"), modePill("branch", "Branch"), modePill("range", "Selected range"),
          ]))
          .children(scopeFields))
        .child(v_flex().id("review-step-task").gap(6)
          .child(step("review-step-task-head", "2", "Goal, criteria & checks"))
          .child(h_flex().gap(6).items_center().flex_wrap()
            .child(button(c, "review-suggest", this.suggesting ? "Reading repo…" : "Suggest review",
              "One click: read this repo's diff, docs, exact-repo project memory and a relevant visible session locally; prefill editable scope, goal, criteria and checks with provenance. No provider call and no command runs.",
              (cx) => this.suggestNow(cx), { icon: icon("search"), enabled: Boolean(this.root) && !this.on && !this.suggesting && !this.starting && !this.resolving }))
            .child(div().flex_1().min_w(120).text_size(10).text_color(c.dim).child("Local-only suggestion pass: reads Git, docs, exact-repo memory and a relevant visible session; no provider call and no tests run.")))
          .when(this.suggesting, (e) => e.child(div().id("review-suggesting").text_size(10.5).text_color(c.dim).child("Reading local Git, docs, exact-repo project memory and a recent relevant visible session…")))
          .when(Boolean(this.suggestNote), (e) => e.child(div().id("review-suggest-note").text_size(10.5).text_color(LAMP).child(this.suggestNote)))
          .when(Boolean(this.suggestionError), (e) => e.child(div().id("review-suggest-error").p(6).rounded(6).bg(alpha(c.red, "22")).text_size(11).text_color(c.red).child(this.suggestionError)))
          .when(Boolean(this.suggestion), (e) => e.child(this.renderSuggestions(c, t)))
          .child(this.inputBox(c, t, "review-goal-input", this.goalState, { multiline: true, label: "Original goal", tip: "Full request the report assesses against" }))
          .child(this.inputBox(c, t, "review-criteria-input", this.criteriaState, { multiline: true, label: "Acceptance criteria (one per line)", tip: "Agreed criteria; edit before starting" }))
          .child(this.inputBox(c, t, "review-checks-input", this.checksState, { multiline: true, label: "Required checks (one per line: Name | command)",
            hint: "Prefix optional: for optional checks. Checks run only when you press Run check; a reviewer claim is never a result." }))
          .when(this.checkParseErrors.length > 0, (e) => e.child(div().id("review-check-parse-error").text_size(11).text_color(c.red)
            .children(this.checkParseErrors.map((x) => div().child(x.message))))))
        .child(v_flex().id("review-step-start").gap(6)
          .child(step("review-step-start-head", "3", "Start"))
          .child(h_flex().gap(6).items_center().flex_wrap()
            .child(button(c, "review-start", this.starting ? "Starting…" : this.current ? (this.setupRetry ? "Start rerun" : "Start new run") : "Start review",
              "Resolve the scope automatically and start one review run pinned to this machine, worktree and revisions",
              (cx) => this.startReview(cx), { icon: icon("check"), enabled: !this.resolving && !this.starting }))
            .when(Boolean(this.current), (e) => e.child(button(c, "review-setup-cancel", "Cancel", "Keep the current report and discard this setup",
              (cx) => this.cancelSetup(cx), { icon: icon("x") })))
            .child(div().flex_1()))
          .when(Boolean(this.resolveError), (e) => e.child(div().id("review-resolve-error").p(6).rounded(6).bg(alpha(c.red, "22")).text_size(11).text_color(c.red).child(this.resolveError)))
          .when(Boolean(this.formError), (e) => e.child(div().id("review-form-error").p(6).rounded(6).bg(alpha(c.red, "22")).text_size(11).text_color(c.red).child(this.formError)))
          .when(Boolean(this.resolving || this.starting) && !this.resolveError && !this.formError, (e) => e.child(div().id("review-resolving").text_size(11).text_color(c.dim)
            .child("Resolving revisions and reading coverage…")))
          .when(Boolean(res), (e) => e.child(this.renderResolved(res, c, t))))
        .child(this.renderAgentAnalysis(cx, c, t))
        .child(v_flex().id("review-disclosures").gap(2)
          .child(div().text_size(10).text_color(c.dim).child("Human checklist by default: no background agent starts and no command runs until you press Run check. Closing Herdr discards drafts and the open-finding ledger."))
          .child(div().text_size(10).text_color(c.dim).child("Suggest review reads local Git, docs, exact-repo project memory and a relevant visible session excerpt; nothing leaves this machine."))
          .child(div().text_size(10).text_color(c.dim).child("Optional agent analysis sends only the previewed bounded context to a restricted tool-free CLI after your explicit consent; its output is never evidence."))));
    return setup;
  }

  renderResolved(res, c, t) {
    const rows = [];
    rows.push(h_flex().gap(6).items_center().flex_wrap()
      .child(div().id("review-resolved-range").font_semibold().child(`${short(res.compareBaseOid)} → ${short(res.tipOid)}`))
      .child(div().text_color(c.dim).tooltip(`${res.compareBaseOid} → ${res.tipOid}`).child(`(${res.files.length} changed path${res.files.length === 1 ? "" : "s"}${res.commits != null ? `, ${res.commits} commit${res.commits === 1 ? "" : "s"}` : ""})`)));
    if (res.mode === "branch" && res.targetTipOid && res.targetTipOid !== res.compareBaseOid)
      rows.push(div().id("review-resolved-target").text_size(11).text_color(LAMP)
        .child(`Target ${res.targetRef} is at ${short(res.targetTipOid)}; comparison starts at merge base ${short(res.compareBaseOid)}. Integration with ${short(res.targetTipOid)} remains untested.`));
    if (res.mode === "task" && !this.ownershipConfirmed)
      rows.push(div().text_size(11).text_color(LAMP).child("Confirm the changes belong to this task before starting."));
    if (res.exclusions.length) {
      rows.push(div().id("review-dirty").text_size(11).text_color(LAMP)
        .child(`${res.exclusions.length} local change${res.exclusions.length === 1 ? "" : "s"} present: ${res.exclusions.map((e) => `${e.mark} ${e.path} (${e.kind})`).join(", ")}`));
      rows.push(h_flex().gap(6).items_center().flex_wrap()
        .child(this.pill(c, t, "review-committed-only", this.committedOnly ? "✓ Committed range only" : "Committed range only (exclude local changes)",
          this.committedOnly, (cx) => this.toggleCommittedOnly(cx), { tip: "Label the report Committed range only; whole-task acceptance stays unavailable" }))
        .child(div().text_size(10.5).text_color(c.dim).child("Nothing is staged, stashed, reset, committed or merged.")));
    } else {
      rows.push(div().id("review-clean").text_size(11).text_color(c.tick).child("Worktree is clean."));
    }
    if (res.files.length === 0) rows.push(div().text_size(11).text_color(c.red).child("Empty comparison: no changed paths between these revisions."));
    if (res.gaps.length) rows.push(div().text_size(11).text_color(c.muted).tooltip(res.gaps.map((g) => g.message).join("\n"))
      .child(`Coverage gaps (${res.gaps.length}): ${res.gaps.slice(0, 3).map((g) => g.path || g.kind).join(", ")}${res.gaps.length > 3 ? "…" : ""}`));
    if (res.integrationUntested) rows.push(div().text_size(11).text_color(LAMP).child(`Comparison base is ${short(res.compareBaseOid)}; target tip ${short(res.targetTipOid)} is not included.`));
    return this.card(v_flex().id("review-resolved").gap(4).p(8).bg(c.tag), t).children(rows);
  }

  // --- report render ----------------------------------------------------------

  renderReport(cx, c, t, wide) {
    const run = this.current;
    const report = R.evaluateReport(run, this.records);
    this.lastReport = report;
    const sum = v_flex().id("review-summary").flex_none().gap(5).p(8).rounded(t.glass ? 13 : 8)
      .bg(t.glass ? t.glass.card : c.sheet).border(1).border_color(t.glass?.edge ?? c.edge);
    const title = String(run.task.goal || "").split("\n").find((l) => l.trim()) || "Untitled review";
    const verdictColor = this.statusColor(report.verdict, t, c);
    const verdictEl = h_flex().id("review-verdict").h(24).px(8).flex_none().items_center().rounded(6).bg(alpha(verdictColor, "26"))
      .border(1).border_color(alpha(verdictColor, "88")).text_size(11).font_bold().text_color(verdictColor).child(report.verdict);
    const accepted = Boolean(run.decision);
    const summary = sum
      .child(h_flex().gap(6).items_center().flex_wrap()
        .child(div().flex_1().min_w(120).text_size(13).font_semibold().truncate().tooltip(title).child(title))
        .child(verdictEl)
        .when(accepted, (e) => e.child(div().id("review-accepted-badge").text_size(10.5).font_semibold().text_color(c.tick).child("Accepted"))))
      .child(div().id("review-meta").text_size(10.5).text_color(c.dim).tooltip(`${this.root} · ${run.scope.baseRef} → ${run.scope.tipRef}`)
        .child(`${this.root.split("/").pop() || this.root} · ${run.scope.branch || "detached"} · ${short(run.scope.compareBaseOid)} → ${short(run.scope.tipOid)} · Run ${run.id}${run.previousRun ? ` · prev ${run.previousRun}` : ""}`))
      .child(h_flex().gap(4).items_start().child(div().flex_none().w(68).text_size(10.5).text_color(c.muted).child("Main risk"))
        .child(div().id("review-main-risk").flex_1().min_w(0).text_size(11.5).text_color(c.text).child(report.mainRisk)))
      .child(h_flex().gap(4).items_start().child(div().flex_none().w(68).text_size(10.5).text_color(c.muted).child("Next action"))
        .child(div().id("review-next-action").flex_1().min_w(0).text_size(11.5).text_color(c.text).child(report.nextAction)))
      .when(Boolean(run.outdated), (e) => e.child(div().id("review-outdated").p(5).rounded(5).bg(alpha(LAMP, "22")).text_size(10.5).text_color(LAMP)
        .child(`Outdated${report.historicalVerdict ? ` · previous verdict: ${report.historicalVerdict}` : ""} · ${run.outdated.reasons.join(" ")}`)))
      .child(h_flex().gap(5).items_center().flex_wrap()
        .child(button(c, "review-accept", accepted ? "Accepted" : "Accept review",
          report.canAccept ? "Record agreement with this current report. Never commits, merges, pushes or deploys." : accepted ? "This report is already accepted" : run.outdated ? "Outdated reports cannot be accepted" : "Only a current Ready for approval report can be accepted",
          (cx) => this.acceptReview(cx), { icon: icon("check"), enabled: report.canAccept }))
        .child(button(c, "review-edit-task", "Edit task & scope", "Change the goal, criteria, checks or comparison; changes mark this report outdated",
          (cx) => this.beginAgain(cx), { icon: icon("square-pen") }))
        .child(button(c, "review-again", "Review again", "Rerun against the original baseline and current tip in one click; blocked reruns open the prefilled setup with the reason",
          (cx) => this.reviewAgain(cx), { icon: icon("refresh") }))
        .child(div().flex_1()))
      .when(Boolean(run.decision), (e) => e.child(div().id("review-decision").text_size(10.5).text_color(c.tick)
        .child(`Accepted Run ${run.decision.runId} · ${new Date(run.decision.time).toLocaleString()} · ${run.decision.reason}. Git, Boss and Swarm state were not changed.`)))
      .when(Boolean(this.actionNote), (e) => e.child(div().id("review-action-note").text_size(10.5).text_color(c.muted).child(this.actionNote)))
      .child(div().text_size(10).text_color(c.dim)
        .child("Human checklist · no background agent starts · reports, drafts and the open-finding ledger stay in memory for this session; closing Herdr discards them."));

    const sectionDefs = [
      ["overview", "Overview", null],
      ["findings", `Findings (${report.findings.length})`, null],
      ["changes", `Changes (${run.files.length})`, null],
      ["checks", `Checks (${report.checks.length})`, null],
      ["feedback", "Feedback", null],
    ];
    const tabs = h_flex().id("review-sections").h(30).flex_none().gap(3).items_center().px(8).role("tab_list").accessibility_label("Review sections")
      .children(sectionDefs.map(([id, label]) => h_flex().id(`review-section-${id}`).h(26).px(7).gap(4).flex_none().items_center().rounded(t.glass ? 8 : 5)
        .role("tab").aria_selected(this.section === id).accessibility_label(label).tooltip(`${label} · press ${sectionDefs.findIndex((x) => x[0] === id) + 1}`)
        .text_size(10.5).font_semibold().text_color(this.section === id ? c.text : c.muted)
        .when(this.section === id, (e) => e.bg(t.glass ? t.glass.selected : c.pick).border(1).border_color(LAMP))
        .when(this.section !== id, (e) => e.hover((s) => s.bg(t.glass?.hover ?? c.hover)).cursor_pointer())
        .when(!!t.glass && this.section === id, (e) => t.glass.shine(e, `review-section-${id}`, 8))
        .on_click((_e, cx) => { this.section = id; cx.notify(); })
        .child(label)));

    let bodyContent;
    if (this.section === "overview") bodyContent = this.renderOverview(cx, report, c, t, wide);
    else if (this.section === "findings") bodyContent = this.renderFindings(cx, report, c, t, wide);
    else if (this.section === "changes") bodyContent = this.renderChanges(cx, run, c, t, wide);
    else if (this.section === "checks") bodyContent = this.renderChecks(cx, report, c, t, wide);
    else bodyContent = this.renderFeedback(cx, run, report, c, t, wide);

    return v_flex().id("review-body").flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8)
      .child(summary)
      .child(tabs)
      .child(v_flex().id("review-section-body").flex_none().gap(8).min_w(0).children(Array.isArray(bodyContent) ? bodyContent : [bodyContent]));
  }

  renderOverview(cx, report, c, t, wide) {
    const run = this.current;
    const out = [];
    const criteriaCard = this.card(v_flex().id("review-requirements").flex_none(), t)
      .child(this.heading("review-requirements-head", "REQUIREMENTS", c, report.criteria.length, "list"))
      .child(v_flex().p(6).gap(4)
        .children(report.criteria.map((cr) => {
          const label = cr.status === "met" ? "Met" : cr.status === "unmet" ? "Unmet" : cr.rawStatus !== "unknown" ? "Needs evidence" : "Unknown";
          const active = this.selectedCriterion === cr.id;
          return v_flex().id(`review-criterion-row-${cr.id}`).gap(3).p(5).rounded(6)
            .when(active, (e) => e.bg(t.glass ? t.glass.selected : c.pick).border(1).border_color(LAMP))
            .when(!active, (e) => e.hover((s) => s.bg(t.glass?.hover ?? c.hover)))
            .role("button").aria_selected(active).accessibility_label(`Edit criterion ${cr.id}: ${cr.text}`)
            .cursor_pointer().on_click((_e, cx) => this.selectCriterion(cr.id, cx))
            .child(h_flex().gap(6).items_center().flex_wrap()
              .child(div().flex_none().w(28).font_family(mono()).text_size(10.5).text_color(c.dim).child(cr.id))
              .child(div().flex_none().px(5).h(18).flex().items_center().rounded(4).bg(alpha(this.statusColor(label === "Needs evidence" ? "unknown" : cr.status, t, c), "22"))
                .text_size(10).font_semibold().text_color(this.statusColor(label === "Needs evidence" ? "unknown" : cr.status, t, c)).child(label))
              .child(div().flex_1().min_w(120).text_size(11.5).child(cr.text)))
            .when(cr.evidence.length > 0, (e) => e.child(h_flex().gap(4).items_center().flex_wrap().pl(34)
              .children(cr.evidence.map((ev, i) => this.evidenceRow(ev, run, c, t, `review-criterion-evidence-${cr.id}-${i}`)))))
            .when(cr.rationale, (e) => e.child(div().pl(34).text_size(10.5).text_color(c.muted).child(cr.rationale)))
            .when(cr.validationErrors.length > 0, (e) => e.child(div().pl(34).text_size(10.5).text_color(c.red).children(cr.validationErrors.map((x) => div().child(x)))));
        })));
    out.push(criteriaCard);

    const selected = report.criteria.find((cr) => cr.id === this.selectedCriterion) ?? report.criteria[0];
    if (selected) {
      const states = this.criterionStates.get(selected.id);
      if (states) {
        const entry = run.checklist.find((x) => x.id === selected.id);
        out.push(this.card(v_flex().id("review-criterion-detail").flex_none(), t)
          .child(this.heading("review-criterion-detail-head", `CHECKLIST · ${selected.id}`, c))
          .child(v_flex().p(8).gap(6)
            .child(div().text_size(11.5).text_color(c.text).child(selected.text))
            .child(h_flex().gap(4).items_center().flex_wrap()
              .child(div().text_size(10.5).text_color(c.muted).child("Status"))
              .child(this.pill(c, t, `review-criterion-${selected.id}-met`, "Met", entry?.status === "met", (cx) => this.setCriterionStatus(selected.id, "met", cx), { tip: "Requires valid supporting evidence" }))
              .child(this.pill(c, t, `review-criterion-${selected.id}-unmet`, "Unmet", entry?.status === "unmet", (cx) => this.setCriterionStatus(selected.id, "unmet", cx), { tip: "An established unmet requirement requests changes" }))
              .child(this.pill(c, t, `review-criterion-${selected.id}-unknown`, "Unknown", entry?.status === "unknown", (cx) => this.setCriterionStatus(selected.id, "unknown", cx), { tip: "Unassessed; keeps the report incomplete" })))
            .child(this.inputBox(c, t, `review-criterion-note-${selected.id}`, states.noteState, { label: "Rationale", tip: "Observation, inference or missing evidence" }))
            .child(this.inputBox(c, t, `review-criterion-evidence-${selected.id}`, states.evidenceState, { label: "Evidence links", hint: "Comma or newline separated: F1 (finding), file:path, check:K1, record:E1" }))
            .when(selected.validationErrors.length > 0, (e) => e.child(div().text_size(10.5).text_color(c.red).children(selected.validationErrors.map((x) => div().child(x)))))));
      }
    }

    const checksCard = this.card(v_flex().id("review-overview-checks").flex_none(), t)
      .child(this.heading("review-overview-checks-head", "CHECKS", c, report.checks.length, "check"))
      .child(v_flex().p(6).gap(3)
        .when(!report.checks.length, (e) => e.child(div().text_size(11).text_color(c.dim).child("No required checks were declared.")))
        .children(report.checks.map((ch) => h_flex().id(`review-overview-check-${ch.id}`).gap(6).items_center().cursor_pointer()
          .role("button").accessibility_label(`Show check ${ch.name}`).hover((s) => s.bg(c.hover))
          .on_click((_e, cx) => this.selectCheck(ch.id, cx))
          .child(div().w(9).h(9).flex_none().rounded(5).bg(this.statusColor(ch.status, t, c)))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(`${ch.name} · ${ch.status === "not-run" ? "Not run" : ch.message}`))
          .child(div().flex_none().text_size(10).text_color(c.dim).child(ch.label)))));
    out.push(checksCard);

    const groups = R.groupChangedFiles(run.files);
    const gaps = report.coverage.gaps ?? [];
    out.push(this.card(v_flex().id("review-overview-changes").flex_none(), t)
      .child(this.heading("review-overview-changes-head", "WHAT CHANGED", c, run.files.length, "diff"))
      .child(v_flex().p(6).gap(3)
        .when(!run.files.length, (e) => e.child(div().text_size(11).text_color(c.red).child("Empty comparison: no changed paths.")))
        .children(groups.map((grp) => h_flex().gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(grp.name))
          .child(div().flex_none().text_size(10.5).text_color(c.dim).child(`${grp.files.length} file${grp.files.length === 1 ? "" : "s"}`))))
        .when(gaps.length > 0, (e) => e.child(v_flex().id("review-overview-gaps").gap(2).pt(4)
          .child(div().text_size(10.5).font_semibold().text_color(LAMP).child(`Coverage gaps (${gaps.length})`))
          .children(gaps.map((g) => div().text_size(10.5).text_color(c.muted).child(`${g.path || g.kind}: ${g.message}`)))))));

    if (this.previous) out.push(this.renderPrevious(c, t));

    const groupsNote = this.card(v_flex().id("review-coverage-note").flex_none(), t)
      .child(v_flex().p(8).gap(3)
        .when(run.scope.committedOnly && (run.scope.exclusions ?? []).length > 0, (e) => e.child(div().id("review-exclusions").text_size(11).text_color(LAMP)
          .child(`Committed range only — excluded local changes: ${run.scope.exclusions.map((x) => `${x.mark} ${x.path} (${x.kind})`).join(", ")}. Whole-task acceptance is unavailable.`)))
        .when(run.historyRewrite, (e) => e.child(div().id("review-history-rewrite").text_size(11).text_color(LAMP)
          .child("History was rewritten since the previous run. The comparison was rebuilt; the since-previous shortcut is unavailable. The previous report is kept for reference.")))
        .when(run.scope.integrationUntested, (e) => e.child(div().id("review-integration").text_size(11).text_color(LAMP)
          .child(`Integration with target tip ${short(run.scope.targetTipOid)} remains untested.`)))
        .when(run.scope.mode === "task", (e) => e.child(div().text_size(10.5).text_color(c.muted).child("Task ownership was confirmed by you; Git history alone cannot establish authorship.")))
        .child(div().text_size(10).text_color(c.dim).child("Closing the session discards drafts, drafts of feedback and the open-finding ledger.")));
    out.push(groupsNote);
    return out;
  }

  renderPrevious(c, t) {
    const prev = this.previous;
    const prevReport = R.evaluateReport(prev, this.records);
    const delta = this.current?.previousDelta;
    const rewrite = Boolean(this.current?.historyRewrite);
    const rows = [
      h_flex().gap(6).items_center().flex_wrap()
        .child(div().font_semibold().child(`Previous run ${prev.id}`))
        .child(div().text_size(10.5).text_color(this.statusColor(prev.archivedVerdict ?? prevReport.verdict, t, c)).child(prev.outdated ? "Outdated" : prev.archivedVerdict ?? prevReport.verdict))
        .child(div().text_size(10.5).text_color(c.dim).child(`${short(prev.scope.compareBaseOid)} → ${short(prev.scope.tipOid)}`)),
      rewrite ? div().text_size(11).text_color(LAMP).child("History was rewritten; the shortcut is unavailable and the comparison was rebuilt.")
        : div().text_size(11).text_color(c.muted).child(delta ? (delta.files.length ? `${delta.files.length} path${delta.files.length === 1 ? "" : "s"} changed since the previous run: ${delta.files.slice(0, 6).map((f) => f.path).join(", ")}${delta.files.length > 6 ? "…" : ""}` : "No paths changed since the previous run.") : "Delta since the previous run could not be read."),
    ];
    return this.card(v_flex().id("review-previous").flex_none(), t)
      .child(this.heading("review-previous-head", "PREVIOUS RUN", c))
      .child(v_flex().p(8).gap(3).children(rows));
  }

  renderFindings(cx, report, c, t, wide) {
    const run = this.current;
    const filtered = report.findings.filter((f) => this.impactFilter === "all" || f.impact === this.impactFilter);
    const filterPill = (id, label) => this.pill(c, t, `review-filter-${id}`, label, this.impactFilter === id, (cx) => { this.impactFilter = id; cx.notify(); },
      { tip: `Show ${label.toLowerCase()} findings without hiding coverage gaps` });
    const list = v_flex().id("review-findings-list").flex_1().min_w(0).gap(4)
      .child(h_flex().gap(5).items_center().flex_wrap()
        .child(button(c, "review-add-finding", "Add finding", "Record a finding on the human checklist", (cx) => this.openNewFinding(cx), { icon: icon("plus") }))
        .child(filterPill("all", "All"))
        .child(filterPill("blocker", "Blocker"))
        .child(filterPill("major", "Major"))
        .child(filterPill("minor", "Minor"))
        .child(filterPill("suggestion", "Suggestion"))
        .child(div().flex_1()))
      .children(filtered.map((f) => {
        const active = this.selectedFinding === f.id;
        const color = this.statusColor(f.effectiveStatus === "open" ? f.impact : f.effectiveStatus, t, c);
        return h_flex().id(`review-finding-${f.id}`).gap(6).items_center().p(5).rounded(6)
          .role("button").aria_selected(active).accessibility_label(`Finding ${f.id} ${f.impact} ${f.effectiveStatus}`)
          .when(active, (e) => e.bg(t.glass ? t.glass.selected : c.pick).border(1).border_color(LAMP))
          .when(!active, (e) => e.hover((s) => s.bg(t.glass?.hover ?? c.hover)))
          .cursor_pointer().on_click((_e, cx) => this.selectFinding(f.id, cx))
          .child(div().w(28).flex_none().font_family(mono()).text_size(10.5).text_color(c.dim).child(f.id))
          .child(div().flex_none().px(5).h(18).flex().items_center().rounded(4).bg(alpha(color, "22")).text_size(10).font_semibold().text_color(color).child(f.impact))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(f.trigger || "(no trigger)"))
          .when(f.carried || f.carriedFrom, (e) => e.child(div().flex_none().text_size(9.5).text_color(LAMP).tooltip("Carried from a previous run").child(`from ${f.carriedFrom || "prev"}`)))
          .when((f.locations ?? []).some((l) => l.needsRecheck) || f.anchorNeedsRecheck, (e) => e.child(div().flex_none().text_size(9.5).text_color(LAMP).tooltip("Location anchor needs rechecking").child("recheck")))
          .when(f.effectiveStatus !== "open", (e) => e.child(div().flex_none().text_size(9.5).text_color(color).child(f.effectiveStatus)));
      }));
    if (!report.findings.length) list.child(div().p(6).text_size(11).text_color(c.dim).child("No findings yet. Add one from inspection, or mark criteria with evidence."));
    else if (!filtered.length) list.child(div().p(6).text_size(11).text_color(c.dim).child("No findings with this impact."));
    if (this.newFindingOpen) list.child(this.renderNewFinding(cx, c, t));
    const detail = this.selectedFinding ? this.renderFindingDetail(cx, report, c, t) : null;
    if (wide) return [h_flex().gap(8).items_start().items_stretch().min_w(0).flex_none().child(list).child(div().flex_1().min_w(0).when(Boolean(detail), (e) => e.child(detail)))];
    return [list, ...(detail ? [detail] : [])];
  }

  renderNewFinding(cx, c, t) {
    const impactPill = (impact, label) => this.pill(c, t, `review-new-impact-${impact}`, label, this.nfImpact === impact, (cx) => { this.nfImpact = impact; cx.notify(); },
      { tip: `Impact: ${label}` });
    const sidePill = (side, label) => this.pill(c, t, `review-new-side-${side}`, label, this.nfSide === side, (cx) => { this.nfSide = side; cx.notify(); }, { tip: `Location side: ${label}` });
    return this.card(v_flex().id("review-new-finding").flex_none(), t)
      .child(this.heading("review-new-finding-head", "NEW FINDING", c))
      .child(v_flex().p(8).gap(6)
        .child(h_flex().gap(4).items_center().flex_wrap().child(div().text_size(10.5).text_color(c.muted).child("Impact"))
          .child(impactPill("blocker", "Blocker")).child(impactPill("major", "Major")).child(impactPill("minor", "Minor")).child(impactPill("suggestion", "Suggestion")))
        .child(this.inputBox(c, t, "review-new-trigger", this.nfTriggerState, { label: "Trigger" }))
        .child(this.inputBox(c, t, "review-new-expected", this.nfExpectedState, { label: "Expected behavior" }))
        .child(this.inputBox(c, t, "review-new-observed", this.nfObservedState, { label: "Observed behavior" }))
        .child(this.inputBox(c, t, "review-new-check", this.nfSuggestedState, { label: "Check to rerun after a fix" }))
        .child(this.inputBox(c, t, "review-new-path", this.nfPathState, { label: "Location path (optional)", hint: "A changed path; leave empty for missing behavior with evidence only" }))
        .child(h_flex().gap(4).items_center().flex_wrap().child(div().text_size(10.5).text_color(c.muted).child("Side"))
          .child(sidePill("new", "New side")).child(sidePill("old", "Old side"))
          .child(this.inputBox(c, t, "review-new-lines", this.nfLinesState, { label: "Lines", tip: "Line or start-end, verified against the revision" })))
        .child(this.inputBox(c, t, "review-new-evidence", this.nfEvidenceState, { label: "Evidence links", hint: "file:path, check:K1, record:E1" }))
        .when(Boolean(this.findingError), (e) => e.child(div().id("review-new-error").text_size(11).text_color(c.red).child(this.findingError)))
        .child(h_flex().gap(5).items_center().flex_wrap()
          .child(button(c, "review-save-finding", this.savingFinding ? "Saving…" : "Save finding", "Add this finding to the report and ledger",
            (cx) => this.saveFinding(cx), { icon: icon("check"), enabled: !this.savingFinding }))
          .child(button(c, "review-cancel-finding", "Cancel", "Discard this finding draft", (cx) => { this.newFindingOpen = false; this.findingError = null; cx.notify(); }, { icon: icon("x") }))
          .child(div().flex_1())));
  }

  renderFindingDetail(cx, report, c, t) {
    const f = report.findings.find((x) => x.id === this.selectedFinding);
    if (!f) return div();
    const states = this.findingDetailStates.get(f.id) ?? {};
    const rows = [
      h_flex().gap(6).items_center().flex_wrap()
        .child(div().font_family(mono()).font_semibold().child(f.id))
        .child(div().px(5).h(18).flex().items_center().rounded(4).bg(c.tag).text_size(10).child(f.impact))
        .child(div().px(5).h(18).flex().items_center().rounded(4).bg(alpha(this.statusColor(f.effectiveStatus, t, c), "22")).text_size(10).font_semibold().text_color(this.statusColor(f.effectiveStatus, t, c)).child(f.effectiveStatus))
        .when(f.carriedFrom, (e) => e.child(div().text_size(10).text_color(LAMP).child(`carried from ${f.carriedFrom}`))),
      this.detailLine("Trigger", f.trigger || "(not stated)", c),
      this.detailLine("Expected", f.expected || "(not stated)", c),
      this.detailLine("Observed", f.observed || "(not stated)", c),
      this.detailLine("Check to rerun", f.suggestedCheck || "(not stated)", c),
      this.detailLine("Evidence", (f.evidenceValid ?? []).map((x) => x.ref).join(", ") || "(none)", c),
    ];
    if ((f.locations ?? []).length) {
      rows.push(div().text_size(10.5).font_semibold().text_color(c.muted).child("LOCATIONS"));
      f.locations.forEach((loc, i) => {
        rows.push(h_flex().id(`review-location-${f.id}-${i}`).gap(5).items_center().flex_wrap().p(4).rounded(5)
          .role("button").accessibility_label(`Open reviewed diff for ${loc.path}`).tooltip("Open the exact reviewed revision at this location")
          .cursor_pointer().hover((s) => s.bg(c.hover))
          .on_click((_e, cx) => this.openDiff(cx, loc.path, loc.start != null ? { start: loc.start, end: loc.end, side: loc.side } : null))
          .child(div().font_family(mono()).text_size(10.5).child(`${loc.path}${loc.start != null ? `:${loc.start}${loc.end !== loc.start ? `-${loc.end}` : ""}` : ""} (${loc.side} side, ${short(loc.revision)})`))
          .child(div().text_size(10).text_color(c.dim).child("Show diff"))
          .when(loc.needsRecheck, (e) => e.child(div().text_size(10).text_color(LAMP).child(`recheck: ${loc.anchorReason || "line moved or changed"}`)))
          .when(Boolean(loc.excerpt), (e) => e.child(div().w_full().text_size(10).text_color(c.muted).font_family(mono()).child(loc.excerpt))));
      });
    }
    if (f.anchorNeedsRecheck || (f.locations ?? []).some((l) => l.needsRecheck))
      rows.push(div().id("review-anchor-warning").p(5).rounded(5).bg(alpha(LAMP, "22")).text_size(10.5).text_color(LAMP)
        .child(`Location needs rechecking: ${f.anchorReason || (f.locations ?? []).find((l) => l.needsRecheck)?.anchorReason || "the file changed since the review"}. Feedback warns about this; it does not attach silently to new code.`));
    if (f.status === "open") {
      rows.push(div().text_size(10.5).font_semibold().text_color(c.muted).child("RESOLVE OR DISMISS"));
      rows.push(this.inputBox(c, t, `review-resolution-evidence-${f.id}`, states.resolutionEvidenceState ?? this.field(cx, InputState, { placeholder: "Resolution evidence" }),
        { label: "Resolution evidence", hint: "Required to resolve: file:path, check:K1, record:E1" }));
      rows.push(button(c, `review-resolve-finding-${f.id}`, "Mark resolved", "Resolve only with supporting evidence", (cx) => this.resolveFinding(cx, f.id), { icon: icon("check") }));
      rows.push(this.inputBox(c, t, `review-dismiss-reason-${f.id}`, states.dismissReasonState ?? this.field(cx, InputState, { placeholder: "Dismissal reason" }),
        { label: "Dismissal reason", hint: "Separate from resolution; keeps the finding visible with its reason" }));
      rows.push(button(c, `review-dismiss-finding-${f.id}`, "Dismiss", "Dismiss with a reason; keeps it visible across reruns", (cx) => this.dismissFinding(cx, f.id), { icon: icon("x"), tone: c.red }));
    } else {
      if (f.resolution?.evidence?.length) rows.push(this.detailLine("Resolution evidence", f.resolution.evidence.join(", "), c));
      if (f.dismissalReason) rows.push(this.detailLine("Dismissal reason", f.dismissalReason, c));
      rows.push(button(c, `review-reopen-finding-${f.id}`, "Reopen", "Move this finding back to open", (cx) => this.reopenFinding(cx, f.id), { icon: icon("refresh") }));
    }
    if (this.findingError) rows.push(div().id("review-finding-error").text_size(11).text_color(c.red).child(this.findingError));
    return this.card(v_flex().id("review-finding-detail").flex_1().min_w(0), t)
      .child(this.heading("review-finding-detail-head", `FINDING ${f.id}`, c))
      .child(v_flex().p(8).gap(5).children(rows));
  }

  detailLine(label, value, c) {
    return h_flex().gap(5).items_start().child(div().w(84).flex_none().text_size(10.5).text_color(c.muted).child(label))
      .child(div().flex_1().min_w(0).text_size(11.5).text_color(c.text).child(value));
  }

  renderChanges(cx, run, c, t, wide) {
    const groups = R.groupChangedFiles(run.files);
    const gaps = run.gaps ?? [];
    const fileRow = (f) => {
      const active = this.selectedFile === f.path;
      const coverage = f.coverage && f.coverage !== "ok" ? f.coverage : null;
      return h_flex().id(`review-file-${f.path}`).gap(5).items_center().p(4).rounded(5)
        .role("button").aria_selected(active).accessibility_label(`Show reviewed diff for ${f.path}`)
        .tooltip(`${f.path} · reviewed revision ${short(run.scope.compareBaseOid)} → ${short(run.scope.tipOid)}`)
        .when(active, (e) => e.bg(t.glass ? t.glass.selected : c.pick).border(1).border_color(LAMP))
        .when(!active, (e) => e.hover((s) => s.bg(t.glass?.hover ?? c.hover)))
        .cursor_pointer().on_click((_e, cx) => this.openDiff(cx, f.path))
        .child(div().w(14).flex_none().font_bold().text_size(10.5).text_color(f.mark === "D" ? c.red : f.mark === "A" ? c.tick : LAMP).child(f.mark))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(f.oldPath ? `${f.oldPath} → ${f.path}` : f.path))
        .when(f.modeChange, (e) => e.child(div().flex_none().text_size(9.5).text_color(c.muted).child(`${f.oldMode}→${f.newMode}`)))
        .when(Boolean(coverage), (e) => e.child(div().flex_none().px(4).rounded(3).bg(alpha(LAMP, "22")).text_size(9.5).text_color(LAMP).child(coverage)))
        .child(div().flex_none().text_size(10).text_color(c.tick).child(`+${f.add ?? 0}`))
        .child(div().flex_none().text_size(10).text_color(c.red).child(`−${f.del ?? 0}`))
        .child(div().flex_none().text_size(10).text_color(c.dim).child("Show diff"));
    };
    const listRows = [
      h_flex().gap(4).items_center().flex_wrap()
        .child(this.pill(c, t, "review-changes-group", "By behavior", this.groupBy === "behavior", (cx) => { this.groupBy = "behavior"; cx.notify(); }, { tip: "Group changed paths by folder or area" }))
        .child(this.pill(c, t, "review-changes-flat", "Flat list", this.groupBy === "flat", (cx) => { this.groupBy = "flat"; cx.notify(); }, { tip: "Every changed path once, for coverage checking" }))
        .child(div().flex_1().text_right().text_size(10).text_color(c.dim).child(`${run.files.length} path${run.files.length === 1 ? "" : "s"} · counted once`)),
    ];
    if (this.groupBy === "flat") listRows.push(...run.files.map(fileRow));
    else for (const grp of groups) {
      listRows.push(h_flex().gap(5).items_center().pt(3)
        .child(div().flex_1().min_w(0).truncate().text_size(11).font_semibold().text_color(c.muted).child(grp.name))
        .child(div().text_size(10).text_color(c.dim).child(String(grp.files.length))));
      listRows.push(...grp.files.map(fileRow));
    }
    if (!run.files.length) listRows.push(div().text_size(11).text_color(c.red).child("Empty comparison: no changed paths. Check the scope."));
    const list = this.card(v_flex().id("review-changes-list").flex_1().min_w(0), t)
      .child(this.heading("review-changes-list-head", "CHANGED PATHS", c, run.files.length, "diff"))
      .child(v_flex().p(6).gap(2).children(listRows));

    const detailRows = [];
    const selected = run.files.find((f) => f.path === this.selectedFile);
    if (selected) {
      detailRows.push(h_flex().gap(5).items_center().flex_wrap()
        .child(div().font_family(mono()).text_size(11).child(selected.path))
        .child(div().text_size(10.5).text_color(c.dim).child(`+${selected.add ?? 0} −${selected.del ?? 0}`)));
      if (selected.oldPath) detailRows.push(this.detailLine("Renamed from", selected.oldPath, c));
      if (selected.modeChange) detailRows.push(this.detailLine("Mode", `${selected.oldMode} → ${selected.newMode}`, c));
      if (selected.submodule) detailRows.push(this.detailLine("Submodule", "Submodule commit changed", c));
      if (selected.binary) detailRows.push(this.detailLine("Binary", "No text diff can be inspected; follow up manually", c));
      if (selected.unreadable) detailRows.push(this.detailLine("Unreadable", selected.unreadable, c));
      detailRows.push(button(c, "review-file-open", "Show reviewed diff", "Open the exact reviewed endpoints, read-only, in the diff tab",
        (cx) => this.openDiff(cx, selected.path), { icon: icon("diff") }));
    } else detailRows.push(div().text_size(11).text_color(c.dim).child("Select a changed path to jump to its read-only reviewed diff."));
    detailRows.push(div().text_size(10.5).font_semibold().text_color(c.muted).child("COVERAGE"));
    if (!gaps.length && run.files.length) detailRows.push(div().text_size(11).text_color(c.tick).child("All changed paths have inspectable patches."));
    for (const g of gaps) detailRows.push(v_flex().id(`review-gap-${g.kind}-${g.path || ""}`).gap(1).p(4).rounded(5).bg(alpha(LAMP, "16"))
      .child(div().text_size(10.5).text_color(LAMP).child(`${g.path || g.kind}: ${g.message}`))
      .when(Boolean(g.followUp), (e) => e.child(div().text_size(10).text_color(c.muted).child(g.followUp))));
    const detail = this.card(v_flex().id("review-changes-detail").flex_1().min_w(0), t)
      .child(this.heading("review-changes-detail-head", "FILE & COVERAGE", c))
      .child(v_flex().p(8).gap(5).children(detailRows));
    if (wide) return [h_flex().gap(8).items_start().items_stretch().min_w(0).flex_none().child(list).child(detail)];
    return [list, detail];
  }

  renderChecks(cx, report, c, t, wide) {
    const run = this.current;
    const rows = [];
    for (const ch of report.checks) {
      const record = ch.record;
      const running = this.runningCheck === ch.id;
      const note = this.checkNote?.checkId === ch.id ? this.checkNote.text : null;
      const color = this.statusColor(ch.status, t, c);
      const card = v_flex().id(`review-check-${ch.id}`).gap(4).p(6).rounded(6).bg(t.glass ? t.glass.card : c.sheet).border(1).border_color(t.glass?.edge ?? c.edge)
        .child(h_flex().gap(5).items_center().flex_wrap()
          .child(div().w(28).flex_none().font_family(mono()).text_size(10.5).text_color(c.dim).child(ch.id))
          .child(div().flex_1().min_w(100).text_size(11.5).font_semibold().child(ch.name))
          .child(div().flex_none().px(5).h(18).flex().items_center().rounded(4).bg(c.tag).text_size(9.5).text_color(c.muted).child(ch.label))
          .child(div().flex_none().px(5).h(18).flex().items_center().rounded(4).bg(alpha(color, "22")).text_size(10).font_semibold().text_color(color).child(ch.message)))
        .child(div().font_family(mono()).text_size(10.5).text_color(c.muted).child(`$ ${ch.command || "(no command)"}`))
        .when(Boolean(record), (e) => e.child(div().text_size(10).text_color(c.dim)
          .child(`${record.id} · Files execution record · ${short(record.revision)} · ${new Date(record.startedAt).toLocaleTimeString()}${record.cleanAfter === false ? " · worktree changed during check" : ""}${record.logTruncated ? " · log truncated" : ""}`)))
        .when(Boolean(note), (e) => e.child(div().text_size(10.5).text_color(LAMP).child(note)))
        .when(ch.history.length > 1 || ch.history.some((h) => !h.binding.valid), (e) => e.child(v_flex().id(`review-check-history-${ch.id}`).gap(2)
          .children(ch.history.map(({ record: r, binding }) => h_flex().id(`review-check-history-${ch.id}-${r.id}`).gap(4).items_center().flex_wrap()
            .child(div().flex_none().font_family(mono()).text_size(10).text_color(binding.valid ? c.muted : LAMP).child(r.id))
            .child(div().flex_none().text_size(10).text_color(binding.valid ? c.muted : LAMP).child(`${r.result} · ${short(r.revision)}${binding.valid ? "" : ` · ${binding.status}: ${binding.reason}`}`))
            .child(h_flex().id(`review-record-log-${r.id}`).h(20).px(5).items_center().rounded(4).border(1).border_color(c.edge)
              .role("button").accessibility_label(`View log ${r.id}`).cursor_pointer().text_size(10).text_color(c.text)
              .on_click((_e, cx) => this.toggleLog(r.id, cx)).child("View log"))))))
        .child(h_flex().gap(5).items_center().flex_wrap()
          .child(button(c, `review-check-run-${ch.id}`, running ? "Running…" : "Run check",
            ch.status === "not-run" ? `Run the required check command in the clean pinned worktree at ${short(run.scope.tipOid)}` : `Run ${ch.name} again on the pinned revision`,
            (cx) => this.runCheck(cx, ch.id), { icon: icon("check"), enabled: !running && !run.outdated && Boolean(String(ch.command ?? "").trim()) }))
          .when(Boolean(record), (e) => e.child(button(c, `review-check-log-${ch.id}`, this.logOpen === record.id ? "Hide log" : "View log",
            `Show the recorded output of ${record.id}`, (cx) => this.toggleLog(record.id, cx), { icon: icon("file-text") })))
          .child(div().flex_1()));
      if (record && this.logOpen === record.id) {
        card.child(v_flex().id(`review-check-log-${record.id}`).gap(2).p(5).rounded(5).bg(c.tag).border(1).border_color(c.rule)
          .child(div().text_size(10).text_color(c.muted).child(`${record.id} · ${record.source} · machine ${record.machine ?? "local"} · worktree ${record.worktree} · revision ${short(record.revision)} · ${R.previewResult(record)}`))
          .child(div().font_family(mono()).text_size(10.5).text_color(c.text).child(record.log || "(no output)"))
          .when(record.logTruncated, (e) => e.child(div().text_size(10).text_color(LAMP).child(`Log truncated at ${R.MAX_LOG_CHARS} characters.`))));
      }
      rows.push(card);
    }
    if (!report.checks.length) rows.push(div().text_size(11).text_color(c.dim).child("No required checks declared. Add checks in Edit task & scope before starting a run if you need evidence from commands."));
    return [this.card(v_flex().id("review-checks").flex_none(), t)
      .child(this.heading("review-checks-head", "CHECKS", c, report.checks.length, "check"))
      .child(v_flex().p(6).gap(5)
        .children(rows)
        .child(div().text_size(10).text_color(c.dim)
          .child("Only revision-bound Files execution records satisfy a required check. Reviewer or human claims, pasted logs and logs from another revision or with uncommitted edits never count. Checks run only when you press Run check.")))];
  }

  renderFeedback(cx, run, report, c, t, wide) {
    const list = v_flex().id("review-feedback-list").flex_none().gap(3)
      .children(report.findings.map((f) => {
        const on = this.draftSelection.has(f.id);
        return h_flex().id(`review-feedback-${f.id}`).gap(5).items_center().p(4).rounded(5)
          .role("checkbox").aria_selected(on).accessibility_label(`Include finding ${f.id} in feedback`)
          .cursor_pointer().hover((s) => s.bg(c.hover))
          .on_click((_e, cx) => this.toggleDraftFinding(f.id, cx))
          .child(div().size(13).flex_none().rounded(3).border(1).border_color(on ? LAMP : c.edge).bg(on ? alpha(LAMP, "44") : c.tag)
            .when(on, (e) => e.child(div().size(7).rounded(2).bg(LAMP))))
          .child(div().w(28).flex_none().font_family(mono()).text_size(10.5).text_color(c.dim).child(f.id))
          .child(div().flex_none().text_size(10).text_color(c.muted).child(f.impact))
          .child(div().flex_1().min_w(0).truncate().text_size(11).child(f.trigger || "(no trigger)"))
          .when(f.effectiveStatus !== "open", (e) => e.child(div().flex_none().text_size(9.5).text_color(c.dim).child(f.effectiveStatus)));
      }));
    const selected = [...this.draftSelection];
    const draft = R.buildFeedbackDraft(run, selected, { recipient: this.recipientState.value().trim() });
    const preview = v_flex().id("review-feedback-preview").gap(2).p(6).rounded(6).bg(c.tag).border(1).border_color(c.rule)
      .child(draft ? div().font_family(mono()).text_size(10.5).text_color(c.text).child(draft)
        : div().text_size(11).text_color(c.dim).child("Select findings to preview the exact feedback draft."));
    const body = [
      this.card(v_flex().id("review-feedback").flex_none(), t)
        .child(this.heading("review-feedback-head", "FEEDBACK DRAFT", c, selected.length, "copy"))
        .child(v_flex().p(8).gap(6)
          .child(this.inputBox(c, t, "review-recipient", this.recipientState, { label: "Recipient (optional, for the draft only)" }))
          .child(div().text_size(10.5).text_color(c.muted).child(`Worktree: ${run.scope.worktree}${run.scope.machine ? ` on ${run.scope.machine}` : ""}. Feedback groups by worktree and recipient, then file and line.`))
          .when(!report.findings.length, (e) => e.child(div().text_size(11).text_color(c.dim).child("No findings to include.")))
          .child(list)
          .child(div().text_size(10.5).text_color(c.muted).child("Preview exact text"))
          .child(preview)
          .child(h_flex().gap(5).items_center().flex_wrap()
            .child(button(c, "review-copy-draft", "Copy draft", "Copy the preview to the clipboard. Nothing is sent to a terminal, agent, PR or review service.",
              (cx) => this.copyDraft(cx), { icon: icon("copy"), enabled: Boolean(draft) }))
            .when(Boolean(this.copiedDraft), (e) => e.child(div().id("review-copied").text_size(10.5).text_color(c.tick).child("Copied to clipboard")))
            .child(div().flex_1()))
          .child(div().text_size(10).text_color(c.dim)
            .child("Copy only in this version: nothing is sent and no terminal keystroke is made. Drafts are kept in memory; closing Herdr discards them."))),
      this.card(v_flex().id("review-session-note").flex_none(), t)
        .child(v_flex().p(8).gap(3)
          .child(div().text_size(10.5).font_semibold().text_color(c.muted).child("SESSION MEMORY"))
          .child(div().text_size(10.5).text_color(c.dim).child("The current run and its predecessor, drafts and the open-finding ledger are kept in memory for this Herdr session. Closing the session discards them. Open findings and dismissal reasons carry forward across reruns; a later report omitting a finding never closes it."))),
    ];
    return body;
  }

  // --- root render -------------------------------------------------------------

  render(cx) {
    this.open(cx);
    if (!this.showSetup) this.considerFreshness(cx);
    const { t, c } = this.colors();
    const panelWidth = this.panel?.panelWidth ?? 400;
    const wide = panelWidth >= 620;
    const root = v_flex().id("office-review").size_full().min_h(0).text_color(c.text).text_size(12)
      .bg(props()?.aurora === true ? "#00000000" : c.tag)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.onKey(e, cx));
    const head = h_flex().id("review-header").h(34).flex_none().px(8).gap(6).items_center().border_b(1).border_color(c.rule).bg(c.tab)
      .child(button(c, "review-back", "← Back", "Back to previous tab", (cx) => this.back(cx), {}))
      .child(svg(icon("check")).size(14).flex_none().text_color(LAMP))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().child("Review"))
      .when(Boolean(this.root), (e) => e.child(div().flex_none().text_size(10.5).text_color(c.dim).tooltip(`${this.root}${this.on ? ` on ${this.on}` : ""}`).child(this.root.split("/").pop() || this.root)));
    if (this.returnFocus && Date.now() - this.diffOpenedAt > 250) {
      this.returnFocus = false;
      this.handle?.focus?.();
    }
    if (this.repoError) return root.child(head).child(div().id("review-repo-error").p(12).text_size(11.5).text_color(c.red).child(this.repoError));
    if (!this.ready && !this.root) return root.child(head).child(div().id("review-loading").p(12).text_size(11.5).text_color(c.dim).child("Finding the repository…"));
    if (this.showSetup || !this.current) {
      return root.child(head).child(v_flex().id("review-scroll").flex_1().min_h(0).overflow_y_scrollbar().gap(8).pb(10)
        .child(this.renderSetup(cx, c, t, wide)));
    }
    return root.child(this.renderReport(cx, c, t, wide));
  }
}

function spaceId(view) {
  const active = spaces().find((s) => s.active)?.id;
  if (active) { view.spaceId = active; return active; }
  return view.spaceId;
}
