import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { Maximize2, PanelRight } from 'lucide-react';
import { buildExtensions, obsidianKey, commentKey } from '../editor/extensions.js';
import { preservingMarkdown, detectListIndent } from '../editor/preserve.js';
import { splitFrontmatter, wordCount, fuzzy, parseProps } from '../lib/vault.js';
import { setAssetContext } from '../lib/assets.js';
import { fontStack } from '../lib/themes.js';
import FormatBar from './FormatBar.jsx';
import FocusChrome from './FocusChrome.jsx';
import RightPanel from './RightPanel.jsx';
import SuggestMenu from './SuggestMenu.jsx';
import HoverPreview from './HoverPreview.jsx';
import { toast, IconButton } from './ui.jsx';

let hoverHideTimer = null;

// Word counts per top-level block, cached on the immutable ProseMirror node:
// typing in one paragraph only recounts that paragraph.
const blockWords = new WeakMap();
function docWords(doc) {
  let n = 0;
  doc.forEach((child) => {
    let c = blockWords.get(child);
    if (c == null) { c = wordCount(child.textBetween(0, child.content.size, '\n', ' ')); blockWords.set(child, c); }
    n += c;
  });
  return n;
}

export default function DocView(props) {
  const { file, files, index, vault, settings, updateSettings, route, navigate, docApi, onLocalWrite, openLinkTarget, renamePath, focus, toggleFocus, sidebarToggle, session, addSessionWords, setFocusGoal } = props;
  const path = file.path;
  const draft = route.draft || null;

  const [meta, setMeta] = useState({ prefs: {}, comments: [] });
  const [drafts, setDrafts] = useState(null);
  const [history, setHistory] = useState(null);
  // the side panel's open state and tab are remembered across notes and launches
  const panel = { open: settings.panelOpen, view: settings.panelView || 'outline' };
  const setPanel = useCallback((next) => {
    const v = typeof next === 'function' ? next(panelRef.current) : next;
    updateSettings({ panelOpen: !!v.open, panelView: v.view || panelRef.current.view });
  }, [updateSettings]);
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const [linkAnchor, setLinkAnchor] = useState(null);
  const scrollRef = useRef(null);
  const [source, setSource] = useState(null); // markdown text while in source mode
  const [saveState, setSaveState] = useState('saved');
  const [hover, setHover] = useState(null);
  const [counts, setCounts] = useState(() => ({ words: wordCount(splitFrontmatter(file.content).body), selected: 0 }));
  const [activeComment, setActiveComment] = useState(null);

  const frontRef = useRef(splitFrontmatter(file.content).frontmatter);
  const lastSaved = useRef(file.content);
  const saveTimer = useRef(null);
  const dirty = useRef(false); // true only after the user changes something
  const origRef = useRef({ body: null, doc: null }); // last text on disk, and what it parsed into
  const sessionSnap = useRef({ taken: false, at: Date.now(), original: file.content });
  const latest = useRef({});
  latest.current = { index, path, draft, files, settings, openLinkTarget, navigate, focus, addSessionWords };
  const wordsRef = useRef(null); // last known word count, for session deltas

  useEffect(() => { setAssetContext({ note: path, attachments: vault.attachments }); }, [path, vault.attachments]);

  // ---------- sidecar data ----------
  useEffect(() => {
    let live = true;
    window.api.meta.get(path).then((m) => live && setMeta({ prefs: {}, comments: [], ...m }));
    window.api.drafts.list(path).then((d) => live && setDrafts(d));
    return () => { live = false; };
  }, [path]);
  const saveMeta = useCallback((patch) => setMeta((prev) => {
    const next = { ...prev, ...patch };
    window.api.meta.set(path, next);
    return next;
  }), [path]);
  const prefs = { font: settings.editorFont, size: settings.fontSize, lineHeight: settings.lineHeight, layout: settings.layout, zoom: 100, weight: 400, ...meta.prefs };
  const setPrefs = (p) => saveMeta({ prefs: { ...meta.prefs, ...p } });

  const loadHistory = useCallback(async () => setHistory(await window.api.history.list(path)), [path]);

  // ---------- content for the active target ----------
  const targetContent = draft ? drafts?.find((d) => d.name === draft)?.content : file.content;

  // ---------- saving ----------
  // Unedited blocks keep their exact original text; only changed ones are re-written.
  const serializeNow = useCallback((ed) => {
    const orig = origRef.current;
    let body = preservingMarkdown(ed, orig.body, orig.doc);
    if (!orig.body || !orig.body.trim()) body = body.trim() ? body.replace(/\s+$/, '') + '\n' : '';
    return frontRef.current + body;
  }, []);
  const markLoaded = (ed, body) => {
    detectListIndent(body); origRef.current = { body, doc: ed.state.doc };
    wordsRef.current = docWords(ed.state.doc); // loads aren't session writing
  };

  const doSave = useCallback(async (ed) => {
    clearTimeout(saveTimer.current);
    if (!ed || ed.isDestroyed) return;
    // Never rewrite a file the user hasn't changed, even if re-serialising it would differ.
    if (!dirty.current) { setSaveState('saved'); return; }
    dirty.current = false;
    const full = serializeNow(ed);
    if (full === lastSaved.current) { setSaveState('saved'); return; }
    const { draft: d, path: p, settings: s } = latest.current;
    lastSaved.current = full;
    origRef.current = { body: splitFrontmatter(full).body, doc: ed.state.doc };
    setSaveState('saving');
    try {
      if (d) {
        await window.api.drafts.write(p, d, full, vault.root);
        setDrafts((list) => list?.map((x) => (x.name === d ? { ...x, content: full, mtime: Date.now() } : x)));
      } else {
        // history: keep the pre-session text once, then periodic checkpoints
        const snap = sessionSnap.current;
        if (!snap.taken) {
          snap.taken = true; snap.at = Date.now();
          const list = await window.api.history.list(p);
          if (!list[0] || list[0].content !== snap.original) await window.api.history.add(p, { content: snap.original, auto: true, name: 'Before this editing session' });
        } else if (Date.now() - snap.at > s.snapshotMinutes * 60000) {
          snap.at = Date.now();
          await window.api.history.add(p, { content: full, auto: true, name: '' });
        }
        const rec = await window.api.file.write(p, full, vault.root);
        onLocalWrite({ ...rec, content: full });
      }
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
      toast(`Couldn’t save: ${e.message}`, 'error');
    }
  }, [onLocalWrite, serializeNow]);

  // ---------- editor ----------
  const extensions = useMemo(() => buildExtensions({
    resolve: (t) => latest.current.index.resolve(t, latest.current.path),
    onOpenLink: (t) => latest.current.openLinkTarget(t, latest.current.path),
    onOpenTag: (t) => latest.current.navigate({ view: 'tags', tag: t }),
    onHoverLink: (t, rect) => { clearTimeout(hoverHideTimer); if (t) setHover({ target: t, rect }); else hoverHideTimer = setTimeout(() => setHover(null), 260); },
    suggestItems: (query) => {
      const { files: fs } = latest.current;
      const q = query.replace(/\|.*$/, '');
      const names = new Map();
      fs.forEach((f) => names.set(f.name.toLowerCase(), (names.get(f.name.toLowerCase()) || 0) + 1));
      const hits = (q ? fs.map((f) => ({ f, s: fuzzy(q, f.name) })).filter((x) => x.s != null).sort((a, b) => a.s - b.s) : [...fs].sort((a, b) => b.mtime - a.mtime).map((f) => ({ f })))
        .slice(0, 8).map(({ f }) => ({ name: f.name, folder: f.folder, insert: names.get(f.name.toLowerCase()) > 1 ? f.path.replace(/\.md$/, '') : f.name }));
      if (q.trim() && !fs.some((f) => f.name.toLowerCase() === q.trim().toLowerCase())) hits.push({ create: true, name: q.trim(), insert: q.trim() });
      return hits;
    },
    smartQuotes: settings.smartQuotes,
  }), [settings.smartQuotes]);

  const editor = useEditor({
    extensions,
    content: '',
    autofocus: false,
    editorProps: {
      attributes: { class: 'prose', spellcheck: settings.spellcheck ? 'true' : 'false', 'aria-label': 'Document text' },
      handlePaste: (view, event) => insertImages(event.clipboardData?.files),
      handleDrop: (view, event) => insertImages(event.dataTransfer?.files),
    },
    onUpdate: ({ editor: ed }) => {
      keepCaretCentered(ed);
      dirty.current = true;
      setSaveState('dirty');
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => doSave(ed), 600);
      const w = docWords(ed.state.doc);
      if (wordsRef.current != null && latest.current.focus && w !== wordsRef.current) latest.current.addSessionWords?.(w - wordsRef.current);
      wordsRef.current = w;
      setCounts((c) => (c.words === w ? c : { ...c, words: w })); // no re-render while the count is unchanged
    },
    onSelectionUpdate: ({ editor: ed }) => {
      keepCaretCentered(ed);
      const { from, to } = ed.state.selection;
      const sel = from === to ? 0 : wordCount(ed.state.doc.textBetween(from, to, ' ', ' '));
      setCounts((c) => (c.selected === sel ? c : { ...c, selected: sel }));
      const hit = ed.view.domAtPos(from)?.node?.parentElement?.closest?.('[data-comment]');
      if (hit) setActiveComment(hit.dataset.comment);
    },
    onDestroy: () => {},
  }, [draft, extensions]);

  // typewriter scrolling (focus mode): keep the line being written at a fixed height
  function keepCaretCentered(ed) {
    const { settings: s, focus: f } = latest.current;
    if (!s.typewriter || !f) return;
    requestAnimationFrame(() => {
      const sc = scrollRef.current; if (!sc || ed.isDestroyed) return;
      const c = ed.view.coordsAtPos(ed.state.selection.head);
      const r = sc.getBoundingClientRect();
      const target = r.top + r.height * 0.42;
      if (Math.abs(c.top - target) > 2) sc.scrollTo({ top: sc.scrollTop + (c.top - target), behavior: 'smooth' });
    });
  }

  // flush pending edits when leaving the document or switching drafts
  useEffect(() => {
    if (!editor) return undefined;
    const flush = () => doSave(editor);
    editor.on('destroy', flush);
    editor.on('blur', flush);
    return () => { editor.off('destroy', flush); editor.off('blur', flush); };
  }, [editor, doSave]);

  // load content into a fresh editor
  const loadedFor = useRef(null);
  useEffect(() => {
    if (!editor || targetContent == null) return;
    const key = `${draft || ''}`;
    if (loadedFor.current === editor) return;
    loadedFor.current = editor;
    const { frontmatter, body } = splitFrontmatter(targetContent);
    frontRef.current = frontmatter;
    lastSaved.current = targetContent;
    dirty.current = false;
    editor.commands.setContent(body, false);
    markLoaded(editor, body);
    setCounts({ words: docWords(editor.state.doc), selected: 0 });
    if (route.heading) setTimeout(() => scrollToHeading(route.heading), 50);
    else if (route.fresh) document.querySelector('.inline-title')?.focus();
    void key;
  }, [editor, targetContent, draft]);

  // edits made outside Draft (Obsidian, sync, another editor)
  useEffect(() => {
    if (!editor || draft || source != null) return;
    if (file.content === lastSaved.current) return;
    if (saveState === 'dirty' || saveState === 'saving') { toast('This file changed on disk while you were typing. Your version will be kept.'); return; }
    const { frontmatter, body } = splitFrontmatter(file.content);
    const { from } = editor.state.selection;
    frontRef.current = frontmatter;
    lastSaved.current = file.content;
    dirty.current = false;
    editor.commands.setContent(body, false);
    markLoaded(editor, body);
    editor.commands.setTextSelection(Math.min(from, editor.state.doc.content.size));
  }, [file.content]); // eslint-disable-line react-hooks/exhaustive-deps

  // re-decorate links when the vault changes
  // re-style links only when the set of notes changes (not on every save)
  const notePaths = useMemo(() => files.map((f) => f.path).join('\n'), [files]);
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(obsidianKey, true)); }, [notePaths, editor]); // eslint-disable-line react-hooks/exhaustive-deps
  // comment anchors
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(commentKey, { comments: meta.comments || [], active: activeComment })); }, [meta.comments, activeComment, editor]);
  useEffect(() => { if (editor) editor.view.dom.setAttribute('spellcheck', settings.spellcheck ? 'true' : 'false'); }, [settings.spellcheck, editor]);
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dom.classList.toggle('indent-paras', !!settings.indentParagraphs); }, [settings.indentParagraphs, editor]);
  // entering focus puts the caret back in the text
  useEffect(() => { if (focus && editor && !editor.isDestroyed && source == null) { editor.commands.focus(); keepCaretCentered(editor); } }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  async function insertImages(fileList) {
    const imgs = [...(fileList || [])].filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return false;
    (async () => {
      for (const f of imgs) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const rel = await window.api.file.saveAsset(latest.current.path, f.name || `Pasted image ${Date.now()}.png`, bytes);
        setAssetContext({ attachments: [...vault.attachments, rel] });
        vault.attachments.push(rel);
        editor?.chain().focus().insertContent(`![[${rel}]]`).run();
      }
    })();
    return true;
  }

  function scrollToHeading(text) {
    if (!editor) return;
    let target = null;
    editor.state.doc.descendants((n, pos) => { if (!target && n.type.name === 'heading' && n.textContent.trim().toLowerCase() === text.trim().toLowerCase()) target = pos; return !target; });
    if (target != null) {
      editor.chain().setTextSelection(target + 1).run();
      editor.view.domAtPos(target + 1).node?.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  // ---------- versions & drafts ----------
  const saveVersion = useCallback(async (name = '') => {
    if (!editor) return;
    await doSave(editor);
    const content = lastSaved.current;
    if (draft) { toast('Versions are kept for the main note. Use this alternate first.'); return; }
    await window.api.history.add(path, { content, auto: false, name });
    sessionSnap.current.at = Date.now();
    loadHistory();
    toast(name ? `Saved version “${name}”` : 'Version saved');
  }, [editor, doSave, path, draft, loadHistory]);

  const restoreContent = useCallback(async (content, label) => {
    if (!editor) return;
    await doSave(editor);
    await window.api.history.add(path, { content: lastSaved.current, auto: true, name: `Before restoring ${label}` });
    const { frontmatter, body } = splitFrontmatter(content);
    frontRef.current = frontmatter;
    editor.commands.setContent(body, false);
    markLoaded(editor, body);
    dirty.current = false;
    lastSaved.current = content;
    const rec = await window.api.file.write(path, content, vault.root);
    onLocalWrite({ ...rec, content });
    loadHistory();
    toast(`Restored ${label}`);
  }, [editor, doSave, path, loadHistory, onLocalWrite]);

  const createDraft = useCallback(async (name) => {
    if (editor) await doSave(editor);
    const base = draft ? lastSaved.current : file.content;
    const n = await window.api.drafts.create(path, name || `Take ${(drafts?.length || 0) + 1}`, base);
    const list = await window.api.drafts.list(path);
    setDrafts(list);
    navigate({ ...route, draft: n }, { replace: true });
    toast(`Writing in “${n}”. The main note is untouched.`);
  }, [editor, doSave, draft, file.content, path, drafts, navigate, route]);

  const mergeDraft = useCallback(async (name) => {
    const d = drafts.find((x) => x.name === name); if (!d) return;
    if (editor && draft === name) await doSave(editor);
    const content = draft === name ? lastSaved.current : d.content;
    await window.api.history.add(path, { content: file.content, auto: true, name: `Before merging “${name}”` });
    const rec = await window.api.file.write(path, content, vault.root);
    onLocalWrite({ ...rec, content });
    navigate({ ...route, draft: undefined }, { replace: true });
    toast(`Now using “${name}”`, 'info', { label: 'Delete the alternate', run: async () => { await window.api.drafts.remove(path, name); setDrafts(await window.api.drafts.list(path)); } });
  }, [drafts, editor, draft, doSave, path, file.content, onLocalWrite, navigate, route]);

  const switchTarget = useCallback(async (name) => {
    if (editor) await doSave(editor);
    if (name) setDrafts(await window.api.drafts.list(path));
    navigate({ ...route, draft: name || undefined, heading: undefined, fresh: undefined }, { replace: true });
  }, [editor, doSave, navigate, route, path]);

  // ---------- source mode ----------
  const toggleSource = useCallback(async () => {
    if (source == null) {
      if (editor) await doSave(editor);
      setSource(lastSaved.current);
    } else {
      const text = source;
      const { frontmatter, body } = splitFrontmatter(text);
      frontRef.current = frontmatter;
      if (editor) { editor.commands.setContent(body, false); markLoaded(editor, body); dirty.current = false; }
      if (text !== lastSaved.current) {
        lastSaved.current = text;
        if (draft) await window.api.drafts.write(path, draft, text, vault.root);
        else { const rec = await window.api.file.write(path, text, vault.root); onLocalWrite({ ...rec, content: text }); }
      }
      setSource(null);
    }
  }, [source, editor, doSave, draft, path, onLocalWrite]);
  const sourceTimer = useRef(null);
  const pendingSource = useRef(null); // source-mode text typed but not yet written
  const onSourceChange = (text) => {
    setSource(text);
    pendingSource.current = text;
    clearTimeout(sourceTimer.current);
    sourceTimer.current = setTimeout(async () => {
      pendingSource.current = null;
      lastSaved.current = text;
      if (latest.current.draft) await window.api.drafts.write(path, latest.current.draft, text, vault.root);
      else { const rec = await window.api.file.write(path, text, vault.root); onLocalWrite({ ...rec, content: text }); }
    }, 600);
  };

  // ---------- commands for the palette / menu ----------
  const openPanel = (view) => setPanel({ open: true, view });
  const addComment = () => openPanel('comments');
  docApi.current = {
    // write anything pending right now (before switching vaults, renaming or trashing this note)
    flush: async () => {
      if (pendingSource.current != null) {
        const text = pendingSource.current; pendingSource.current = null; clearTimeout(sourceTimer.current);
        lastSaved.current = text;
        if (latest.current.draft) await window.api.drafts.write(path, latest.current.draft, text, vault.root);
        else { const rec = await window.api.file.write(path, text, vault.root); onLocalWrite({ ...rec, content: text }); }
      }
      if (editor && !editor.isDestroyed) await doSave(editor);
    },
    handle: (id) => {
      if (id === 'toggle-panel') { setPanel((p) => ({ ...p, open: !p.open })); return true; }
      if (id === 'source') { toggleSource(); return true; }
      if (id === 'save-version') { saveVersion(); return true; }
      return false;
    },
    commands: () => [
      { id: 'd-focus', label: focus ? 'Leave focus mode' : 'Enter focus mode', hint: '⌘⇧F', run: () => toggleFocus() },
      { id: 'd-source', label: source == null ? 'Show Markdown source' : 'Show formatted text', hint: '⌘E', run: toggleSource },
      { id: 'd-version', label: 'Save a version of this document', hint: '⌘S', run: () => saveVersion() },
      { id: 'd-find', label: 'Find and replace', hint: '⌘F', run: () => openPanel('find') },
      { id: 'd-outline', label: 'Show outline', run: () => openPanel('outline') },
      { id: 'd-insights', label: 'Show writing insights', run: () => openPanel('insights') },
      { id: 'd-history', label: 'Show version history', run: () => openPanel('history') },
      { id: 'd-links', label: 'Show backlinks', run: () => openPanel('links') },
      { id: 'd-comment', label: 'Comment on selection', hint: '⌘⌥M', run: addComment },
      { id: 'd-export-pdf', label: 'Export as PDF', run: () => openPanel('export') },
      { id: 'd-draft', label: 'Create an alternate version', run: () => createDraft() },
      { id: 'd-alternates', label: 'Show alternate versions', run: () => openPanel('alternates') },
      { id: 'd-format', label: 'Show text settings', run: () => openPanel('format') },
      { id: 'd-sprint', label: 'Start a writing sprint (focus mode)', run: () => toggleFocus(true) },
      { id: 'd-reveal', label: 'Reveal in Finder', run: () => window.api.shell.reveal(path) },
      { id: 'd-obsidian', label: 'Open in Obsidian', run: () => window.api.shell.openInObsidian(path) },
      { id: 'd-panel', label: panel.open ? 'Hide side panel' : 'Show side panel', hint: '⌘⌥\\', run: () => setPanel((p) => ({ ...p, open: !p.open })) },
    ],
  };

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === 'f' && !e.shiftKey) { e.preventDefault(); openPanel('find'); }
      else if (e.key === 'k' && editor && !editor.state.selection.empty && editor.isFocused) {
        // ⌘K over selected text makes a link (like Word); elsewhere it jumps to a note
        e.preventDefault(); e.stopImmediatePropagation();
        const c = editor.view.coordsAtPos(editor.state.selection.from);
        setLinkAnchor({ top: c.top, bottom: c.bottom, left: c.left, right: c.left + 1, width: 1, height: c.bottom - c.top });
      }
      else if (e.code === 'Backslash' && e.altKey) { e.preventDefault(); setPanel((p) => ({ ...p, open: !p.open })); }
      else if (e.key === 's') { e.preventDefault(); saveVersion(); }
      else if (e.key === 'e') { e.preventDefault(); toggleSource(); }
      else if (e.code === 'KeyM' && e.altKey) { e.preventDefault(); addComment(); }
      else if (e.key === 'H' && e.shiftKey) { e.preventDefault(); editor?.chain().focus().toggleHighlight().run(); }
      else if (e.altKey && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) { e.preventDefault(); editor?.chain().focus().toggleHeading({ level: Number(e.code.slice(-1)) }).run(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------- title ----------
  const firstH1 = editor && !editor.isDestroyed && editor.state.doc.firstChild?.type.name === 'heading' && editor.state.doc.firstChild.attrs.level === 1 ? editor.state.doc.firstChild.textContent.trim() : null;
  const hideInlineTitle = firstH1 && firstH1.toLowerCase() === file.name.toLowerCase();
  const [titleDraft, setTitleDraft] = useState(file.name);
  useEffect(() => setTitleDraft(file.name), [file.name]);
  const commitTitle = async () => {
    const t = titleDraft.trim();
    if (!t || t === file.name) { setTitleDraft(file.name); return; }
    const to = await renamePath(path, t);
    if (to !== path) navigate({ ...route, path: to, fresh: undefined }, { replace: true });
  };


  const editorStyle = {
    '--doc-font': fontStack(prefs.font),
    '--doc-size': `${(prefs.size * prefs.zoom) / 100}px`,
    '--doc-leading': prefs.lineHeight,
    '--doc-weight': prefs.weight,
    '--measure': `${settings.measure || 680}px`,
  };
  const pages = prefs.layout === 'pages';
  const draftObj = draft ? drafts?.find((d) => d.name === draft) : null;
  const crumbs = file.folder ? file.folder.split('/') : [];
  const saveLabel = { saving: 'Saving', dirty: 'Edited', error: 'Not saved', saved: 'Saved' }[saveState];
  const wordsLabel = <>{counts.selected ? <><b>{counts.selected.toLocaleString()}</b> of </> : null}<b>{counts.words.toLocaleString()}</b> {counts.words === 1 ? 'word' : 'words'}</>;
  const scrollClass = `doc-scroll${pages ? ' is-pages' : ''}${focus && settings.dimParagraphs ? ' dim-mode' : ''}${focus && settings.typewriter ? ' is-typewriter' : ''}`;

  return (
    <div className="docview">
      <section className="doc-main">
        {!focus && <header className="topbar">
          <div className="drag-strip" />
          <div className="topbar-left">
            {sidebarToggle}
            <nav className="crumbs" aria-label="Location">
              <button className="crumb" onClick={() => navigate({ view: 'home' })}>{vault.name}</button>
              {crumbs.map((c, i) => <React.Fragment key={i}><span className="crumb-sep">/</span><span className="crumb">{c}</span></React.Fragment>)}
              <span className="crumb-sep">/</span><span className="crumb crumb-current">{file.name}</span>
            </nav>
            {draft && (
              <div className="draft-chip">
                <span className="draft-chip-dot" />Alternate: <strong>{draft}</strong>
                <button className="link-btn" onClick={() => mergeDraft(draft)}>Use this version</button>
                <button className="link-btn" onClick={() => switchTarget(null)}>Back to main</button>
              </div>
            )}
          </div>
          <div className="topbar-right">
            <span className={`save-state is-${saveState}`} title={saveState === 'saved' ? 'Saved to disk' : saveLabel}><span className="save-state-dot" />{saveState !== 'saved' && saveLabel}</span>
            <button className="wordcount" title={`${Math.max(1, Math.round(counts.words / 238))} min read · click for writing stats`} onClick={() => openPanel('insights')}>{wordsLabel}</button>
            {source != null && <button className="link-btn" onClick={toggleSource} title="⌘E">Back to formatted text</button>}
            <IconButton label="Focus mode (⌘⇧F)" onClick={() => toggleFocus(true)}><Maximize2 size={15} strokeWidth={1.6} /></IconButton>
            <IconButton label={panel.open ? 'Hide side panel (⌘⌥\\)' : 'Show side panel (⌘⌥\\)'} active={panel.open} onClick={() => setPanel((p) => ({ ...p, open: !p.open }))}><PanelRight size={15} strokeWidth={1.6} /></IconButton>
          </div>
        </header>}
        {/* tippy moves the bubble's node out of this host, so it must never be a sibling React inserts before */}
        <div className="bubble-host">{source == null && <FormatBar editor={editor} files={files} onComment={addComment} linkAnchor={linkAnchor} setLinkAnchor={setLinkAnchor} />}</div>

        <div ref={scrollRef} className={scrollClass} onMouseDown={(e) => { if (e.target === e.currentTarget && editor) editor.commands.focus('end'); }}>
          <div className="doc-page" style={editorStyle}>
            {!hideInlineTitle && !draft && (
              <textarea className="inline-title" rows={1} value={titleDraft} spellCheck={false} aria-label="Note title" placeholder="Untitled"
                onChange={(e) => setTitleDraft(e.target.value.replace(/\n/g, ''))}
                onBlur={commitTitle}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.blur(); editor?.commands.focus('start'); } if (e.key === 'Escape') { setTitleDraft(file.name); e.currentTarget.blur(); } }}
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }} />
            )}
            {draft && <div className="inline-title inline-title-static">{draftObj?.name || draft}<span className="inline-title-sub">Alternate version of {file.name}</span></div>}
            {source == null && frontRef.current && !focus && (
              <button className="props-line" onClick={() => openPanel('properties')} title="Edit properties">
                {parseProps(frontRef.current).slice(0, 4).map((p) => <span key={p.key} className="props-chip"><span className="props-k">{p.key}</span>{p.value}</span>)}
              </button>
            )}
            {source != null ? (
              <textarea className="source-view" value={source} spellCheck={false} onChange={(e) => onSourceChange(e.target.value)} aria-label="Markdown source"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }} />
            ) : (
              <EditorContent editor={editor} className="editor-host" />
            )}
          </div>
        </div>
        {focus && session && (
          <FocusChrome session={session} setGoal={setFocusGoal} fileName={draft ? `${file.name} · ${draft}` : file.name} words={counts.words}
            settings={settings} updateSettings={updateSettings} toggleFocus={toggleFocus} />
        )}

      </section>
      {panel.open && !focus && (
        <RightPanel {...props} editor={editor} panel={panel} setPanel={setPanel} prefs={prefs} setPrefs={setPrefs}
          meta={meta} saveMeta={saveMeta} activeComment={activeComment} setActiveComment={setActiveComment}
          history={history} loadHistory={loadHistory} saveVersion={saveVersion} restoreContent={restoreContent}
          drafts={drafts} draft={draft} setDrafts={setDrafts} createDraft={createDraft} mergeDraft={mergeDraft} switchTarget={switchTarget}
          frontRef={frontRef} currentText={() => (editor && dirty.current ? serializeNow(editor) : lastSaved.current)}
          onFrontmatterChange={(fm) => { frontRef.current = fm; if (editor) { lastSaved.current = null; dirty.current = true; doSave(editor); } }}
          scrollToHeading={scrollToHeading} focus={focus} counts={counts} />
      )}
      <SuggestMenu />
      {hover && <HoverPreview onKeep={() => clearTimeout(hoverHideTimer)} hover={hover} index={index} from={path} onOpen={(t) => { setHover(null); openLinkTarget(t, path); }} onClose={() => setHover(null)} />}
    </div>
  );
}
