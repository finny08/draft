import React from 'react';
import { useEditorTick } from '../Toolbar.jsx';

export default function OutlinePanel({ editor }) {
  useEditorTick(editor);
  if (!editor) return null;
  const heads = [];
  editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading') heads.push({ level: n.attrs.level, text: n.textContent || 'Untitled heading', pos }); return n.type.name !== 'heading'; });
  const caret = editor.state.selection.from;
  let current = -1;
  heads.forEach((h, i) => { if (h.pos <= caret) current = i; });
  const min = Math.min(...heads.map((h) => h.level), 6);
  if (!heads.length) return <div className="panel-empty"><p>Headings you add appear here, so you can jump between sections.</p><p className="hint">Start a line with <code>#</code>, <code>##</code> or <code>###</code>, or use the text style menu under Text.</p></div>;
  return (
    <ol className="outline">
      {heads.map((h, i) => (
        <li key={i}>
          <button className={`outline-item${i === current ? ' is-current' : ''}`} style={{ paddingLeft: 10 + (h.level - min) * 14 }}
            onClick={() => {
              editor.chain().focus().setTextSelection(h.pos + 1).run();
              editor.view.domAtPos(h.pos + 1).node?.parentElement?.closest('h1,h2,h3,h4,h5,h6')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
            }}>
            {h.text}
          </button>
        </li>
      ))}
    </ol>
  );
}
