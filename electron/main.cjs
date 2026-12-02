// Draft — Electron main process.
// The vault is a plain folder of Markdown files (Obsidian-compatible).
// App-only data (alternates, version history, comments, per-doc prefs) lives in
// <vault>/.draft/, which Obsidian ignores because it is a dot-folder.

const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu, nativeTheme, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const isDev = !!process.env.VITE_DEV_SERVER_URL;
// testing: keep settings in a throwaway folder instead of the real one
if (process.env.DRAFT_USER_DATA) app.setPath('userData', process.env.DRAFT_USER_DATA);
const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');
const META_DIR = '.draft';
const LEGACY_META_DIR = '.quire'; // this app used to be called Quire

// Carry settings over from the Quire era the first time Draft runs.
(function migrateLegacyConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) return;
    const legacy = path.join(app.getPath('appData'), 'Quire', 'config.json');
    if (!fs.existsSync(legacy)) return;
    const cfg = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    const themeMap = { light: 'paper', sepia: 'sepia', dark: 'dusk', ultraDark: 'graphite' };
    if (cfg.settings) {
      cfg.settings.theme = themeMap[cfg.settings.theme] || 'system';
      if (cfg.settings.fontSize === 16) cfg.settings.fontSize = 18;
      if (cfg.settings.lineHeight === 1.6) cfg.settings.lineHeight = 1.7;
    }
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (err) { console.error('config migration failed', err); }
})();

protocol.registerSchemesAsPrivileged([
  { scheme: 'draft', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let win = null;
let focusFullScreen = false; // full screen entered by focus mode isn't remembered as the window state
let vaultRoot = null;
let watcher = null;

// ---------- config ----------
function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { return {}; }
}
function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2));
  return next;
}

// ---------- path helpers ----------
const toPosix = (p) => p.split(path.sep).join('/');
function abs(rel) {
  if (!vaultRoot) throw new Error('No vault is open.');
  const full = path.resolve(vaultRoot, rel || '');
  if (full !== vaultRoot && !full.startsWith(vaultRoot + path.sep)) throw new Error('Path escapes the vault.');
  return full;
}
const metaPath = (kind, rel, ext = '.json') => abs(path.join(META_DIR, kind, rel.replace(/\.md$/i, '') + ext));
const draftsDir = (rel) => abs(path.join(META_DIR, 'drafts', rel.replace(/\.md$/i, '')));

async function atomicWrite(full, content) {
  await fsp.mkdir(path.dirname(full), { recursive: true });
  const tmp = full + '.draft-tmp-' + process.pid;
  await fsp.writeFile(tmp, content, 'utf8');
  await fsp.rename(tmp, full);
}
async function readJSON(full, fallback) {
  try { return JSON.parse(await fsp.readFile(full, 'utf8')); } catch { return fallback; }
}
async function exists(full) {
  try { await fsp.access(full); return true; } catch { return false; }
}
async function uniquePath(rel) {
  const ext = path.extname(rel);
  const base = rel.slice(0, rel.length - ext.length);
  let candidate = rel; let n = 1;
  while (await exists(abs(candidate))) candidate = `${base} ${n++}${ext}`;
  return candidate;
}

// ---------- vault scan ----------
const IGNORE_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash', META_DIR, LEGACY_META_DIR]);

async function fileRecord(rel, withContent = true) {
  const full = abs(rel);
  const st = await fsp.stat(full);
  return {
    path: rel,
    name: path.basename(rel, path.extname(rel)),
    ext: path.extname(rel).slice(1).toLowerCase(),
    folder: toPosix(path.dirname(rel)) === '.' ? '' : toPosix(path.dirname(rel)),
    mtime: st.mtimeMs,
    ctime: st.birthtimeMs || st.ctimeMs,
    size: st.size,
    content: withContent ? await fsp.readFile(full, 'utf8') : undefined,
  };
}

