import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, CornerDownLeft, Plus, Command, Search, Folder, FolderOpen, FolderPlus, Clock, X } from 'lucide-react';
import { fuzzy, relTime } from '../lib/vault.js';

// One switcher, three modes:
//   files    (⌘O / ⌘K) jump to a note; recently opened first; type > for commands
//   commands (⌘P)      run anything
//   vaults   (⌘⇧O)     hop between vaults; each reopens at the note you left
export default function Palette({ mode, setMode, files, commands, recentPaths, vault, recentVaults, onOpenVaultPath, onChooseVault, onCreateVault, onForgetVault, onClose, openDoc, createDoc }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); setSel(0); setQ(''); }, [mode]);

  const results = useMemo(() => {
    const query = q.trim();
    if (mode === 'commands') {
      return commands.map((c) => ({ c, s: fuzzy(query, c.label) })).filter((x) => x.s != null).sort((a, b) => a.s - b.s).slice(0, 50).map((x) => ({ type: 'cmd', ...x.c }));
    }
    if (mode === 'vaults') {
      const list = recentVaults.map((p) => ({ p, name: p.split('/').filter(Boolean).pop() }));
      const hits = (query ? list.map((v) => ({ v, s: fuzzy(query, v.name) ?? (fuzzy(query, v.p) != null ? fuzzy(query, v.p) + 50 : null) })).filter((x) => x.s != null).sort((a, b) => a.s - b.s).map((x) => x.v) : list)
        .map((v) => ({ type: 'vault', ...v, current: v.p === vault?.root }));
      return [...hits, { type: 'vault-open' }, { type: 'vault-new' }];
    }
    if (!query) {
      const seen = new Set();
      const recent = recentPaths.map((p) => files.find((f) => f.path === p)).filter(Boolean).slice(0, 8);
      recent.forEach((f) => seen.add(f.path));
      const rest = [...files].filter((f) => !seen.has(f.path)).sort((a, b) => b.mtime - a.mtime).slice(0, 40);
      return [
        ...(recent.length ? [{ type: 'group', label: 'Recently opened' }] : []),
        ...recent.map((f) => ({ type: 'file', f, recent: true })),
        ...(rest.length ? [{ type: 'group', label: 'Recently edited' }] : []),
        ...rest.map((f) => ({ type: 'file', f })),
      ];
    }
    const recentRank = new Map(recentPaths.map((p, i) => [p, i]));
    const items = files.map((f) => {
      let s = fuzzy(query, f.name);
      if (s == null) { const sp = fuzzy(query, f.path); s = sp != null ? sp + 50 : null; }
      if (s == null) return null;
      if (recentRank.has(f.path)) s -= 8 - Math.min(7, recentRank.get(f.path)); // nudge recent notes up
      return { f, s };
    }).filter(Boolean).sort((a, b) => a.s - b.s).slice(0, 40).map((x) => ({ type: 'file', f: x.f }));
    const exact = files.some((f) => f.name.toLowerCase() === query.toLowerCase());
    if (!exact) items.push({ type: 'create', name: query });
    return items;
  }, [mode, q, files, commands, recentPaths, recentVaults, vault]);

  const selectable = results.map((r, i) => (r.type === 'group' ? -1 : i)).filter((i) => i >= 0);
  // in the vault switcher, start on the first vault that isn't open, so ⌘⇧O ↵ flips between two vaults
  useEffect(() => {
    // (with only one vault, start on "Open a folder…" rather than the vault that's already open)
    const first = mode === 'vaults' && !q ? results.findIndex((r) => (r.type === 'vault' && !r.current) || r.type === 'vault-open') : -1;
    setSel(first >= 0 ? first : selectable[0] ?? 0);
  }, [q, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listRef.current?.querySelector('.is-sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const move = (d) => { const i = selectable.indexOf(sel); const n = selectable[Math.min(selectable.length - 1, Math.max(0, i + d))]; if (n != null) setSel(n); };

  const pick = (r, e) => {
    if (!r || r.type === 'group') return;
    onClose();
    if (r.type === 'cmd') r.run();
    else if (r.type === 'file') { if (e?.shiftKey && q.trim()) createDoc({ name: q.trim() }); else openDoc(r.f.path); }
    else if (r.type === 'create') createDoc({ name: r.name });
    else if (r.type === 'vault') onOpenVaultPath(r.p);
    else if (r.type === 'vault-open') onChooseVault();
    else if (r.type === 'vault-new') onCreateVault();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(results[sel], e); }
    else if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
      const r = results.filter((x) => x.type !== 'group')[Number(e.key) - 1];
      if (r) { e.preventDefault(); pick(r, e); }
    }
    else if (e.key === 'Backspace' && !q && mode !== 'files') setMode('files');
    else if (e.key === '>' && !q && mode === 'files') { e.preventDefault(); setMode('commands'); }
  };

  const placeholder = { files: 'Jump to a note, or type a new title', commands: 'Run a command', vaults: 'Switch vault' }[mode];
  const ModeIcon = { files: Search, commands: Command, vaults: FolderOpen }[mode];
  let n = 0;

  return createPortal(
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label={placeholder}>
        <div className="palette-input-row">
          <ModeIcon size={16} strokeWidth={1.7} />
          <input ref={inputRef} className="palette-input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={placeholder} aria-autocomplete="list" />
          {mode !== 'files' && <span className="palette-mode">{mode === 'commands' ? 'Commands' : 'Vaults'}</span>}
        </div>
        <div className="palette-list" ref={listRef} role="listbox">
          {results.length === 0 && <div className="palette-empty">{q ? `Nothing matches “${q}”.` : mode === 'files' ? 'No notes yet. Type a title and press Return to create one.' : 'Nothing here yet.'}</div>}
          {results.map((r, i) => {
            if (r.type === 'group') return <div key={i} className="palette-group">{r.label}</div>;
            const num = ++n;
            const hint = num <= 9 ? `⌘${num}` : null;
            return (
              <div key={i} role="option" aria-selected={i === sel} className={`palette-item${i === sel ? ' is-sel' : ''}`} onMouseMove={() => sel !== i && setSel(i)} onMouseDown={(e) => { e.preventDefault(); pick(r, e); }}>
                {r.type === 'cmd' && <><span className="palette-label">{r.label}</span>{r.hint && <kbd>{r.hint}</kbd>}</>}
                {r.type === 'file' && <>{r.recent ? <Clock size={14} strokeWidth={1.6} /> : <FileText size={14} strokeWidth={1.6} />}<span className="palette-label">{r.f.name}</span><span className="palette-sub">{r.f.folder}</span><span className="palette-time">{relTime(r.f.mtime)}</span></>}
                {r.type === 'create' && <><Plus size={14} strokeWidth={1.8} /><span className="palette-label">Create “{r.name}”</span></>}
                {r.type === 'vault' && <>
                  {r.current ? <FolderOpen size={14} strokeWidth={1.6} /> : <Folder size={14} strokeWidth={1.6} />}
                  <span className="palette-label">{r.name}</span><span className="palette-sub">{r.p.replace(/^\/Users\/[^/]+/, '~')}</span>
                  {r.current ? <span className="palette-time">current</span> : hint && <kbd>{hint}</kbd>}
                  {!r.current && <button className="icon-btn icon-btn-sm" aria-label={`Remove ${r.name} from this list`} title="Remove from list" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onForgetVault(r.p); }}><X size={12} /></button>}
                </>}
                {r.type === 'vault-open' && <><FolderOpen size={14} strokeWidth={1.6} /><span className="palette-label">Open a folder as a vault…</span></>}
                {r.type === 'vault-new' && <><FolderPlus size={14} strokeWidth={1.6} /><span className="palette-label">Create a new vault…</span></>}
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
          <span><kbd><CornerDownLeft size={10} /></kbd> {mode === 'commands' ? 'run' : 'open'}</span>
          {mode === 'files' && <span><kbd>⇧</kbd><kbd><CornerDownLeft size={10} /></kbd> create</span>}
          {mode === 'files' ? <span><kbd>&gt;</kbd> commands</span> : <span><kbd>⌫</kbd> notes</span>}
          {mode !== 'vaults' && <span className="flex" />}
          {mode !== 'vaults' && <span><kbd>⌘⇧O</kbd> vaults</span>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
