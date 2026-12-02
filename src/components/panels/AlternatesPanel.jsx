import React, { useState } from 'react';
import { Plus, MoreHorizontal, GitMerge, Pencil, Trash2, FileText } from 'lucide-react';
import { relTime } from '../../lib/vault.js';
import { useMenu, PromptModal, ConfirmModal } from '../ui.jsx';

// Alternate versions: try a scene a different way without touching the note.
// Stored as real Markdown files in <vault>/.draft/drafts/<note>/.
export default function AlternatesPanel({ file, drafts, draft, setDrafts, createDraft, mergeDraft, switchTarget }) {
  const menu = useMenu();
  const [naming, setNaming] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const itemMenu = (e, d) => menu.open(e, [
    { label: 'Use this version', icon: GitMerge, run: () => mergeDraft(d.name) },
    { label: 'Rename', icon: Pencil, run: () => setNaming({ title: 'Rename alternate', label: 'Name', initial: d.name, confirm: 'Rename', onSubmit: async (v) => { const n = v.trim(); if (!n || n === d.name) return; await window.api.drafts.rename(file.path, d.name, n); setDrafts(await window.api.drafts.list(file.path)); if (draft === d.name) switchTarget(n); } }) },
    { separator: true },
    { label: 'Delete', icon: Trash2, danger: true, run: () => setConfirm({ title: 'Delete this alternate?', body: `“${d.name}” will be moved to the system Trash. The note itself is not affected.`, confirm: 'Delete', danger: true, onConfirm: async () => { await window.api.drafts.remove(file.path, d.name); setDrafts(await window.api.drafts.list(file.path)); if (draft === d.name) switchTarget(null); } }) },
  ], 'bottom-end');

  return (
    <>
      <p className="panel-empty">Try a scene another way without changing the note. When you like an alternate better, use it and the note is replaced (the old text stays in version history).</p>
      <button className="btn btn-sm" onClick={() => setNaming({ title: 'New alternate', label: 'Name', initial: `Take ${(drafts?.length || 0) + 1}`, confirm: 'Create', onSubmit: (v) => createDraft(v.trim()) })}>
        <Plus size={13} strokeWidth={2} />New alternate
      </button>
      <div className="alt-list">
        <div className={`alt-item${!draft ? ' is-current' : ''}`}>
          <button className="alt-item-main" onClick={() => draft && switchTarget(null)}>
            <span className="alt-item-name"><FileText size={12} strokeWidth={1.8} style={{ marginRight: 6, verticalAlign: -1 }} />Main note</span>
            <span className="alt-item-time">{relTime(file.mtime)}</span>
          </button>
        </div>
        {(drafts || []).map((d) => (
          <div key={d.name} className={`alt-item${draft === d.name ? ' is-current' : ''}`}>
            <button className="alt-item-main" onClick={() => switchTarget(d.name)}>
              <span className="alt-item-name">{d.name}</span>
              <span className="alt-item-time">{relTime(d.mtime)}</span>
            </button>
            <button className="icon-btn icon-btn-sm" aria-label={`Actions for ${d.name}`} onClick={(e) => itemMenu(e, d)}><MoreHorizontal size={14} /></button>
          </div>
        ))}
      </div>
      {menu.node}
      {naming && <PromptModal {...naming} onClose={() => setNaming(null)} />}
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
    </>
  );
}
