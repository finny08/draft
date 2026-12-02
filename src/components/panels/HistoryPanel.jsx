import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2, MoreHorizontal } from 'lucide-react';
import { Modal, useMenu, ConfirmModal } from '../ui.jsx';
import { diffProse, diffStats } from '../../lib/diff.js';
import { splitFrontmatter, wordCount } from '../../lib/vault.js';

const dayLabel = (ts) => {
  const d = new Date(ts); const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};
const timeLabel = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export default function HistoryPanel({ file, history, loadHistory, saveVersion, restoreContent, currentText, draft }) {
  const [name, setName] = useState('');
  const [preview, setPreview] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [showAuto, setShowAuto] = useState(true);
  const menu = useMenu();
  useEffect(() => { loadHistory(); }, [loadHistory]);

  const list = (history || []).filter((v) => showAuto || !v.auto);
  const groups = [];
  for (const v of list) {
    const label = dayLabel(v.ts);
    if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(v);
  }

  if (draft) return <div className="panel-empty"><p>Version history belongs to the main document. Switch back to it, or merge this draft, to see and save versions.</p></div>;

  return (
    <div className="history">
      <form className="version-form" onSubmit={(e) => { e.preventDefault(); saveVersion(name.trim()); setName(''); }}>
        <input className="input" placeholder="Name this version (optional)" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary btn-sm" type="submit">Save version</button>
      </form>
      <label className="check"><input type="checkbox" checked={showAuto} onChange={(e) => setShowAuto(e.target.checked)} />Show automatic versions</label>
      {history && !list.length && <div className="panel-empty"><p>No versions yet. Draft saves one automatically when you start editing, and every few minutes while you write. Press ⌘S to save one yourself.</p></div>}
      {groups.map((g) => (
        <div key={g.label} className="vgroup">
          <div className="label-caps">{g.label}</div>
          {g.items.map((v) => (
            <div key={v.id} className="version" role="button" tabIndex={0} onClick={() => setPreview(v)} onKeyDown={(e) => e.key === 'Enter' && setPreview(v)}>
              <div className="version-main">
                <span className="version-name">{v.name || (v.auto ? 'Automatic version' : 'Saved version')}</span>
                <span className="version-meta">{timeLabel(v.ts)}, {wordCount(splitFrontmatter(v.content).body).toLocaleString()} words</span>
              </div>
              <button className="icon-btn icon-btn-sm" aria-label="Version actions" onClick={(e) => menu.open(e, [
                { label: 'Rename', icon: Pencil, run: () => setRenaming({ v, value: v.name || '' }) },
                { label: 'Delete', icon: Trash2, danger: true, run: () => setConfirm({ title: 'Delete this version?', body: 'This removes the saved copy. The document itself is not changed.', confirm: 'Delete version', danger: true, onConfirm: async () => { await window.api.history.remove(file.path, v.id); loadHistory(); } }) },
              ], 'bottom-end')}><MoreHorizontal size={15} /></button>
            </div>
          ))}
        </div>
      ))}
      {preview && <VersionPreview v={preview} current={currentText()} onClose={() => setPreview(null)} onRestore={() => { restoreContent(preview.content, `the version from ${timeLabel(preview.ts)}`); setPreview(null); }} />}
      {renaming && (
        <Modal title="Rename version" onClose={() => setRenaming(null)} width={400}>
          <form className="modal-body" onSubmit={async (e) => { e.preventDefault(); await window.api.history.update(file.path, renaming.v.id, { name: renaming.value.trim(), auto: false }); loadHistory(); setRenaming(null); }}>
            <input className="input" autoFocus value={renaming.value} onChange={(e) => setRenaming({ ...renaming, value: e.target.value })} placeholder="Version name" />
            <div className="modal-actions"><button type="button" className="btn" onClick={() => setRenaming(null)}>Cancel</button><button className="btn btn-primary" type="submit">Rename</button></div>
          </form>
        </Modal>
      )}
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
      {menu.node}
    </div>
  );
}

function VersionPreview({ v, current, onClose, onRestore }) {
  const [mode, setMode] = useState('changes');
  const oldBody = splitFrontmatter(v.content).body; const curBody = splitFrontmatter(current).body;
  const blocks = useMemo(() => diffProse(oldBody, curBody), [oldBody, curBody]);
  const stats = useMemo(() => diffStats(oldBody, curBody), [oldBody, curBody]);
  return (
    <Modal title={v.name || `${dayLabel(v.ts)}, ${timeLabel(v.ts)}`} onClose={onClose} width={760} className="modal-tall">
      <div className="vp-bar">
        <div className="segmented" role="radiogroup">
          <button role="radio" aria-checked={mode === 'changes'} className={mode === 'changes' ? 'is-on' : ''} onClick={() => setMode('changes')}>Changes since</button>
          <button role="radio" aria-checked={mode === 'text'} className={mode === 'text' ? 'is-on' : ''} onClick={() => setMode('text')}>Version text</button>
        </div>
        {mode === 'changes' && <span className="vp-stats"><span className="diff-add-text">+{stats.added}</span> <span className="diff-del-text">−{stats.removed}</span> words since this version</span>}
        <span className="flex" />
        <button className="btn btn-primary btn-sm" onClick={onRestore}>Restore this version</button>
      </div>
      <div className="vp-body prose prose-static">
        {mode === 'text' ? oldBody.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>) : blocks.map((b, i) => {
          if (b.kind === 'same') return <p key={i} className="diff-same">{b.text}</p>;
          if (b.kind === 'add') return <p key={i}><ins>{b.text}</ins></p>;
          if (b.kind === 'del') return <p key={i}><del>{b.text}</del></p>;
          return <p key={i}>{b.parts.map((p, j) => (p.t === 'same' ? <span key={j}>{p.text}</span> : p.t === 'add' ? <ins key={j}>{p.text}</ins> : <del key={j}>{p.text}</del>))}</p>;
        })}
      </div>
    </Modal>
  );
}
