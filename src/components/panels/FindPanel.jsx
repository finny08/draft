import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { findMatches, searchKey } from '../../editor/extensions.js';

export default function FindPanel({ editor }) {
  const [q, setQ] = useState(() => (editor && !editor.state.selection.empty ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ') : ''));
  const [rep, setRep] = useState('');
  const [opts, setOpts] = useState({ caseSensitive: false, wholeWord: false });
  const [cur, setCur] = useState(0);
  const [matches, setMatches] = useState([]);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
  useEffect(() => {
    if (!editor) return undefined;
    const update = () => {
      const m = findMatches(editor.state.doc, q, opts);
      setMatches(m);
      setCur((c) => Math.min(c, Math.max(0, m.length - 1)));
    };
    update();
    const onTx = ({ transaction }) => { if (transaction.docChanged) update(); };
    editor.on('transaction', onTx);
    return () => editor.off('transaction', onTx);
  }, [editor, q, opts]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(searchKey, { matches, current: matches.length ? cur : -1 }));
  }, [matches, cur, editor]);
  useEffect(() => () => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(searchKey, { matches: [], current: -1 })); }, [editor]);

  const go = (i) => {
    if (!matches.length) return;
    const n = (i + matches.length) % matches.length;
    setCur(n);
    const m = matches[n];
    editor.commands.setTextSelection({ from: m.from, to: m.to });
    editor.view.domAtPos(m.from).node?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const replaceOne = () => {
    const m = matches[cur]; if (!m) return;
    editor.chain().insertContentAt({ from: m.from, to: m.to }, rep).run();
  };
  const replaceAll = () => {
    if (!matches.length) return;
    const tr = editor.state.tr;
    [...matches].reverse().forEach((m) => tr.insertText(rep, m.from, m.to));
    editor.view.dispatch(tr);
  };

  return (
    <div className="find">
      <label className="field">
        <span className="field-label">Find</span>
        <div className="input-group">
          <input ref={inputRef} className="input" value={q} onChange={(e) => { setQ(e.target.value); setCur(0); }} placeholder="Text to find"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(cur + (e.shiftKey ? -1 : 1)); } }} />
          <span className="input-count">{q ? (matches.length ? `${cur + 1} of ${matches.length}` : 'No results') : ''}</span>
        </div>
      </label>
      <div className="frow">
        <button className="btn btn-sm" onClick={() => go(cur - 1)} disabled={!matches.length} aria-label="Previous match"><ChevronUp size={15} />Previous</button>
        <button className="btn btn-sm" onClick={() => go(cur + 1)} disabled={!matches.length} aria-label="Next match"><ChevronDown size={15} />Next</button>
      </div>
      <label className="field">
        <span className="field-label">Replace with</span>
        <input className="input" value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Replacement text" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(); } }} />
      </label>
      <div className="frow">
        <button className="btn btn-sm" onClick={replaceOne} disabled={!matches.length}>Replace</button>
        <button className="btn btn-sm" onClick={replaceAll} disabled={!matches.length}>Replace all</button>
      </div>
      <div className="checks">
        <label className="check"><input type="checkbox" checked={opts.caseSensitive} onChange={(e) => setOpts({ ...opts, caseSensitive: e.target.checked })} />Match case</label>
        <label className="check"><input type="checkbox" checked={opts.wholeWord} onChange={(e) => setOpts({ ...opts, wholeWord: e.target.checked })} />Whole words only</label>
      </div>
    </div>
  );
}
