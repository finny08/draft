import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyTheme, resolveTheme, THEMES } from './lib/themes.js';
import { buildIndex, sanitizeName, WIKILINK_RE } from './lib/vault.js';
import { setAssetContext } from './lib/assets.js';
import Welcome from './components/Welcome.jsx';
import Sidebar from './components/Sidebar.jsx';
import Home from './components/Home.jsx';
import DocView from './components/DocView.jsx';
// rarely opened screens load on demand, keeping startup lean
const GraphView = lazy(() => import('./components/GraphView.jsx'));
const Settings = lazy(() => import('./components/Settings.jsx'));
import Palette from './components/Palette.jsx';
import { ToastHost, toast, PromptModal, IconButton } from './components/ui.jsx';
import ShortcutsModal from './components/ShortcutsModal.jsx';
import { PanelLeft } from 'lucide-react';

export const DEFAULT_SETTINGS = {
  theme: 'system', editorFont: 'Literata', fontSize: 18, lineHeight: 1.7, measure: 680, layout: 'pageless',
  spellcheck: true, smartQuotes: true, snapshotMinutes: 10, newNoteFolder: '', titleFromFilename: true,
  sidebarOpen: true, panelOpen: false, panelView: 'outline',
  focusFullscreen: true, dimParagraphs: false, typewriter: false, indentParagraphs: false, focusStyle: 'page', focusGoal: null,
};

const MAX_RECENT = 12;

