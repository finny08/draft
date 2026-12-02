import React, { useEffect, useRef, useState } from 'react';
import { Check, Trash2, RotateCcw } from 'lucide-react';
import { relTime } from '../../lib/vault.js';
import { locateQuote } from '../../editor/extensions.js';

export default function CommentsPanel({ editor, meta, saveMeta, activeComment, setActiveComment }) {
  const [composer, setComposer] = useState(null); // { quote, pos }
  const [text, setText] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const comments = meta.comments || [];
  const ref = useRef(null);

  useEffect(() => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (!empty) {
      const $from = editor.state.doc.resolve(from);
      const end = Math.min(to, $from.end());
      const quote = editor.state.doc.textBetween(from, end, ' ').trim();
      if (quote) { setComposer({ quote, pos: from }); setTimeout(() => ref.current?.focus(), 0); }
    }
  }, [editor]);

  const update = (list) => saveMeta({ comments: list });
  const add = () => {
    if (!text.trim() || !composer) return;
    const c = { id: Date.now().toString(36), quote: composer.quote, pos: composer.pos, text: text.trim(), created: Date.now(), resolved: false, replies: [] };
    update([...comments, c]); setText(''); setComposer(null); setActiveComment(c.id);
  };
  const jump = (c) => {
    setActiveComment(c.id);
    const loc = locateQuote(editor.state.doc, c.quote, c.pos);
    if (loc) { editor.chain().focus().setTextSelection(loc).run(); editor.view.domAtPos(loc.from).node?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  };
  const visible = comments.filter((c) => showResolved || !c.resolved).sort((a, b) => (a.pos || 0) - (b.pos || 0));

  return (
    <div className="comments">
      {composer ? (
        <div className="comment-composer">
          <blockquote className="quote-sm">{composer.quote}</blockquote>
          <textarea ref={ref} className="input textarea" rows={3} placeholder="Write a comment" value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(); if (e.key === 'Escape') setComposer(null); }} />
          <div className="frow"><button className="btn btn-sm" onClick={() => setComposer(null)}>Cancel</button><button className="btn btn-primary btn-sm" onClick={add} disabled={!text.trim()}>Comment</button></div>
        </div>
      ) : (
        <p className="hint">Select text in the document, then press ⌘⌥M or the comment button to leave a note. Comments are stored beside the file and never added to the Markdown.</p>
      )}
      <label className="check"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />Show resolved</label>
      {!visible.length && !composer && <div className="panel-empty"><p>No open comments.</p></div>}
      {visible.map((c) => (
        <Thread key={c.id} c={c} active={c.id === activeComment} orphan={editor && !locateQuote(editor.state.doc, c.quote, c.pos)} onJump={() => jump(c)}
          onResolve={() => update(comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))}
          onDelete={() => update(comments.filter((x) => x.id !== c.id))}
          onReply={(t) => update(comments.map((x) => (x.id === c.id ? { ...x, replies: [...(x.replies || []), { text: t, created: Date.now() }] } : x)))} />
      ))}
    </div>
  );
}

function Thread({ c, active, orphan, onJump, onResolve, onDelete, onReply }) {
  const [reply, setReply] = useState('');
  return (
    <div className={`thread${active ? ' is-active' : ''}${c.resolved ? ' is-resolved' : ''}`} onClick={onJump}>
      <blockquote className="quote-sm">{c.quote}</blockquote>
      {orphan && <div className="hint">The text this comment pointed to has changed.</div>}
      <p className="thread-text">{c.text}</p>
      <div className="thread-meta">{relTime(c.created)}</div>
      {(c.replies || []).map((r, i) => <div key={i} className="reply"><p>{r.text}</p><div className="thread-meta">{relTime(r.created)}</div></div>)}
      {active && !c.resolved && (
        <input className="input input-sm" placeholder="Reply" value={reply} onClick={(e) => e.stopPropagation()} onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && reply.trim()) { onReply(reply.trim()); setReply(''); } }} />
      )}
      <div className="thread-actions" onClick={(e) => e.stopPropagation()}>
        <button className="link-btn" onClick={onResolve}>{c.resolved ? <><RotateCcw size={13} />Reopen</> : <><Check size={13} />Resolve</>}</button>
        <button className="link-btn danger" onClick={onDelete}><Trash2 size={13} />Delete</button>
      </div>
    </div>
  );
}
