import React, { useEffect, useReducer, useState } from 'react';
import { FileText, Globe } from 'lucide-react';
import { Floating } from './ui.jsx';
import { fuzzy } from '../lib/vault.js';

// Re-render on editor transactions so active states stay current.
export function useEditorTick(editor) {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    if (!editor) return undefined;
    editor.on('transaction', force);
    return () => editor.off('transaction', force);
  }, [editor]);
}

export function wrapHidden(editor) {
  const { from, to, empty } = editor.state.selection;
  if (empty) { editor.chain().focus().insertContent('%%%%').setTextSelection(from + 2).run(); return; }
  const text = editor.state.doc.textBetween(from, to, '\n');
  if (text.startsWith('%%') && text.endsWith('%%')) editor.chain().focus().insertContentAt({ from, to }, text.slice(2, -2)).run();
  else editor.chain().focus().insertContentAt({ from, to }, `%%${text}%%`).run();
}

export function LinkPopover({ anchor, editor, files, onClose }) {
  const existing = editor.getAttributes('link').href || '';
  const [q, setQ] = useState(existing);
  const [sel, setSel] = useState(0);
  const isUrl = /^(https?:\/\/|mailto:|www\.)/i.test(q.trim()) || /^[\w-]+\.[a-z]{2,}(\/|$)/i.test(q.trim());
  const notes = !isUrl && q.trim() ? files.map((f) => ({ f, s: fuzzy(q, f.name) })).filter((x) => x.s != null).sort((a, b) => a.s - b.s).slice(0, 6).map((x) => x.f) : [];

  const applyUrl = () => {
    let href = q.trim();
    if (!href) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); return; }
    if (!/^[a-z]+:/i.test(href)) href = `https://${href}`;
    const { empty } = editor.state.selection;
    if (empty && !editor.isActive('link')) editor.chain().focus().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    onClose();
  };
  const applyNote = (f) => {
    const { from, to, empty } = editor.state.selection;
    const label = empty ? '' : editor.state.doc.textBetween(from, to, ' ');
    const text = label && label !== f.name ? `[[${f.name}|${label}]]` : `[[${f.name}]]`;
    editor.chain().focus().insertContentAt({ from, to }, text).run();
    onClose();
  };

  return (
    <Floating anchor={anchor} onClose={onClose} placement="top-center" className="popover link-pop">
      <input className="input" autoFocus value={q} placeholder="Paste a web address or search notes" onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(notes.length - 1, s + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === 'Enter') { e.preventDefault(); if (notes[sel]) applyNote(notes[sel]); else applyUrl(); }
        }} />
      {isUrl && <button className="link-pop-row is-sel" onClick={applyUrl}><Globe size={14} strokeWidth={1.6} /><span>Link to {q.trim()}</span></button>}
      {notes.map((f, i) => (
        <button key={f.path} className={`link-pop-row${i === sel ? ' is-sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => applyNote(f)}>
          <FileText size={14} strokeWidth={1.6} /><span className="display-sm">{f.name}</span><span className="muted">{f.folder}</span>
        </button>
      ))}
      {existing && <button className="link-pop-row danger" onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); }}>Remove link</button>}
    </Floating>
  );
}
