const { contextBridge, ipcRenderer, webFrame } = require('electron');

const call = async (channel, ...args) => {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

contextBridge.exposeInMainWorld('api', {
  config: { get: () => call('config:get'), set: (p) => call('config:set', p) },
  vault: {
    choose: () => call('vault:choose'),
    create: (name) => call('vault:create', name),
    open: (dir) => call('vault:open', dir),
    scan: () => call('vault:scan'),
    onEvent: (cb) => { const fn = (_e, d) => cb(d); ipcRenderer.on('vault:event', fn); return () => ipcRenderer.off('vault:event', fn); },
  },
  file: {
    read: (p) => call('file:read', p),
    write: (p, c, root) => call('file:write', p, c, root),
    create: (p, c) => call('file:create', p, c),
    rename: (a, b) => call('file:rename', a, b),
    trash: (p) => call('file:trash', p),
    mkdir: (p) => call('folder:create', p),
    renameFolder: (a, b) => call('folder:rename', a, b),
    saveAsset: (note, name, bytes) => call('asset:save', note, name, bytes),
  },
  meta: { get: (p) => call('meta:get', p), set: (p, d) => call('meta:set', p, d) },
  history: {
    list: (p) => call('history:list', p),
    add: (p, v) => call('history:add', p, v),
    update: (p, id, patch) => call('history:update', p, id, patch),
    remove: (p, id) => call('history:remove', p, id),
  },
  drafts: {
    list: (p) => call('drafts:list', p),
    write: (p, n, c, root) => call('drafts:write', p, n, c, root),
    create: (p, n, c) => call('drafts:create', p, n, c),
    rename: (p, a, b) => call('drafts:rename', p, a, b),
    remove: (p, n) => call('drafts:delete', p, n),
  },
  exportFile: (opts) => call('export:save', opts),
  shell: {
    reveal: (p) => call('shell:reveal', p),
    openExternal: (u) => call('shell:openExternal', u),
    openInObsidian: (p) => call('shell:openInObsidian', p),
  },
  spell: {
    check: (words) => words.filter((w) => webFrame.isWordMisspelled(w)),
    suggest: (w) => webFrame.getWordSuggestions(w),
    add: (w) => call('spell:add', w),
  },
  setNativeTheme: (m, bg) => call('app:setNativeTheme', m, bg),
  setFullScreen: (on) => call('app:setFullScreen', on),
  isFullScreen: () => call('app:isFullScreen'),
  onFullScreen: (cb) => { const fn = (_e, v) => cb(v); ipcRenderer.on('app:fullscreen', fn); return () => ipcRenderer.off('app:fullscreen', fn); },
  onMenu: (cb) => { const fn = (_e, cmd) => cb(cmd); ipcRenderer.on('menu:command', fn); return () => ipcRenderer.off('menu:command', fn); },
});
