import React, { useState } from 'react';
import { Bold, Italic, Strikethrough, Underline, EyeOff, List, ListOrdered, ListChecks, Quote, Minus, SquareCode, Table, Code, Link, RemoveFormatting, AlignLeft, AlignCenter, AlignRight, AlignJustify, Baseline, Highlighter, ChevronDown, Plus, Minus as MinusIcon } from 'lucide-react';
import { Section, Floating } from '../ui.jsx';
import { useEditorTick, wrapHidden, TEXT_COLORS, HIGHLIGHTS, LinkPopover } from '../Toolbar.jsx';
import { EDITOR_FONTS } from '../../lib/themes.js';

const BLOCKS = [
  { id: 'p', label: 'Normal text', size: 'Body' },
  { id: 'h1', label: 'Heading 1', size: '32' }, { id: 'h2', label: 'Heading 2', size: '26' }, { id: 'h3', label: 'Heading 3', size: '21' },
  { id: 'h4', label: 'Heading 4', size: '18' }, { id: 'h5', label: 'Heading 5', size: '16' }, { id: 'h6', label: 'Heading 6', size: '14' },
  { id: 'code', label: 'Code block', size: 'Mono' },
];

export default function FormatPanel({ editor, prefs, setPrefs, files }) {
  useEditorTick(editor);
  const [pop, setPop] = useState(null);
  if (!editor) return null;
  const is = (n, a) => editor.isActive(n, a);
  const c = () => editor.chain().focus();
  const block = is('codeBlock') ? 'code' : [1, 2, 3, 4, 5, 6].find((l) => is('heading', { level: l })) ? `h${[1, 2, 3, 4, 5, 6].find((l) => is('heading', { level: l }))}` : 'p';
  const setBlock = (id) => {
    if (id === 'p') c().setParagraph().run();
    else if (id === 'code') c().toggleCodeBlock().run();
    else c().setHeading({ level: Number(id[1]) }).run();
  };
  const align = ['left', 'center', 'right', 'justify'].find((a) => editor.isActive({ textAlign: a })) || 'left';

  const G = ({ label, active, onClick, children }) => (
    <button className={`fgrid-btn${active ? ' is-active' : ''}`} aria-label={label} title={label} aria-pressed={!!active} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );

  return (
    <>
      <Section title="Text">
        <div className="select-wrap">
          <span className="select-prefix">{block === 'p' ? '¶' : block === 'code' ? '</>' : block}</span>
          <select className="select select-prefixed" value={block} onChange={(e) => setBlock(e.target.value)} aria-label="Text style">
            {BLOCKS.map((b) => <option key={b.id} value={b.id}>{b.label} ({b.size})</option>)}
          </select>
          <ChevronDown size={15} className="select-chev" />
        </div>
        <div className="select-wrap">
          <select className="select" value={prefs.font} onChange={(e) => setPrefs({ font: e.target.value })} aria-label="Font" style={{ fontFamily: EDITOR_FONTS.find((f) => f.id === prefs.font)?.stack }}>
            {EDITOR_FONTS.map((f) => <option key={f.id} value={f.id}>{f.id}</option>)}
          </select>
          <ChevronDown size={15} className="select-chev" />
        </div>
        <div className="frow">
          <div className="stepper" role="group" aria-label="Text size">
            <button aria-label="Smaller text" onClick={() => setPrefs({ size: Math.max(12, prefs.size - 1) })}><MinusIcon size={14} /></button>
            <span>{prefs.size}</span>
            <button aria-label="Larger text" onClick={() => setPrefs({ size: Math.min(28, prefs.size + 1) })}><Plus size={14} /></button>
          </div>
          <div className="select-wrap select-compact">
            <select className="select" value={prefs.lineHeight} onChange={(e) => setPrefs({ lineHeight: Number(e.target.value) })} aria-label="Line spacing">
              {[1.3, 1.5, 1.6, 1.8, 2].map((v) => <option key={v} value={v}>{v.toFixed(1)} lines</option>)}
            </select>
            <ChevronDown size={15} className="select-chev" />
          </div>
        </div>
        <div className="frow frow-tight">
          <button className="fgrid-btn fgrid-btn-sm" title="Text color" aria-label="Text color" onClick={(e) => setPop({ kind: 'color', anchor: e.currentTarget })}>
            <span className="tb-swatch-icon"><Baseline size={15} strokeWidth={1.6} /><span className="tb-swatch-bar" style={{ background: editor.getAttributes('textStyle').color || 'currentColor' }} /></span>
          </button>
          <button className="fgrid-btn fgrid-btn-sm" title="Highlight" aria-label="Highlight" onClick={(e) => setPop({ kind: 'hl', anchor: e.currentTarget })}><Highlighter size={15} strokeWidth={1.6} /></button>
        </div>
        <p className="hint">Font, size and spacing apply to this document only. They’re stored beside the file, so the Markdown stays clean.</p>
      </Section>

      <Section title="Styling">
        <div className="fgrid">
          <G label="Bold" active={is('bold')} onClick={() => c().toggleBold().run()}><Bold size={16} strokeWidth={2} /></G>
          <G label="Italic" active={is('italic')} onClick={() => c().toggleItalic().run()}><Italic size={16} strokeWidth={1.6} /></G>
          <G label="Strikethrough" active={is('strike')} onClick={() => c().toggleStrike().run()}><Strikethrough size={16} strokeWidth={1.6} /></G>
          <G label="Underline" active={is('underline')} onClick={() => c().toggleUnderline().run()}><Underline size={16} strokeWidth={1.6} /></G>
          <G label="Hidden comment (%%)" onClick={() => wrapHidden(editor)}><EyeOff size={16} strokeWidth={1.6} /></G>
          <G label="Bulleted list" active={is('bulletList')} onClick={() => c().toggleBulletList().run()}><List size={16} strokeWidth={1.6} /></G>
          <G label="Numbered list" active={is('orderedList')} onClick={() => c().toggleOrderedList().run()}><ListOrdered size={16} strokeWidth={1.6} /></G>
          <G label="Checklist" active={is('taskList')} onClick={() => c().toggleTaskList().run()}><ListChecks size={16} strokeWidth={1.6} /></G>
          <G label="Quote" active={is('blockquote')} onClick={() => c().toggleBlockquote().run()}><Quote size={16} strokeWidth={1.6} /></G>
          <G label="Divider" onClick={() => c().setHorizontalRule().run()}><Minus size={16} strokeWidth={1.6} /></G>
          <G label="Code block" active={is('codeBlock')} onClick={() => c().toggleCodeBlock().run()}><SquareCode size={16} strokeWidth={1.6} /></G>
          <G label="Table" active={is('table')} onClick={() => (is('table') ? c().deleteTable().run() : c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><Table size={16} strokeWidth={1.6} /></G>
          <G label="Inline code" active={is('code')} onClick={() => c().toggleCode().run()}><Code size={16} strokeWidth={1.6} /></G>
          <G label="Link" active={is('link')} onClick={(e) => setPop({ kind: 'link', anchor: e.currentTarget })}><Link size={16} strokeWidth={1.6} /></G>
          <G label="Callout" onClick={() => c().insertContent('<blockquote><p>[!note] Note</p></blockquote>').run()}><span className="fgrid-glyph">[!]</span></G>
          <G label="Clear formatting" onClick={() => c().unsetAllMarks().clearNodes().run()}><RemoveFormatting size={16} strokeWidth={1.6} /></G>
        </div>
        {is('table') && (
          <div className="table-tools">
            <button className="chip" onClick={() => c().addRowAfter().run()}>Add row</button>
            <button className="chip" onClick={() => c().addColumnAfter().run()}>Add column</button>
            <button className="chip" onClick={() => c().deleteRow().run()}>Delete row</button>
            <button className="chip" onClick={() => c().deleteColumn().run()}>Delete column</button>
          </div>
        )}
      </Section>

      <Section title="Alignment">
        <div className="segmented segmented-icons" role="radiogroup" aria-label="Alignment">
          {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([a, Icon]) => (
            <button key={a} role="radio" aria-checked={align === a} aria-label={`Align ${a}`} className={align === a ? 'is-on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => c().setTextAlign(a).run()}><Icon size={16} strokeWidth={1.6} /></button>
          ))}
        </div>
        {align !== 'left' && <p className="hint">Aligned paragraphs are saved as HTML, which Obsidian displays correctly.</p>}
      </Section>

      <Section title="Layout">
        <div className="segmented" role="radiogroup" aria-label="Layout">
          {[['pageless', 'Pageless'], ['pages', 'Pages']].map(([v, l]) => (
            <button key={v} role="radio" aria-checked={prefs.layout === v} className={prefs.layout === v ? 'is-on' : ''} onClick={() => setPrefs({ layout: v })}>{l}</button>
          ))}
        </div>
      </Section>

      {pop?.kind === 'color' && (
        <Floating anchor={pop.anchor} onClose={() => setPop(null)} placement="bottom-start" className="popover swatches">
          <div className="swatch-grid">
            {TEXT_COLORS.map((col) => <button key={col.label} className="swatch" title={col.label} aria-label={col.label} onClick={() => { col.value ? c().setColor(col.value).run() : c().unsetColor().run(); setPop(null); }}><span style={{ color: col.value || 'var(--content-primary)' }}>A</span></button>)}
          </div>
        </Floating>
      )}
      {pop?.kind === 'hl' && (
        <Floating anchor={pop.anchor} onClose={() => setPop(null)} placement="bottom-start" className="popover swatches">
          <div className="swatch-grid">
            {HIGHLIGHTS.map((h) => <button key={h.label} className="swatch" title={h.label} aria-label={h.label} onClick={() => { if (h.value === 'none') c().unsetHighlight().run(); else if (h.value === null) c().unsetHighlight().setHighlight().run(); else c().setHighlight({ color: h.value }).run(); setPop(null); }}><span className="swatch-chip" style={{ background: h.value === 'none' ? 'transparent' : h.value || '#ffe81a', borderStyle: h.value === 'none' ? 'dashed' : 'solid' }} /></button>)}
          </div>
        </Floating>
      )}
      {pop?.kind === 'link' && <LinkPopover anchor={pop.anchor} editor={editor} files={files} onClose={() => setPop(null)} />}
    </>
  );
}