// Walk the folder tree first (cheap), then read every note in parallel.
async function scanVault() {
  const root = vaultRoot;
  const md = []; const folders = []; const attachments = [];
  async function walk(dirRel) {
    let entries;
    try { entries = await fsp.readdir(abs(dirRel), { withFileTypes: true }); } catch { return; }
    const subdirs = [];
    for (const e of entries) {
      if (e.name.startsWith('.') || IGNORE_DIRS.has(e.name)) continue;
      const rel = dirRel ? `${dirRel}/${e.name}` : e.name;
      if (e.isDirectory()) { folders.push(rel); subdirs.push(rel); }
      else if (/\.md$/i.test(e.name)) md.push(rel);
      else if (/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(e.name)) attachments.push(rel);
    }
    await Promise.all(subdirs.map(walk));
  }
  await walk('');
  const files = new Array(md.length);
  let next = 0;
  const worker = async () => {
    while (next < md.length) {
      const i = next++;
      try { files[i] = await fileRecord(md[i]); } catch { files[i] = null; } // vanished mid-scan
    }
  };
  await Promise.all(Array.from({ length: Math.min(48, md.length) }, worker));
  return { root, name: path.basename(root), files: files.filter(Boolean), folders, attachments };
}

// The last vault starts scanning the moment the app launches, in parallel with
// the window loading; the renderer's first scan request picks up that result.
let prefetchedScan = null;

// ---------- watcher ----------
function startWatcher() {
  stopWatcher();
  if (!vaultRoot) return;
  const root = vaultRoot;
  const pending = new Set();
  let timer = null;
  try {
    watcher = fs.watch(vaultRoot, { recursive: true }, (_evt, filename) => {
      if (!filename) return;
      const rel = toPosix(filename);
      if (rel.split('/').some((seg) => seg.startsWith('.') || IGNORE_DIRS.has(seg))) return;
      if (rel.includes('.draft-tmp-')) return;
      pending.add(rel);
      clearTimeout(timer);
      timer = setTimeout(flush, 120);
    });
  } catch (err) { console.error('watch failed', err); }

  async function flush() {
    if (root !== vaultRoot) return; // the user switched vaults; these changes belong to the old one
    const batch = [...pending]; pending.clear();
    const events = []; let structural = false;
    for (const rel of batch) {
      const full = abs(rel);
      let st = null;
      try { st = await fsp.stat(full); } catch { /* gone */ }
      if (!st) { events.push({ type: 'delete', path: rel }); if (!/\.md$/i.test(rel)) structural = true; continue; }
      if (st.isDirectory()) { structural = true; continue; }
      if (/\.md$/i.test(rel)) events.push({ type: 'upsert', file: await fileRecord(rel) });
      else structural = true;
    }
    if (!win || win.isDestroyed() || root !== vaultRoot) return;
    if (structural) win.webContents.send('vault:event', { type: 'rescan', root, data: await scanVault() });
    else if (events.length) win.webContents.send('vault:event', { type: 'batch', root, events });
  }
}
function stopWatcher() { if (watcher) { watcher.close(); watcher = null; } }

// A vault folder that has been moved, renamed or is on an unplugged drive.
function isFolder(dir) { try { return fs.statSync(dir).isDirectory(); } catch { return false; } }

// Rename a vault's old .quire folder to .draft so history and comments come along.
async function migrateVaultMeta(root) {
  const oldDir = path.join(root, LEGACY_META_DIR);
  const newDir = path.join(root, META_DIR);
  if ((await exists(oldDir)) && !(await exists(newDir))) await fsp.rename(oldDir, newDir).catch(() => {});
}

async function openVault(dir) {
  const target = path.resolve(dir);
  // never create a missing vault folder by accident (mkdir -p below would)
  if (!isFolder(target)) throw new Error(`MISSING:${target}`);
  vaultRoot = target;
  await migrateVaultMeta(vaultRoot);
  await fsp.mkdir(path.join(vaultRoot, META_DIR), { recursive: true });
  const cfg = readConfig();
  const recent = [vaultRoot, ...(cfg.recentVaults || []).filter((v) => v !== vaultRoot)].slice(0, 8);
  writeConfig({ vaultPath: vaultRoot, recentVaults: recent });
  startWatcher();
  return scanVault();
}