export default function App() {
  const [booted, setBooted] = useState(false);
  const [vault, setVault] = useState(null); // { root, name, folders, attachments }
  const [files, setFiles] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [recentVaults, setRecentVaults] = useState([]);
  const [missingVaults, setMissingVaults] = useState([]); // recent vault folders that aren't there right now
  const [vaultState, setVaultState] = useState({}); // { [root]: { last, recent: [] } }
  const [route, setRoute] = useState({ view: 'home' });
  const [palette, setPalette] = useState(null); // 'files' | 'commands' | 'vaults' | null
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [prompt, setPrompt] = useState(null);
  const [focus, setFocus] = useState(false);
  // a focus session spans every note you write in until you leave focus mode
  const [session, setSession] = useState(null); // { startAt, written, goal: { type: 'words'|'time', value, startAt } | null }
  const [fullscreen, setFullscreen] = useState(false);
  const backStack = useRef([]); const fwdStack = useRef([]);
  const docApi = useRef(null); // exposed by DocView for palette commands
  const appRef = useRef(null);
  const focusOwnsFullscreen = useRef(false);
  const vaultRootRef = useRef(null); // the open vault, for filtering late watcher events
  const switching = useRef(false);

  // ---------- boot: reopen the last vault straight at the last note ----------
  useEffect(() => {
    (async () => {
      // config, the vault scan (already running since launch) and window state, all at once
      const [cfg, scanResult, fs] = await Promise.all([
        window.api.config.get(),
        window.api.vault.scan().catch(() => null),
        window.api.isFullScreen().catch(() => false),
      ]);
      const s = { ...DEFAULT_SETTINGS, ...(cfg.settings || {}) };
      setSettings(s); applyTheme(s.theme);
      setRecentVaults(cfg.recentVaults || []);
      setMissingVaults(cfg.missingVaults || []);
      const vs = cfg.vaultState || {};
      setVaultState(vs);
      if (cfg.vaultPath && scanResult) {
        vaultRootRef.current = scanResult.root;
        loadScan(scanResult);
        setRoute(startRoute(scanResult, vs));
      }
      setFullscreen(fs);
      setBooted(true);
    })();
  }, []);

  useEffect(() => window.api.onFullScreen((v) => {
    setFullscreen(v);
    if (!v) focusOwnsFullscreen.current = false;
  }), []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => settings.theme === 'system' && applyTheme('system');
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [settings.theme]);

  function startRoute(scan, vs) {
    const last = vs[scan.root]?.last;
    return last && scan.files.some((f) => f.path === last) ? { view: 'doc', path: last } : { view: 'home' };
  }

  function loadScan(scan) {
    setVault({ root: scan.root, name: scan.name, folders: scan.folders, attachments: scan.attachments });
    setFiles(scan.files);
    setAssetContext({ attachments: scan.attachments });
  }

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.theme) applyTheme(patch.theme);
      window.api.config.set({ settings: next });
      return next;
    });
  }, []);

  // ---------- remember what was open, per vault ----------
  useEffect(() => {
    if (!vault || route.view !== 'doc' || !route.path) return;
    setVaultState((prev) => {
      const cur = prev[vault.root] || {};
      const recent = [route.path, ...(cur.recent || []).filter((p) => p !== route.path)].slice(0, MAX_RECENT);
      if (cur.last === route.path && cur.recent?.[0] === route.path) return prev;
      const next = { ...prev, [vault.root]: { ...cur, last: route.path, recent } };
      window.api.config.set({ vaultState: next });
      return next;
    });
  }, [route.view, route.path, vault]);
  const recentPaths = useMemo(() => {
    const own = (vault && vaultState[vault.root]?.recent) || [];
    const existing = own.filter((p) => files.some((f) => f.path === p));
    return existing;
  }, [vault, vaultState, files]);

  // ---------- live vault events (edits from Obsidian, Finder, sync…) ----------
  useEffect(() => window.api.vault.onEvent((evt) => {
    if (evt.root && evt.root !== vaultRootRef.current) return; // left over from the vault we just switched away from
    if (evt.type === 'rescan') { loadScan(evt.data); return; }
    setFiles((prev) => {
      let next = prev;
      for (const e of evt.events) {
        if (e.type === 'upsert') {
          const i = next.findIndex((f) => f.path === e.file.path);
          if (i >= 0 && next[i].content === e.file.content) continue;
          next = i >= 0 ? next.map((f, j) => (j === i ? e.file : f)) : [...next, e.file];
        } else if (e.type === 'delete') {
          next = next.filter((f) => f.path !== e.path && !f.path.startsWith(e.path + '/'));
        }
      }
      return next;
    });
  }), []);

  const index = useMemo(() => buildIndex(files), [files]);

  // ---------- navigation ----------
  const navigate = useCallback((next, { replace = false } = {}) => {
    setRoute((cur) => {
      if (!replace && JSON.stringify(cur) !== JSON.stringify(next)) { backStack.current.push(cur); fwdStack.current = []; }
      return next;
    });
  }, []);
  const goBack = () => { const prev = backStack.current.pop(); if (prev) { fwdStack.current.push(route); setRoute(prev); } };
  const goForward = () => { const n = fwdStack.current.pop(); if (n) { backStack.current.push(route); setRoute(n); } };
  const openDoc = useCallback((path, extra = {}) => navigate({ view: 'doc', path, ...extra }), [navigate]);
  const currentFolder = route.view === 'doc' && route.path ? route.path.split('/').slice(0, -1).join('/') : '';

  // ---------- file operations ----------
  const upsertLocal = useCallback((rec) => setFiles((prev) => {
    const i = prev.findIndex((f) => f.path === rec.path);
    return i >= 0 ? prev.map((f, j) => (j === i ? { ...f, ...rec } : f)) : [...prev, rec];
  }), []);

  const createDoc = useCallback(async ({ folder = settings.newNoteFolder || '', name = 'Untitled', content = '', open = true } = {}) => {
    const rel = `${folder ? folder + '/' : ''}${sanitizeName(name) || 'Untitled'}.md`;
    const rec = await window.api.file.create(rel, content);
    upsertLocal(rec);
    if (open) openDoc(rec.path, { fresh: name === 'Untitled' });
    return rec;
  }, [settings.newNoteFolder, upsertLocal, openDoc]);

  const openLinkTarget = useCallback(async (target, fromPath) => {
    const [name, heading] = target.split('#');
    const resolved = index.resolve(name, fromPath);
    if (resolved) { openDoc(resolved, heading ? { heading } : {}); return; }
    // Obsidian behaviour: following an unresolved link creates the note
    const clean = name.trim();
    const folder = clean.includes('/') ? clean.split('/').slice(0, -1).join('/') : settings.newNoteFolder;
    const rec = await window.api.file.create(`${clean.includes('/') ? clean : (folder ? folder + '/' : '') + clean}.md`, '');
    upsertLocal(rec); openDoc(rec.path);
    toast(`Created “${rec.name}”`);
  }, [index, openDoc, settings.newNoteFolder, upsertLocal]);

  // Write any pending edits in the open note before something moves files around under it.
  const flushDoc = useCallback(async () => {
    if (route.view !== 'doc' || !docApi.current?.flush) return true;
    try { await docApi.current.flush(); return true; }
    catch (e) { toast(`Couldn’t save the open note: ${e.message}`, 'error'); return false; }
  }, [route.view]);

  const renamePath = useCallback(async (from, toName, { folder } = {}) => {
    const file = files.find((f) => f.path === from);
    const destFolder = folder ?? (file ? file.folder : from.split('/').slice(0, -1).join('/'));
    const clean = sanitizeName(toName);
    if (!clean) return from;
    const to = `${destFolder ? destFolder + '/' : ''}${clean}.md`;
    if (to === from) return from;
    if (!(await flushDoc())) return from;
    try { await window.api.file.rename(from, to); } catch (e) { toast(e.message, 'error'); return from; }
    // keep [[links]] pointing at the renamed note
    const oldName = from.replace(/\.md$/, '').split('/').pop();
    const oldPathNoExt = from.replace(/\.md$/, '');
    const newName = to.replace(/\.md$/, '').split('/').pop();
    const linkers = [...(index.backlinks.get(from)?.keys() || [])];
    let updated = 0;
    for (const p of linkers) {
      const f = files.find((x) => x.path === p); if (!f) continue;
      const next = f.content.replace(WIKILINK_RE, (m, bang, t, h = '', a) => {
        const tt = t.trim();
        if (tt.toLowerCase() !== oldName.toLowerCase() && tt.toLowerCase() !== oldPathNoExt.toLowerCase()) return m;
        const repl = tt.includes('/') ? to.replace(/\.md$/, '') : newName;
        return `${bang}[[${repl}${h}${a != null ? '|' + a : ''}]]`;
      });
      if (next !== f.content) { await window.api.file.write(p === from ? to : p, next); updated++; upsertLocal({ ...f, path: p === from ? to : p, content: next }); }
    }
    setFiles((prev) => prev.map((f) => (f.path === from ? { ...f, path: to, name: clean, folder: destFolder } : f)));
    setRoute((r) => (r.path === from ? { ...r, path: to } : r));
    if (vault) setVaultState((prev) => {
      const cur = prev[vault.root]; if (!cur) return prev;
      const next = { ...prev, [vault.root]: { last: cur.last === from ? to : cur.last, recent: (cur.recent || []).map((p) => (p === from ? to : p)) } };
      window.api.config.set({ vaultState: next });
      return next;
    });
    if (updated) toast(`Renamed. Updated links in ${updated} ${updated === 1 ? 'note' : 'notes'}.`);
    return to;
  }, [files, index, upsertLocal, vault, flushDoc]);

  const renameFolder = useCallback(async (from, toName) => {
    const clean = sanitizeName(toName);
    if (!clean) return from;
    const parent = from.split('/').slice(0, -1).join('/');
    const to = `${parent ? parent + '/' : ''}${clean}`;
    if (to === from) return from;
    if (!(await flushDoc())) return from;
    try { await window.api.file.renameFolder(from, to); } catch (e) { toast(e.message, 'error'); return from; }
    const move = (p) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
    // keep path-style links like [[Old folder/Note]] pointing at the right place
    const prefix = from.toLowerCase() + '/';
    let updated = 0;
    for (const f of files) {
      const next = f.content.replace(WIKILINK_RE, (m, bang, t, h = '', al) => (t.trim().toLowerCase().startsWith(prefix) ? `${bang}[[${to}/${t.trim().slice(from.length + 1)}${h}${al != null ? '|' + al : ''}]]` : m));
      if (next !== f.content) { await window.api.file.write(move(f.path), next); updated++; }
    }
    loadScan(await window.api.vault.scan());
    if (updated) toast(`Renamed. Updated links in ${updated} ${updated === 1 ? 'note' : 'notes'}.`);
    setRoute((r) => (r.path ? { ...r, path: move(r.path) } : r));
    backStack.current = backStack.current.map((r) => (r.path ? { ...r, path: move(r.path) } : r));
    fwdStack.current = fwdStack.current.map((r) => (r.path ? { ...r, path: move(r.path) } : r));
    if (vault) setVaultState((prev) => {
      const cur = prev[vault.root]; if (!cur) return prev;
      const next = { ...prev, [vault.root]: { last: cur.last && move(cur.last), recent: (cur.recent || []).map(move) } };
      window.api.config.set({ vaultState: next });
      return next;
    });
    if (settings.newNoteFolder && (settings.newNoteFolder === from || settings.newNoteFolder.startsWith(from + '/'))) updateSettings({ newNoteFolder: move(settings.newNoteFolder) });
    return to;
  }, [flushDoc, vault, files, settings.newNoteFolder, updateSettings]);

  const trashPath = useCallback(async (path) => {
    // flush first, or a pending save of the open note would bring it back after trashing
    if (route.path === path || route.path?.startsWith(path + '/')) await flushDoc();
    await window.api.file.trash(path);
    setFiles((prev) => prev.filter((f) => f.path !== path && !f.path.startsWith(path + '/')));
    setVault((v) => ({ ...v, folders: v.folders.filter((d) => d !== path && !d.startsWith(path + '/')) }));
    if (route.view === 'doc' && (route.path === path || route.path?.startsWith(path + '/'))) navigate({ view: 'home' }, { replace: true });
    toast('Moved to Trash');
  }, [route, navigate, flushDoc]);

  const duplicatePath = useCallback(async (path) => {
    const f = files.find((x) => x.path === path); if (!f) return;
    const rec = await window.api.file.create(`${f.folder ? f.folder + '/' : ''}${f.name} copy.md`, f.content);
    upsertLocal(rec); toast(`Duplicated as “${rec.name}”`);
  }, [files, upsertLocal]);

  const createFolder = useCallback((parent = '') => setPrompt({
    title: 'New folder', label: 'Folder name', initial: 'New folder', confirm: 'Create folder',
    onSubmit: async (name) => {
      const rel = await window.api.file.mkdir(`${parent ? parent + '/' : ''}${sanitizeName(name) || 'New folder'}`);
      setVault((v) => ({ ...v, folders: [...v.folders, rel] }));
    },
  }), []);

  const moveTo = useCallback(async (path, folder) => {
    const f = files.find((x) => x.path === path); if (!f) return;
    if (f.folder === folder) return;
    await renamePath(path, f.name, { folder });
  }, [files, renamePath]);

  const moveToFolder = useCallback((path) => setPrompt({
    title: 'Move to folder', label: 'Folder (leave empty for the vault root)', initial: path.split('/').slice(0, -1).join('/'), confirm: 'Move', options: ['', ...(vault?.folders || [])],
    onSubmit: async (folder) => {
      const clean = folder.replace(/^\/+|\/+$/g, '');
      if (clean && !vault.folders.includes(clean)) { await window.api.file.mkdir(clean); setVault((v) => ({ ...v, folders: [...v.folders, clean] })); }
      await moveTo(path, clean);
    },
  }), [vault, moveTo]);

  // ---------- vaults: switching should be instant and land where you left off ----------
  // Everything about the new vault is applied in one render, so there's no
  // frame showing the new vault with the old note (or a flash of Home).
  const applyVault = useCallback(async (scan) => {
    const cfg = await window.api.config.get();
    const vs = cfg.vaultState || {};
    vaultRootRef.current = scan.root;
    backStack.current = []; fwdStack.current = [];
    loadScan(scan);
    setRecentVaults(cfg.recentVaults || []);
    setMissingVaults(cfg.missingVaults || []);
    setVaultState(vs);
    setRoute(startRoute(scan, vs));
    setPalette(null);
  }, []);
  const refreshVaultList = useCallback(async () => {
    const cfg = await window.api.config.get();
    setRecentVaults(cfg.recentVaults || []);
    setMissingVaults(cfg.missingVaults || []);
  }, []);
  // One switch at a time, and only after the open note is safely on disk.
  const runSwitch = useCallback(async (load) => {
    if (switching.current) return;
    switching.current = true;
    try {
      if (!(await flushDoc())) return;
      const scan = await load();
      if (scan) await applyVault(scan);
    } catch (e) {
      const missing = /^MISSING:/.test(e.message) ? e.message.slice(8) : null;
      if (missing) {
        toast(`“${missing.split('/').filter(Boolean).pop()}” isn’t there any more. It may have been moved, renamed or be on a drive that isn’t connected.`, 'error');
        refreshVaultList();
      } else toast(`Couldn’t open that vault: ${e.message}`, 'error');
    } finally { switching.current = false; }
  }, [flushDoc, applyVault, refreshVaultList]);
  const switchVault = useCallback(() => runSwitch(() => window.api.vault.choose()), [runSwitch]);
  const openVaultPath = useCallback((dir) => {
    if (vault && dir === vault.root) return undefined;
    return runSwitch(() => window.api.vault.open(dir));
  }, [runSwitch, vault]);
  const createVault = useCallback(() => runSwitch(() => window.api.vault.create('Writing')), [runSwitch]);
  const forgetVault = useCallback(async (dir) => {
    const next = recentVaults.filter((p) => p !== dir);
    await window.api.config.set({ recentVaults: next });
    setRecentVaults(next);
  }, [recentVaults]);
  // the vaults worth offering: recent ones that exist right now
  const liveVaults = useMemo(() => recentVaults.filter((p) => !missingVaults.includes(p)), [recentVaults, missingVaults]);

  // ---------- focus mode ----------
  const toggleFocus = useCallback((on) => {
    setFocus((cur) => {
      const next = typeof on === 'boolean' ? on : !cur;
      if (next === cur) return cur;
      if (next) {
        const g = settings.focusGoal;
        setSession({ startAt: Date.now(), written: 0, goal: g ? { ...g, startAt: Date.now() } : null });
      } else {
        setSession(null);
      }
      if (next && settings.focusFullscreen && !fullscreen) { focusOwnsFullscreen.current = true; window.api.setFullScreen(true); }
      if (!next && focusOwnsFullscreen.current) { focusOwnsFullscreen.current = false; window.api.setFullScreen(false); }
      return next;
    });
  }, [settings.focusFullscreen, settings.focusGoal, fullscreen]);
  const addSessionWords = useCallback((delta) => setSession((s) => (s ? { ...s, written: s.written + delta } : s)), []);
  const setFocusGoal = useCallback((g) => {
    updateSettings({ focusGoal: g ? { type: g.type, value: g.value } : null }); // remembered for next time
    setSession((s) => (s ? { ...s, goal: g ? { ...g, startAt: Date.now() } : null } : s));
  }, [updateSettings]);
  useEffect(() => { if (route.view !== 'doc' && focus) toggleFocus(false); }, [route.view, focus, toggleFocus]);

  // hide the chrome while typing in focus mode; any mouse movement brings it back
  useEffect(() => {
    const el = appRef.current; if (!el) return undefined;
    if (!focus) { el.classList.remove('is-typing'); return undefined; }
    const onKey = (e) => { if (!e.metaKey && !e.ctrlKey && e.key.length === 1) el.classList.add('is-typing'); };
    const onMove = () => el.classList.remove('is-typing');
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousemove', onMove);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousemove', onMove); el.classList.remove('is-typing'); };
  }, [focus, booted, vault]);

  const toggleSidebar = useCallback(() => updateSettings({ sidebarOpen: !settings.sidebarOpen }), [settings.sidebarOpen, updateSettings]);
  const cycleTheme = useCallback(() => {
    const isDark = THEMES[resolveTheme(settings.theme)].dark;
    updateSettings({ theme: isDark ? 'paper' : 'dusk' });
  }, [settings.theme, updateSettings]);

  const openDaily = useCallback(() => {
    const d = new Date(); const name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const hit = index.resolve(name);
    if (hit) openDoc(hit); else createDoc({ folder: vault?.folders.includes('Journal') ? 'Journal' : '', name, content: '' });
  }, [index, openDoc, createDoc, vault]);

  // ---------- commands (palette, menu, shortcuts) ----------
  const commands = useMemo(() => {
    const inDoc = route.view === 'doc';
    const list = [
      { id: 'new-doc', label: 'New note', hint: '⌘N', run: () => createDoc({ folder: currentFolder || settings.newNoteFolder }) },
      { id: 'new-folder', label: 'New folder', run: () => createFolder(currentFolder) },
      { id: 'quick-open', label: 'Jump to a note…', hint: '⌘O', run: () => setPalette('files') },
      { id: 'vaults', label: 'Switch vault…', hint: '⌘⇧O', run: () => setPalette('vaults') },
      { id: 'home', label: 'Go home', hint: '⌘⇧H', run: () => navigate({ view: 'home' }) },
      { id: 'daily', label: 'Open today’s note', run: openDaily },
      { id: 'tags', label: 'Browse tags', run: () => navigate({ view: 'tags' }) },
      { id: 'graph', label: 'Open graph view', run: () => navigate({ view: 'graph' }) },
      { id: 'toggle-sidebar', label: settings.sidebarOpen ? 'Hide sidebar' : 'Show sidebar', hint: '⌘\\', run: toggleSidebar },
      { id: 'settings', label: 'Settings', hint: '⌘,', run: () => navigate({ view: 'settings' }) },
      { id: 'shortcuts', label: 'Keyboard shortcuts', hint: '⌘/', run: () => setShortcutsOpen(true) },
      { id: 'open-folder', label: 'Open a folder as a vault…', run: switchVault },
      { id: 'theme-next', label: 'Toggle light / dark', hint: '⌘⇧L', run: cycleTheme },
      ...Object.entries(THEMES).map(([id, t]) => ({ id: `theme-${id}`, label: `Theme: ${t.label}`, run: () => updateSettings({ theme: id }) })),
    ];
    if (inDoc && docApi.current) list.push(...docApi.current.commands());
    return list;
  }, [route, currentFolder, settings.newNoteFolder, settings.sidebarOpen, createDoc, createFolder, navigate, switchVault, openDaily, toggleSidebar, cycleTheme, updateSettings]);

  const runCommand = useCallback((id) => {
    if (id === 'palette') { setPalette('commands'); return; }
    if (id === 'quick-open') { setPalette('files'); return; }
    if (id === 'switch-vault') { setPalette('vaults'); return; }
    if (id === 'focus') { if (route.view === 'doc') toggleFocus(); return; }
    if (route.view === 'doc' && docApi.current?.handle(id)) return;
    commands.find((c) => c.id === id)?.run();
  }, [commands, route.view, toggleFocus]);

  useEffect(() => window.api.onMenu(runCommand), [runCommand]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && focus && !palette && !document.querySelector('.modal-backdrop, .floating')) { toggleFocus(false); return; }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      // ⌘K over selected text in the editor makes a link (DocView handles it); anywhere else it jumps
      const linking = k === 'k' && document.activeElement?.closest?.('.ProseMirror') && !window.getSelection()?.isCollapsed;
      if ((k === 'o' || k === 'k') && !e.shiftKey) { if (linking) return; e.preventDefault(); setPalette('files'); }
      else if (k === 'o' && e.shiftKey) { e.preventDefault(); setPalette('vaults'); }
      else if (k === 'p' && !e.shiftKey) { e.preventDefault(); setPalette('commands'); }
      else if (k === 'n' && !e.shiftKey) { e.preventDefault(); createDoc({ folder: currentFolder || settings.newNoteFolder }); }
      else if (k === 'h' && e.shiftKey && !e.altKey) { if (route.view !== 'doc') { e.preventDefault(); navigate({ view: 'home' }); } }
      else if (k === 'l' && e.shiftKey) { e.preventDefault(); cycleTheme(); }
      else if (k === 'f' && e.shiftKey) { if (route.view === 'doc') { e.preventDefault(); toggleFocus(); } }
      else if (e.key === '\\' && !e.altKey) { e.preventDefault(); toggleSidebar(); }
      else if (e.key === ',') { e.preventDefault(); navigate({ view: 'settings' }); }
      else if (e.key === '/') { e.preventDefault(); setShortcutsOpen(true); }
      else if (e.key === '[') { e.preventDefault(); goBack(); }
      else if (e.key === ']') { e.preventDefault(); goForward(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!booted) return <div className="boot" />;
  if (!vault) return <><Welcome recent={liveVaults} onOpen={switchVault} onCreate={createVault} onOpenPath={openVaultPath} /><ToastHost /></>;

  const shared = { files, index, vault, settings, updateSettings, navigate, openDoc, createDoc, renamePath, renameFolder, trashPath, duplicatePath, createFolder, moveToFolder, moveTo, route, recentPaths };
  const currentFile = route.view === 'doc' ? files.find((f) => f.path === route.path) : null;
  const showSidebar = settings.sidebarOpen && !focus;
  const sidebarToggle = !showSidebar && !focus ? <IconButton label="Show sidebar (⌘\)" onClick={toggleSidebar}><PanelLeft size={16} strokeWidth={1.6} /></IconButton> : null;

  return (
    <div ref={appRef} className={`app${showSidebar ? '' : ' sidebar-hidden'}${focus ? ' is-focus' : ''}${fullscreen ? ' is-fullscreen' : ''}`} data-focus-style={focus ? settings.focusStyle || 'page' : undefined}>
      {showSidebar && (
        <Sidebar key={vault.root} {...shared} recentVaults={liveVaults} currentPath={currentFile?.path} onToggle={toggleSidebar}
          openPalette={setPalette} onOpenVaultPath={openVaultPath} onChooseVault={switchVault} onCreateVault={createVault}
          openShortcuts={() => setShortcutsOpen(true)} cycleTheme={cycleTheme} />
      )}
      <main className="main">
        {route.view === 'doc' && currentFile ? (
          <DocView
            key={`${vault.root}\n${currentFile.path.toLowerCase()}`}
            file={currentFile}
            {...shared}
            docApi={docApi}
            onLocalWrite={upsertLocal}
            openLinkTarget={openLinkTarget}
            openPalette={setPalette}
            openShortcuts={() => setShortcutsOpen(true)}
            focus={focus}
            toggleFocus={toggleFocus}
            session={session}
            addSessionWords={addSessionWords}
            setFocusGoal={setFocusGoal}
            sidebarToggle={sidebarToggle}
          />
        ) : route.view === 'graph' ? (
          <Chrome sidebarToggle={sidebarToggle}><Suspense fallback={null}><GraphView {...shared} /></Suspense></Chrome>
        ) : route.view === 'settings' ? (
          <Chrome sidebarToggle={sidebarToggle}><Suspense fallback={null}><Settings {...shared} recentVaults={liveVaults} onSwitchVault={switchVault} onOpenVaultPath={openVaultPath} /></Suspense></Chrome>
        ) : (
          <Chrome sidebarToggle={sidebarToggle}><Home {...shared} openPalette={setPalette} openDaily={openDaily} /></Chrome>
        )}
      </main>
      {palette && (
        <Palette mode={palette} setMode={setPalette} files={files} index={index} commands={commands} recentPaths={recentPaths}
          vault={vault} recentVaults={liveVaults} onOpenVaultPath={openVaultPath} onChooseVault={switchVault} onCreateVault={createVault} onForgetVault={forgetVault}
          onClose={() => setPalette(null)} openDoc={openDoc} createDoc={createDoc} />
      )}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {prompt && <PromptModal {...prompt} onClose={() => setPrompt(null)} />}
      <ToastHost />
    </div>
  );
}

// Plain top bar for non-document views (keeps the window draggable).
function Chrome({ sidebarToggle, children }) {
  return (
    <>
      <header className="topbar">
        <div className="drag-strip" />
        <div className="topbar-left">{sidebarToggle}</div>
      </header>
      {children}
    </>
  );
}
