import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeft, SquarePen, Search, House, ChevronRight, ChevronsUpDown, Folder, FolderOpen, Plus, FolderPlus,
  Pencil, Copy, FolderInput, Eye, ExternalLink, Trash2, FilePlus, Settings as Cog, Sun, Moon, Keyboard,
} from 'lucide-react';
import { useMenu, ConfirmModal, IconButton } from './ui.jsx';
import { relTime } from '../lib/vault.js';

const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

export default function Sidebar(props) {
  const {
    files, vault, route, navigate, openDoc, createDoc, createFolder, renamePath, trashPath, duplicatePath, moveToFolder, moveTo,
    recentPaths, recentVaults, currentPath, renameFolder, onToggle, openPalette, onOpenVaultPath, onChooseVault, onCreateVault, openShortcuts, cycleTheme,
  } = props;
  const menu = useMenu();
  const [confirm, setConfirm] = useState(null);
  const [renaming, setRenaming] = useState(null); // path being renamed inline
  const [dropTarget, setDropTarget] = useState(null);
  const [showRecent, setShowRecent] = useState(() => store('draft.showRecent', true));
  const [showFiles, setShowFiles] = useState(() => store('draft.showFiles', true));
  useEffect(() => localStorage.setItem('draft.showRecent', JSON.stringify(showRecent)), [showRecent]);
  useEffect(() => localStorage.setItem('draft.showFiles', JSON.stringify(showFiles)), [showFiles]);

  // expanded folders are remembered per vault (the sidebar remounts when the vault changes)
  const openKey = `draft.open:${vault.root}`;
  const [open, setOpen] = useState(() => new Set(store(openKey, [])));
  useEffect(() => { localStorage.setItem(openKey, JSON.stringify([...open])); }, [open, openKey]);
  // reveal the open note in the tree
  useEffect(() => {
    if (!currentPath) return;
    const parts = currentPath.split('/').slice(0, -1);
    if (!parts.length) return;
    setOpen((s) => {
      const need = parts.map((_, i) => parts.slice(0, i + 1).join('/')).filter((p) => !s.has(p));
      return need.length ? new Set([...s, ...need]) : s;
    });
  }, [currentPath]);
  const toggle = (p) => setOpen((s) => { const n = new Set(s); n.has(p) ? n.delete(p) : n.add(p); return n; });

  const isDark = document.documentElement.dataset.mode === 'dark';
  const vaultName = (p) => p.split('/').filter(Boolean).pop();

  const vaultMenu = (e) => menu.open(e, [
    { heading: 'Vaults' },
    ...recentVaults.slice(0, 8).map((p) => ({ label: vaultName(p), icon: p === vault.root ? FolderOpen : Folder, checked: p === vault.root, run: () => onOpenVaultPath(p) })),
    { separator: true },
    { label: 'Switch vault…', icon: Search, hint: '⌘⇧O', run: () => openPalette('vaults') },
    { label: 'Open folder as vault…', icon: FolderOpen, run: onChooseVault },
    { label: 'New vault…', icon: FolderPlus, run: onCreateVault },
    { separator: true },
    { label: 'Reveal vault in Finder', icon: Eye, run: () => window.api.shell.reveal('.') },
  ], 'bottom-start');

  const fileMenu = (e, f) => menu.open(e, [
    { label: 'Rename', icon: Pencil, run: () => setRenaming(f.path) },
    { label: 'Duplicate', icon: Copy, run: () => duplicatePath(f.path) },
    { label: 'Move to…', icon: FolderInput, run: () => moveToFolder(f.path) },
    { separator: true },
    { label: 'Reveal in Finder', icon: Eye, run: () => window.api.shell.reveal(f.path) },
    { label: 'Open in Obsidian', icon: ExternalLink, run: () => window.api.shell.openInObsidian(f.path) },
    { separator: true },
    { label: 'Move to Trash', icon: Trash2, danger: true, run: () => setConfirm({ title: 'Move to Trash?', body: `“${f.name}” will be moved to the system Trash.`, confirm: 'Move to Trash', danger: true, onConfirm: () => trashPath(f.path) }) },
  ], e.type === 'contextmenu' ? 'bottom-start' : 'bottom-end');

  const folderMenu = (e, d) => menu.open(e, [
    { label: 'New note here', icon: FilePlus, run: () => { setOpen((s) => new Set([...s, d])); createDoc({ folder: d }); } },
    { label: 'New folder here', icon: FolderPlus, run: () => { setOpen((s) => new Set([...s, d])); createFolder(d); } },
    { label: 'Rename', icon: Pencil, run: () => setRenaming(`folder:${d}`) },
    { separator: true },
    { label: 'Reveal in Finder', icon: Eye, run: () => window.api.shell.reveal(d) },
    { separator: true },
    { label: 'Move folder to Trash', icon: Trash2, danger: true, run: () => setConfirm({ title: 'Move folder to Trash?', body: `“${d.split('/').pop()}” and everything inside it will be moved to the system Trash.`, confirm: 'Move to Trash', danger: true, onConfirm: () => trashPath(d) }) },
  ], e.type === 'contextmenu' ? 'bottom-start' : 'bottom-end');

  // ---------- tree ----------
  const tree = useMemo(() => {
    const root = { name: '', path: '', folders: new Map(), files: [] };
    const ensure = (p) => {
      let node = root;
      if (!p) return node;
      let acc = '';
      for (const seg of p.split('/')) {
        acc = acc ? `${acc}/${seg}` : seg;
        if (!node.folders.has(seg)) node.folders.set(seg, { name: seg, path: acc, folders: new Map(), files: [] });
        node = node.folders.get(seg);
      }
      return node;
    };
    vault.folders.forEach(ensure);
    files.forEach((f) => ensure(f.folder).files.push(f));
    return root;
  }, [files, vault.folders]);

  const dropProps = (folder) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes('application/x-draft-path')) { e.preventDefault(); e.stopPropagation(); setDropTarget(folder); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget((t) => (t === folder ? null : t)); },
    onDrop: (e) => {
      e.preventDefault(); e.stopPropagation(); setDropTarget(null);
      const p = e.dataTransfer.getData('application/x-draft-path');
      if (p) { moveTo(p, folder); if (folder) setOpen((s) => new Set([...s, folder])); }
    },
  });

  const renderNode = (node, depth) => (
    <>
      {[...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((d) => (
        <div key={d.path} {...dropProps(d.path)}>
          {renaming === `folder:${d.path}` ? (
            <div className="sb-row is-current" style={{ paddingLeft: 6 + depth * 12 }}>
              <ChevronRight size={13} strokeWidth={1.8} className={`tree-chev${open.has(d.path) ? ' open' : ''}`} />
              <InlineRename initial={d.name} onDone={async (v) => {
                setRenaming(null);
                if (!v || v === d.name) return;
                const to = await renameFolder(d.path, v);
                if (to && to !== d.path) setOpen((s) => new Set([...s].map((p) => (p === d.path || p.startsWith(d.path + '/') ? to + p.slice(d.path.length) : p))));
              }} />
            </div>
          ) : (
            <button className={`sb-row${dropTarget === d.path ? ' is-drop' : ''}`} style={{ paddingLeft: 6 + depth * 12 }}
              onClick={() => toggle(d.path)} onDoubleClick={() => setRenaming(`folder:${d.path}`)} onContextMenu={(e) => folderMenu(e, d.path)} aria-expanded={open.has(d.path)}>
              <ChevronRight size={13} strokeWidth={1.8} className={`tree-chev${open.has(d.path) ? ' open' : ''}`} />
              <span className="sb-row-name">{d.name}</span>
            </button>
          )}
          {open.has(d.path) && renderNode(d, depth + 1)}
        </div>
      ))}
      {[...node.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((f) => (
        renaming === f.path ? (
          <div key={f.path} className="sb-row is-current" style={{ paddingLeft: 25 + depth * 12 }}>
            <InlineRename initial={f.name} onDone={async (v) => { setRenaming(null); if (v && v !== f.name) await renamePath(f.path, v); }} />
          </div>
        ) : (
          <button key={f.path} className={`sb-row${f.path === currentPath ? ' is-current' : ''}`} style={{ paddingLeft: 25 + depth * 12 }}
            draggable onDragStart={(e) => { e.dataTransfer.setData('application/x-draft-path', f.path); e.dataTransfer.effectAllowed = 'move'; }}
            onClick={() => openDoc(f.path)} onDoubleClick={() => setRenaming(f.path)} onContextMenu={(e) => fileMenu(e, f)}>
            <span className="sb-row-name">{f.name}</span>
          </button>
        )
      ))}
    </>
  );

  // the open note is already highlighted in the tree, so Recent lists the others
  const recent = recentPaths.filter((p) => p !== currentPath).slice(0, 6).map((p) => files.find((f) => f.path === p)).filter(Boolean);
  const newHere = () => createDoc({ folder: currentPath ? currentPath.split('/').slice(0, -1).join('/') : '' });

  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="sb-top">
        <div className="drag-strip" />
        <IconButton label="Hide sidebar (⌘\)" onClick={onToggle}><PanelLeft size={16} strokeWidth={1.6} /></IconButton>
        <IconButton label="New note (⌘N)" onClick={newHere}><SquarePen size={16} strokeWidth={1.6} /></IconButton>
      </div>

      <button className="sb-vault" onClick={vaultMenu} title={vault.root}>
        <span className="sb-vault-badge">{vault.name.slice(0, 1)}</span>
        <span className="sb-vault-name">{vault.name}</span>
        <ChevronsUpDown size={14} strokeWidth={1.6} />
      </button>

      <div className="sb-actions">
        <button className="sb-action" onClick={() => openPalette('files')}><Search size={15} strokeWidth={1.7} /><span>Jump to…</span><kbd>⌘O</kbd></button>
        <button className={`sb-action${route.view === 'home' || route.view === 'tags' ? ' is-active' : ''}`} onClick={() => navigate({ view: 'home' })}><House size={15} strokeWidth={1.7} /><span>Home</span></button>
      </div>

      <div className="sb-scroll">
        {recent.length > 0 && (
          <>
            <div className="sb-head"><button className="sb-head-btn" onClick={() => setShowRecent(!showRecent)}>Recent</button></div>
            {showRecent && recent.map((f) => (
              <button key={f.path} className="sb-row" style={{ paddingLeft: 8 }} onClick={() => openDoc(f.path)} onContextMenu={(e) => fileMenu(e, f)} title={f.path}>
                <span className="sb-row-name">{f.name}</span>
                <span className="sb-row-meta">{relTime(f.mtime)}</span>
              </button>
            ))}
          </>
        )}

        <div className={`sb-head${dropTarget === '' ? ' is-drop' : ''}`} {...dropProps('')}>
          <button className="sb-head-btn" onClick={() => setShowFiles(!showFiles)}>Files</button>
          <IconButton className="icon-btn-sm" label="New note" onClick={() => createDoc({ folder: '' })}><Plus size={14} strokeWidth={1.8} /></IconButton>
          <IconButton className="icon-btn-sm" label="New folder" onClick={() => createFolder('')}><FolderPlus size={14} strokeWidth={1.6} /></IconButton>
        </div>
        {showFiles && (
          <div {...dropProps('')} className={dropTarget === '' ? 'sb-root-drop' : ''}>
            {files.length === 0 && vault.folders.length === 0 ? <div className="empty">No notes yet. Press ⌘N to start one.</div> : renderNode(tree, 0)}
          </div>
        )}
      </div>

      <div className="sb-foot">
        <IconButton label="Settings (⌘,)" active={route.view === 'settings'} onClick={() => navigate({ view: 'settings' })}><Cog size={15} strokeWidth={1.6} /></IconButton>
        <IconButton label={isDark ? 'Light theme (⌘⇧L)' : 'Dark theme (⌘⇧L)'} onClick={cycleTheme}>{isDark ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />}</IconButton>
        <IconButton label="Keyboard shortcuts (⌘/)" onClick={openShortcuts}><Keyboard size={15} strokeWidth={1.6} /></IconButton>
        <span className="flex" />
        <span className="sb-count">{files.length} {files.length === 1 ? 'note' : 'notes'}</span>
      </div>
      {menu.node}
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
    </aside>
  );
}

function InlineRename({ initial, onDone }) {
  const ref = useRef(null);
  const done = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const finish = (v) => { if (done.current) return; done.current = true; onDone(v); };
  return (
    <input ref={ref} className="sb-rename" defaultValue={initial} aria-label="New name"
      onBlur={(e) => finish(e.target.value.trim())}
      onKeyDown={(e) => { if (e.key === 'Enter') finish(e.currentTarget.value.trim()); if (e.key === 'Escape') finish(null); }} />
  );
}