// ---------- sample vault ----------
async function seedVault(dir) {
  const notes = {
    'Start here.md': `# Start here\n\nThis folder is your vault. Every document is a plain Markdown file, so you can open the same folder in Obsidian, edit it in any text editor, or sync it however you like.\n\n## Linking\n\nType two square brackets to link another note, like [[Story ideas]] or [[Characters/Mara Vell|Mara]]. Links that point at notes which don't exist yet are shown dimmed, and opening one creates it.\n\nTags work too: #writing #getting-started\n\n## Drafts and versions\n\nUse **Drafts** on the left to try a new version of a scene without touching the main document. Use **Version history** on the right to save named checkpoints and roll back.\n\n## Shortcuts\n\n- ⌘O opens any note by name\n- ⌘P opens the command list\n- ⌘⇧F enters focus mode\n- ⌘F finds and replaces\n\n> [!tip] Obsidian syntax is preserved\n> Callouts, ==highlights==, %%hidden comments%%, tasks and tables survive round-trips untouched.\n\n- [x] Open the vault\n- [ ] Write something\n`,
    'Story ideas.md': `---\nstatus: brainstorm\n---\n# Story ideas\n\nA lighthouse keeper who receives letters from a ship that sank forty years ago. #fiction\n\nThe keeper is [[Characters/Mara Vell]]. The letters arrive on the [[Tide tables|spring tides]] only.\n\n| Idea | Length | Mood |\n| --- | --- | --- |\n| The lighthouse | Novella | Eerie |\n| Salt orchard | Short | Warm |\n`,
    'Characters/Mara Vell.md': `# Mara Vell\n\nSixty-one. Keeps the light on Inishvar because nobody else will. Writes back to the letters in pencil so she can erase her answers.\n\nAppears in [[Story ideas]].\n\n#character #fiction\n`,
    'Journal/2026-10-25.md': `# Saturday\n\nWrote 900 words of the lighthouse piece. The second letter scene finally works when Mara refuses to read it aloud.\n\n#journal\n`,
  };
  for (const [rel, body] of Object.entries(notes)) {
    const full = path.join(dir, rel);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    if (!(await exists(full))) await fsp.writeFile(full, body, 'utf8');
  }
}

// ---------- IPC ----------
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { ok: true, value: await fn(...args) }; }
    catch (err) { return { ok: false, error: err.message || String(err) }; }
  });
}

handle('config:get', async () => {
  const cfg = readConfig();
  const missingVaults = (cfg.recentVaults || []).filter((p) => !isFolder(p));
  return { ...cfg, missingVaults, platform: process.platform, documents: app.getPath('documents') };
});
handle('config:set', async (patch) => writeConfig(patch));

