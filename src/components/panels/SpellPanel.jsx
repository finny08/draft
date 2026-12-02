import React, { useEffect, useState } from 'react';
import { Toggle } from '../ui.jsx';
import { findMatches } from '../../editor/extensions.js';

export default function SpellPanel({ editor, settings, updateSettings }) {
  const [issues, setIssues] = useState(null);
  const [ignored, setIgnored] = useState(() => new Set());

  const scan = () => {
    if (!editor) return;
    const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ')
      .replace(/!?\[\[[^\]]*\]\]/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/(^|\s)#[\w/-]+/g, ' ');
    const words = [...new Set(text.match(/[\p{L}][\p{L}’'-]*[\p{L}]|[\p{L}]/gu) || [])].filter((w) => w.length > 1);
    const bad = window.api.spell.check(words).filter((w) => !ignored.has(w));
    setIssues(bad.map((w) => ({ word: w, suggestions: window.api.spell.suggest(w).slice(0, 4), count: findMatches(editor.state.doc, w, { caseSensitive: true, wholeWord: true }).length })).filter((x) => x.count));
  };
  useEffect(() => {
    scan();
    if (!editor) return undefined;
    let t = null;
    const fn = () => { clearTimeout(t); t = setTimeout(scan, 700); };
    // 'transaction' also catches the note being loaded, which isn't a user 'update'
    const onTx = ({ transaction }) => { if (transaction.docChanged) fn(); };
    editor.on('transaction', onTx);
    return () => { clearTimeout(t); editor.off('transaction', onTx); };
  }, [editor, ignored]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (w) => {
    const m = findMatches(editor.state.doc, w, { caseSensitive: true, wholeWord: true })[0];
    if (!m) return;
    editor.chain().focus().setTextSelection(m).run();
    editor.view.domAtPos(m.from).node?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const replace = (w, s) => {
    const ms = findMatches(editor.state.doc, w, { caseSensitive: true, wholeWord: true });
    const tr = editor.state.tr;
    [...ms].reverse().forEach((m) => tr.insertText(s, m.from, m.to));
    editor.view.dispatch(tr);
  };

  return (
    <div className="spell">
      <div className="setting-row">
        <span>Underline spelling mistakes</span>
        <Toggle checked={settings.spellcheck} onChange={(v) => updateSettings({ spellcheck: v })} label="Underline spelling mistakes" />
      </div>
      {issues && issues.length === 0 && <div className="panel-empty"><p>No spelling issues found in this document.</p></div>}
      {issues && issues.length > 0 && <div className="label-caps spell-count">{issues.length} {issues.length === 1 ? 'word to review' : 'words to review'}</div>}
      <div className="spell-list">
        {issues?.map((it) => (
          <div key={it.word} className="spell-item">
            <button className="spell-word" onClick={() => select(it.word)}>{it.word}{it.count > 1 && <span className="muted"> ×{it.count}</span>}</button>
            <div className="spell-sugs">
              {it.suggestions.length ? it.suggestions.map((s) => <button key={s} className="chip" onClick={() => replace(it.word, s)}>{s}</button>) : <span className="muted">No suggestions</span>}
            </div>
            <div className="spell-actions">
              <button className="link-btn" onClick={() => setIgnored(new Set([...ignored, it.word]))}>Ignore</button>
              <button className="link-btn" onClick={async () => { await window.api.spell.add(it.word); setIgnored(new Set([...ignored, it.word])); }}>Add to dictionary</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
