// Editing a file, shared by the file window and the diff tab. A document is
// { text, editor, dirty, stale, gone }: `text` is what was read (or saved)
// last, `stale` what the disk holds when it changed under unsaved edits.
import { EditorState } from "gpui-base";
import { readTextFile, settings, theme, writeTextFile } from "herdr";
import { isMarkdown, langOf } from "./lib.js";

export function codeEditor(path, value, readonly) {
  const t = theme();
  return EditorState.new({
    language: langOf(path), readonly, value, soft_wrap: isMarkdown(path),
    font_family: settings().font_family, font_size: 12.5,
    syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 },
  });
}

// The disk's text (null: removed) into `doc`. Unedited, it takes it; with
// edits, it keeps them and marks it stale. True when anything changed.
export function takeDisk(doc, text) {
  const gone = text === null, changed = gone !== doc.gone;
  doc.gone = gone;
  if (gone || text === doc.text || text === doc.stale) return changed;
  if (doc.dirty) doc.stale = text;
  else { doc.text = text; doc.editor.set_value(text); }
  return true;
}

// Saves only over the text it read, or (overwrite) over what is there now.
// False when the file changed meanwhile: `stale` then holds what's there.
export async function saveDoc(doc, abs, overwrite = false) {
  const mine = doc.editor.value();
  try {
    await writeTextFile(abs, mine, overwrite ? await readTextFile(abs) : doc.gone ? null : doc.text);
  } catch {
    doc.stale = (await readTextFile(abs).catch(() => null)) ?? "";
    return false;
  }
  // Only the snapshot on disk is saved; later typing still needs another
  // Save. A viewer closed mid-write can have already released the editor.
  let dirty = doc.dirty;
  try { dirty = doc.editor.value() !== mine; } catch { /* no live editor */ }
  Object.assign(doc, { text: mine, dirty, stale: null, gone: false });
  return true;
}

// Theirs: what is on disk now, the edits dropped.
export function keepTheirs(doc) {
  if (doc.stale === null) return;
  Object.assign(doc, { text: doc.stale, stale: null, dirty: false });
  doc.editor.set_value(doc.text);
}

// The editor's selected text, or null; `key` tells one selection from the next.
export function picked(editor) {
  const r = editor?.selected_range();
  if (!r || r.end <= r.start) return null;
  const text = editor.value().slice(r.start, r.end);
  return text.trim() ? { key: `${r.start}:${r.end}`, text } : null;
}