handle('vault:choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open a folder as your vault', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return openVault(r.filePaths[0]);
});
handle('vault:create', async (name) => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose where to create the vault', properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') });
  if (r.canceled || !r.filePaths[0]) return null;
  // pick a fresh folder name so example notes never land inside an existing folder
  const base = path.join(r.filePaths[0], (name || 'Draft').replace(/[\\/:*?"<>|]/g, '-'));
  let dir = base; let n = 2;
  while (await exists(dir)) dir = `${base} ${n++}`;
  await fsp.mkdir(dir, { recursive: true });
  await seedVault(dir);
  return openVault(dir);
});
handle('vault:open', async (dir) => openVault(dir));
handle('vault:scan', async () => {
  if (prefetchedScan && prefetchedScan.root === vaultRoot) { const p = prefetchedScan.promise; prefetchedScan = null; return p; }
  prefetchedScan = null;
  return scanVault();
});

handle('file:read', async (rel) => fsp.readFile(abs(rel), 'utf8'));
// `root` (optional) is the vault the caller thinks is open. A save that was in
// flight while the user switched vaults must not land in the new vault.
function assertRoot(root) {
  if (root && path.resolve(root) !== vaultRoot) throw new Error('That note belongs to a vault that is no longer open, so it was not saved here.');
}
handle('file:write', async (rel, content, root) => { assertRoot(root); await atomicWrite(abs(rel), content); return fileRecord(rel, false); });
handle('file:create', async (rel, content = '') => {
  const target = await uniquePath(rel);
  await atomicWrite(abs(target), content);
  return fileRecord(target);
});
handle('file:rename', async (from, to) => {
  if (from === to) return to;
  // case-only renames ("chapter one" → "Chapter One") hit the same file on macOS
  const caseOnly = from.toLowerCase() === to.toLowerCase();
  if (!caseOnly && (await exists(abs(to)))) throw new Error(`“${to.replace(/\.md$/i, '')}” already exists.`);
  await fsp.mkdir(path.dirname(abs(to)), { recursive: true });
  await fsp.rename(abs(from), abs(to));
  // carry sidecar data along with the document
  for (const kind of ['meta', 'history']) {
    const a = metaPath(kind, from); const b = metaPath(kind, to);
    if (await exists(a)) { await fsp.mkdir(path.dirname(b), { recursive: true }); await fsp.rename(a, b); }
  }
  if (await exists(draftsDir(from))) { await fsp.mkdir(path.dirname(draftsDir(to)), { recursive: true }); await fsp.rename(draftsDir(from), draftsDir(to)); }
  return to;
});
// Renaming a folder carries along the hidden history, comments and alternates of every note inside it.
handle('folder:rename', async (from, to) => {
  if (from === to) return to;
  const caseOnly = from.toLowerCase() === to.toLowerCase();
  if (!caseOnly && (await exists(abs(to)))) throw new Error(`A folder called “${to.split('/').pop()}” already exists there.`);
  await fsp.rename(abs(from), abs(to));
  for (const kind of ['meta', 'history', 'drafts']) {
    const a = abs(path.join(META_DIR, kind, from)); const b = abs(path.join(META_DIR, kind, to));
    if (await exists(a)) { await fsp.mkdir(path.dirname(b), { recursive: true }); await fsp.rename(a, b); }
  }
  return to;
});
handle('file:trash', async (rel) => { await shell.trashItem(abs(rel)); return true; });
handle('folder:create', async (rel) => { const t = await uniquePath(rel); await fsp.mkdir(abs(t), { recursive: true }); return t; });
handle('asset:save', async (noteRel, name, bytes) => {
  const safe = name.replace(/[\\/:*?"<>|]/g, '-');
  const rel = await uniquePath(`attachments/${safe}`);
  await fsp.mkdir(path.dirname(abs(rel)), { recursive: true });
  await fsp.writeFile(abs(rel), Buffer.from(bytes));
  return rel;
});

// sidecar meta: comments, per-doc formatting prefs
handle('meta:get', async (rel) => readJSON(metaPath('meta', rel), {}));
handle('meta:set', async (rel, data) => { await atomicWrite(metaPath('meta', rel), JSON.stringify(data, null, 2)); return true; });

// version history
handle('history:list', async (rel) => readJSON(metaPath('history', rel), []));
handle('history:add', async (rel, version) => {
  const list = await readJSON(metaPath('history', rel), []);
  const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), ...version };
  list.unshift(entry);
  // keep every named version, cap automatic ones
  let autos = 0;
  const kept = list.filter((v) => !v.auto || ++autos <= 60);
  await atomicWrite(metaPath('history', rel), JSON.stringify(kept));
  return entry;
});
handle('history:update', async (rel, id, patch) => {
  const list = await readJSON(metaPath('history', rel), []);
  const next = list.map((v) => (v.id === id ? { ...v, ...patch } : v));
  await atomicWrite(metaPath('history', rel), JSON.stringify(next));
  return true;
});
handle('history:remove', async (rel, id) => {
  const list = await readJSON(metaPath('history', rel), []);
  await atomicWrite(metaPath('history', rel), JSON.stringify(list.filter((v) => v.id !== id)));
  return true;
});

// alternates are real Markdown files in .draft/drafts/<doc>/<name>.md
handle('drafts:list', async (rel) => {
  const dir = draftsDir(rel);
  if (!(await exists(dir))) return [];
  const names = (await fsp.readdir(dir)).filter((n) => n.endsWith('.md'));
  const out = [];
  for (const n of names) {
    const full = path.join(dir, n); const st = await fsp.stat(full);
    out.push({ name: n.slice(0, -3), content: await fsp.readFile(full, 'utf8'), mtime: st.mtimeMs, ctime: st.birthtimeMs });
  }
  return out.sort((a, b) => a.ctime - b.ctime);
});
handle('drafts:write', async (rel, name, content, root) => { assertRoot(root); await atomicWrite(path.join(draftsDir(rel), name + '.md'), content); return true; });
handle('drafts:create', async (rel, name, content) => {
  const dir = draftsDir(rel); await fsp.mkdir(dir, { recursive: true });
  let n = name; let i = 2;
  while (await exists(path.join(dir, n + '.md'))) n = `${name} ${i++}`;
  await fsp.writeFile(path.join(dir, n + '.md'), content, 'utf8');
  return n;
});
handle('drafts:rename', async (rel, from, to) => { await fsp.rename(path.join(draftsDir(rel), from + '.md'), path.join(draftsDir(rel), to + '.md')); return to; });
handle('drafts:delete', async (rel, name) => { await shell.trashItem(path.join(draftsDir(rel), name + '.md')); return true; });

// export & system
handle('export:save', async ({ defaultName, format, content, html }) => {
  const filters = { md: [{ name: 'Markdown', extensions: ['md'] }], html: [{ name: 'HTML', extensions: ['html'] }], txt: [{ name: 'Plain text', extensions: ['txt'] }], pdf: [{ name: 'PDF', extensions: ['pdf'] }] }[format];
  const r = await dialog.showSaveDialog(win, { defaultPath: `${defaultName}.${format}`, filters });
  if (r.canceled || !r.filePath) return null;
  if (format === 'pdf') {
    const pdfWin = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await pdfWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const data = await pdfWin.webContents.printToPDF({ printBackground: true, pageSize: 'Letter', margins: { marginType: 'default' } });
    pdfWin.destroy();
    await fsp.writeFile(r.filePath, data);
  } else {
    await fsp.writeFile(r.filePath, format === 'html' ? html : content, 'utf8');
  }
  return r.filePath;
});
handle('shell:reveal', async (rel) => { shell.showItemInFolder(abs(rel)); return true; });
handle('shell:openExternal', async (url) => { if (/^(https?|mailto|obsidian):/i.test(url)) await shell.openExternal(url); return true; });
handle('shell:openInObsidian', async (rel) => {
  await shell.openExternal(`obsidian://open?path=${encodeURIComponent(abs(rel))}`);
  return true;
});
handle('spell:add', async (w) => { win.webContents.session.addWordToSpellCheckerDictionary(w); return true; });
handle('app:setNativeTheme', async (mode, bg) => {
  nativeTheme.themeSource = mode;
  // remember the theme's background so the next launch opens in it, with no flash
  if (bg && /^#[0-9a-f]{6}$/i.test(bg)) {
    if (readConfig().windowBg !== bg) writeConfig({ windowBg: bg, windowMode: mode });
    if (win && !win.isDestroyed()) win.setBackgroundColor(bg);
  }
  return true;
});
// focus mode can take the window full screen, like Word's focus view
handle('app:setFullScreen', async (on) => {
  if (!win || win.isDestroyed()) return false;
  focusFullScreen = !!on;
  if (win.isFullScreen() !== !!on) win.setFullScreen(!!on);
  return true;
});
handle('app:isFullScreen', async () => !!(win && win.isFullScreen()));

// ---------- window ----------
// Remember size, position and zoom (title-bar double-click) between launches.
function loadWindowState() {
  const saved = readConfig().windowState || {};
  const state = { width: 1440, height: 920, ...saved };
  // drop a saved position that no longer lands on any connected display
  if (state.x != null && state.y != null) {
    const visible = screen.getAllDisplays().some(({ workArea: a }) => state.x < a.x + a.width - 100 && state.x + state.width > a.x + 100 && state.y >= a.y - 20 && state.y < a.y + a.height - 100);
    if (!visible) { delete state.x; delete state.y; }
  }
  return state;
}
function trackWindowState(w) {
  let timer = null;
  const save = () => {
    if (w.isDestroyed()) return;
    const maximized = w.isMaximized();
    const fullScreen = w.isFullScreen() && !focusFullScreen;
    // keep the un-zoomed size so un-zooming next time returns to it
    const { x, y, width, height } = maximized || fullScreen ? w.getNormalBounds() : w.getBounds();
    writeConfig({ windowState: { x, y, width, height, maximized, fullScreen } });
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 300); };
  for (const evt of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) w.on(evt, later);
  w.on('close', () => { clearTimeout(timer); save(); });
}

