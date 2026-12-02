import React, { useEffect, useReducer, useRef, useState } from 'react';
import { Undo2, Redo2, Baseline, Highlighter, Bold, Italic, Strikethrough, Underline, EyeOff, Link, Image as ImageIcon, Quote, Minus, IndentDecrease, IndentIncrease, MessageSquarePlus, ChevronDown, FileText, Globe } from 'lucide-react';
import { Floating, useMenu } from './ui.jsx';
import { fuzzy } from '../lib/vault.js';

export const TEXT_COLORS = [
  { label: 'Default', value: null }, { label: 'Gray', value: '#8f8f89' }, { label: 'Red', value: '#e5484d' }, { label: 'Orange', value: '#f09236' },
  { label: 'Yellow', value: '#d9a400' }, { label: 'Green', value: '#3f9a63' }, { label: 'Blue', value: '#3b82d6' }, { label: 'Purple', value: '#a855f7' }, { label: 'Pink', value: '#e5559b' },
];
export const HIGHLIGHTS = [
  { label: 'None', value: 'none' }, { label: 'Yellow', value: null }, { label: 'Green', value: '#bdebc9' }, { label: 'Blue', value: '#c7defc' },
  { label: 'Purple', value: '#e3d1fb' }, { label: 'Pink', value: '#fbd0e2' }, { label: 'Orange', value: '#fde0bf' }, { label: 'Gray', value: '#e3e3de' },
];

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

