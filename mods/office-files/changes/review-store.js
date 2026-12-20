// One record per local Space, worktree and branch. Only an explicit opt-in
// creates a record. A missing record means this target stays in memory.
import { validateOcrReport } from "./review-ocr-report.js";
import { byteLength, createState, validateState } from "./review-model.js";

const slot = key => "office.review.history." + key;
const MAX_BYTES = 256 * 1024;
const tooLarge = "Local history is limited to 20 runs and 256 KiB. Turn off remembering to continue in memory or clear history.";

function checkOcrHistory(reports) {
  if (reports === undefined) return;
  if (!Array.isArray(reports) || reports.length > 12 ||
      new Set(reports.map(r => r?.id)).size !== reports.length ||
      byteLength(JSON.stringify(reports)) > 512 * 1024)
    throw new Error("OCR history is limited to 12 reports and 512 KiB per target.");
  if (!reports.every(validateOcrReport)) throw new Error("Invalid saved OCR report.");
}

function checkOcrMarks(state) {
  const marks = state.ocrMarks;
  if (marks === undefined) return;
  if (!marks || typeof marks !== "object" || Array.isArray(marks))
    throw new Error("Invalid saved OCR marks.");
  const reports = new Map((state.ocr ?? []).map(r => [r.id, r]));
  for (const [id, entries] of Object.entries(marks)) {
    const report = reports.get(id);
    if (!report || !entries || typeof entries !== "object" || Array.isArray(entries) ||
        !Object.entries(entries).every(([n, status]) => /^(0|[1-9][0-9]*)$/.test(n) &&
          Number(n) < report.findings.length && ["handled", "ignored"].includes(status)))
      throw new Error("Invalid saved OCR marks.");
  }
}

export class ReviewStore {
  constructor(storage = localStorage) {
    this.storage = storage;
    this.entries = new Map();
    this.saved = new Map();
    this.unreadable = new Set();
  }

  get(key) {
    if (this.entries.has(key)) return this.entries.get(key);
    const entry = { state: createState(), remember: false, warning: "" };
    try {
      const raw = this.storage.getItem(slot(key)) ?? null;
      // Even corrupt data needs a snapshot so Clear cannot erase a newer copy.
      this.saved.set(key, raw);
      if (raw !== null) {
        if (byteLength(raw) > MAX_BYTES) throw new Error(tooLarge);
        const state = JSON.parse(raw);
        validateState(state);
        checkOcrHistory(state.ocr);
        checkOcrMarks(state);
        if (state.runs.length > 20) throw new Error(tooLarge);
        entry.state = state;
        entry.remember = true;
      }
    } catch {
      this.unreadable.add(key);
      entry.warning = "Could not read saved review history. Using memory only. Clear history to discard the unreadable copy.";
    }
    this.entries.set(key, entry);
    return entry;
  }

  // Check before dispatch as well as at save time. Never silently prune runs.
  check(key, state, remember = this.get(key).remember) {
    validateState(state);
    checkOcrHistory(state.ocr);
    checkOcrMarks(state);
    if (!remember) return;
    const raw = JSON.stringify(state);
    if (state.runs.length > 20 || byteLength(raw) > MAX_BYTES) throw new Error(tooLarge);
    return raw;
  }

  save(key, state) {
    const entry = this.get(key);
    const raw = this.check(key, state);
    entry.state = state;
    if (entry.remember) this.persist(key, entry, raw);
    return entry;
  }

  remember(key, enabled) {
    const entry = this.get(key);
    if (enabled) this.persist(key, entry, this.check(key, entry.state, true));
    else if (entry.remember) this.remove(key, entry);
    return entry;
  }

  unchanged(key, entry) {
    if ((this.storage.getItem(slot(key)) ?? null) === this.saved.get(key)) return true;
    entry.warning = "Saved history changed elsewhere. Latest edits are in memory only. Reopen the panel to read the saved copy.";
    return false;
  }

  persist(key, entry, raw) {
    try {
      // A different panel may have saved or cleared this history meanwhile.
      if (this.unreadable.has(key) || !this.unchanged(key, entry)) return;
      this.storage.setItem(slot(key), raw);
      this.saved.set(key, raw);
      entry.remember = true;
      entry.warning = "";
    } catch {
      entry.warning = "Could not save review history. Latest edits are in memory only.";
    }
  }

  remove(key, entry) {
    try {
      if (!this.saved.has(key)) {
        // A prior read failed before we could learn what the user would erase.
        this.saved.set(key, this.storage.getItem(slot(key)) ?? null);
        entry.warning = "Storage is accessible again. History was kept. Confirm Erase history again to discard it.";
        return false;
      }
      if (!this.unchanged(key, entry)) return false;
      if (this.saved.get(key) !== null) this.storage.removeItem(slot(key));
      this.saved.set(key, null);
      this.unreadable.delete(key);
      entry.remember = false;
      entry.warning = "";
      return true;
    } catch {
      entry.warning = "Could not remove saved review history. History was kept. Try again.";
      return false;
    }
  }

  clear(key) {
    const entry = this.get(key);
    if (this.remove(key, entry)) entry.state = createState();
    return entry;
  }
}