function createWindow() {
  const state = loadWindowState();
  win = new BrowserWindow({
    x: state.x, y: state.y, width: state.width, height: state.height, minWidth: 900, minHeight: 600,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 16 },
    backgroundColor: readConfig().windowBg || (nativeTheme.shouldUseDarkColors ? '#262624' : '#faf9f5'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      v8CacheOptions: 'bypassHeatCheck', // cache compiled code from the first run, so later launches skip it
    },
  });
  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize();
    win.show();
    if (state.fullScreen) win.setFullScreen(true);
    trackWindowState(win);
  });
  win.on('enter-full-screen', () => win.webContents.send('app:fullscreen', true));
  win.on('leave-full-screen', () => { focusFullScreen = false; win.webContents.send('app:fullscreen', false); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(process.env.VITE_DEV_SERVER_URL || 'file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });

  // spelling suggestions + standard edit menu on right-click
  win.webContents.on('context-menu', (_e, params) => {
    const items = [];
    if (params.misspelledWord) {
      for (const s of params.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (!params.dictionarySuggestions.length) items.push({ label: 'No suggestions', enabled: false });
      items.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
      items.push({ type: 'separator' });
    }
    if (params.isEditable || params.selectionText) {
      items.push({ role: 'cut', enabled: params.editFlags.canCut }, { role: 'copy', enabled: params.editFlags.canCopy }, { role: 'paste', enabled: params.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll' });
      Menu.buildFromTemplate(items).popup({ window: win });
    }
  });

  // testing: drive the window from a script (screenshots, key presses)
  if (process.env.DRAFT_TEST_HOOK) win.webContents.once('did-finish-load', () => require(process.env.DRAFT_TEST_HOOK)(win));
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function buildMenu() {
  const send = (cmd) => () => win && win.webContents.send('menu:command', cmd);
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'New note', accelerator: 'CmdOrCtrl+N', click: send('new-doc') },
      { label: 'Open quickly…', accelerator: 'CmdOrCtrl+O', click: send('quick-open') },
      { type: 'separator' },
      { label: 'Open vault…', click: send('switch-vault') },
      { label: 'Save version', accelerator: 'CmdOrCtrl+S', click: send('save-version') },
      { type: 'separator' },
      { role: 'close' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Command palette', accelerator: 'CmdOrCtrl+P', click: send('palette') },
      { label: 'Focus mode', accelerator: 'CmdOrCtrl+Shift+F', click: send('focus') },
      { label: 'Toggle sidebar', accelerator: 'CmdOrCtrl+\\', click: send('toggle-sidebar') },
      { label: 'Toggle side panel', accelerator: 'CmdOrCtrl+Alt+\\', click: send('toggle-panel') },
      { label: 'Toggle Markdown source', accelerator: 'CmdOrCtrl+E', click: send('source') },
      { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      { type: 'separator' },
      { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('settings') },
      ...(isDev ? [{ role: 'toggleDevTools' }, { role: 'reload' }] : []),
    ] },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!process.env.DRAFT_TEST_HOOK && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!win || win.isDestroyed()) { if (app.isReady()) createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
});

app.whenReady().then(async () => {
  protocol.handle('draft', (req) => {
    // draft://vault/<relative path>
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname.replace(/^\//, ''));
    return net.fetch(pathToFileURL(abs(rel)).toString());
  });
  const cfg = readConfig();
  if (cfg.windowMode === 'dark' || cfg.windowMode === 'light') nativeTheme.themeSource = cfg.windowMode;
  if (process.env.DRAFT_VAULT) {
    // dev/testing: open (and seed, if empty) the given folder
    const dir = path.resolve(process.env.DRAFT_VAULT);
    await fsp.mkdir(dir, { recursive: true });
    if (!(await fsp.readdir(dir)).some((n) => !n.startsWith('.'))) await seedVault(dir); // only ever seed an empty folder
    await openVault(dir);
  } else if (cfg.vaultPath && fs.existsSync(cfg.vaultPath)) { vaultRoot = cfg.vaultPath; await migrateVaultMeta(vaultRoot); prefetchedScan = { root: vaultRoot, promise: scanVault() }; prefetchedScan.promise.catch(() => {}); startWatcher(); }
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { stopWatcher(); if (process.platform !== 'darwin') app.quit(); });