export default function Toolbar({ editor, prefs, setPrefs, files, onComment }) {
  useEditorTick(editor);
  const menu = useMenu();
  const [pop, setPop] = useState(null);
  const fileInput = useRef(null);
  if (!editor) return null;
  const is = (n, a) => editor.isActive(n, a);
  const run = (fn) => () => fn(editor.chain().focus()).run();
  const curColor = editor.getAttributes('textStyle').color;
  const curHl = editor.getAttributes('highlight');

  const zoomMenu = (e) => menu.open(e, [75, 90, 100, 110, 125, 150, 175, 200].map((z) => ({ label: `${z}%`, checked: prefs.zoom === z, run: () => setPrefs({ zoom: z }) })), 'top-end');

  const B = ({ label, active, onClick, children, disabled }) => (
    <button className={`tb-btn${active ? ' is-active' : ''}`} aria-label={label} title={label} aria-pressed={active || undefined} onMouseDown={(e) => e.preventDefault()} onClick={onClick} disabled={disabled}>{children}</button>
  );

  return (
    <div className="toolbar-wrap">
      <div className="toolbar" role="toolbar" aria-label="Formatting">
        <B label="Undo (⌘Z)" onClick={run((c) => c.undo())} disabled={!editor.can().undo()}><Undo2 size={16} strokeWidth={1.6} /></B>
        <B label="Redo (⌘⇧Z)" onClick={run((c) => c.redo())} disabled={!editor.can().redo()}><Redo2 size={16} strokeWidth={1.6} /></B>
        <span className="tb-sep" />
        <B label="Text color" onClick={(e) => setPop({ kind: 'color', anchor: e.currentTarget })}>
          <span className="tb-swatch-icon"><Baseline size={16} strokeWidth={1.6} /><span className="tb-swatch-bar" style={{ background: curColor || 'currentColor' }} /></span>
        </B>
        <B label="Highlight (⌘⇧H)" active={is('highlight')} onClick={(e) => setPop({ kind: 'highlight', anchor: e.currentTarget })}>
          <span className="tb-swatch-icon"><Highlighter size={16} strokeWidth={1.6} /><span className="tb-swatch-bar" style={{ background: curHl.color || (is('highlight') ? '#ffe81a' : 'transparent'), outline: is('highlight') ? 'none' : '1px solid currentColor' }} /></span>
        </B>
        <span className="tb-sep" />
        <B label="Bold (⌘B)" active={is('bold')} onClick={run((c) => c.toggleBold())}><Bold size={16} strokeWidth={2} /></B>
        <B label="Italic (⌘I)" active={is('italic')} onClick={run((c) => c.toggleItalic())}><Italic size={16} strokeWidth={1.6} /></B>
        <B label="Strikethrough (⌘⇧S)" active={is('strike')} onClick={run((c) => c.toggleStrike())}><Strikethrough size={16} strokeWidth={1.6} /></B>
        <B label="Underline (⌘U)" active={is('underline')} onClick={run((c) => c.toggleUnderline())}><Underline size={16} strokeWidth={1.6} /></B>
        <B label="Hidden comment (%%…%%, hidden in Obsidian’s reading view)" onClick={() => wrapHidden(editor)}><EyeOff size={16} strokeWidth={1.6} /></B>
        <span className="tb-sep" />
        <B label="Link (⌘K)" active={is('link')} onClick={(e) => setPop({ kind: 'link', anchor: e.currentTarget })}><Link size={16} strokeWidth={1.6} /></B>
        <B label="Image" onClick={() => fileInput.current?.click()}><ImageIcon size={16} strokeWidth={1.6} /></B>
        <B label="Quote" active={is('blockquote')} onClick={run((c) => c.toggleBlockquote())}><Quote size={16} strokeWidth={1.6} /></B>
        <B label="Divider" onClick={run((c) => c.setHorizontalRule())}><Minus size={16} strokeWidth={1.6} /></B>
        <span className="tb-sep" />
        <B label="Decrease indent" onClick={() => { if (!editor.chain().focus().liftListItem('listItem').run()) editor.chain().focus().liftListItem('taskItem').run(); }}><IndentDecrease size={16} strokeWidth={1.6} /></B>
        <B label="Increase indent" onClick={() => { if (!editor.chain().focus().sinkListItem('listItem').run()) editor.chain().focus().sinkListItem('taskItem').run(); }}><IndentIncrease size={16} strokeWidth={1.6} /></B>
        <span className="tb-sep" />
        <B label="Comment (⌘⌥M)" onClick={onComment}><MessageSquarePlus size={16} strokeWidth={1.6} /></B>
        <span className="tb-sep" />
        <button className="tb-zoom" onMouseDown={(e) => e.preventDefault()} onClick={zoomMenu} aria-label="Zoom">{prefs.zoom}%<ChevronDown size={12} strokeWidth={1.8} /></button>
      </div>
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        const bytes = new Uint8Array(await f.arrayBuffer());
        const rel = await window.api.file.saveAsset('', f.name, bytes);
        editor.chain().focus().insertContent(`![[${rel}]]`).run();
      }} />
      {pop?.kind === 'color' && (
        <Floating anchor={pop.anchor} onClose={() => setPop(null)} placement="top-start" className="popover swatches">
          <div className="swatch-title">Text color</div>
          <div className="swatch-grid">
            {TEXT_COLORS.map((c) => (
              <button key={c.label} className={`swatch${(curColor || null) === c.value ? ' is-on' : ''}`} title={c.label} aria-label={c.label}
                onClick={() => { c.value ? editor.chain().focus().setColor(c.value).run() : editor.chain().focus().unsetColor().run(); setPop(null); }}>
                <span style={{ color: c.value || 'var(--content-primary)' }}>A</span>
              </button>
            ))}
          </div>
        </Floating>
      )}
      {pop?.kind === 'highlight' && (
        <Floating anchor={pop.anchor} onClose={() => setPop(null)} placement="top-start" className="popover swatches">
          <div className="swatch-title">Highlight</div>
          <div className="swatch-grid">
            {HIGHLIGHTS.map((c) => (
              <button key={c.label} className="swatch" title={c.label === 'Yellow' ? 'Yellow (saved as ==text==)' : c.label} aria-label={c.label}
                onClick={() => {
                  if (c.value === 'none') editor.chain().focus().unsetHighlight().run();
                  else if (c.value === null) editor.chain().focus().unsetHighlight().setHighlight().run();
                  else editor.chain().focus().setHighlight({ color: c.value }).run();
                  setPop(null);
                }}>
                <span className="swatch-chip" style={{ background: c.value === 'none' ? 'transparent' : c.value || '#ffe81a', borderStyle: c.value === 'none' ? 'dashed' : 'solid' }} />
              </button>
            ))}
          </div>
        </Floating>
      )}
      {pop?.kind === 'link' && <LinkPopover anchor={pop.anchor} editor={editor} files={files} onClose={() => setPop(null)} />}
      {menu.node}
    </div>
  );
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
