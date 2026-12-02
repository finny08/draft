import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { DOMSerializer } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import Text from '@tiptap/extension-text';
import HardBreak from '@tiptap/extension-hard-break';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Highlight from '@tiptap/extension-highlight';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Typography from '@tiptap/extension-typography';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Suggestion from '@tiptap/suggestion';
import { Markdown } from 'tiptap-markdown';
import { resolveAsset } from '../lib/assets.js';
import { getListIndent } from './preserve.js';
import BulletList from '@tiptap/extension-bullet-list';
import OrderedList from '@tiptap/extension-ordered-list';

// ---------------------------------------------------------------------------
// Markdown serialization that leaves Obsidian syntax alone.
// prosemirror-markdown escapes [ ] _ etc., which would turn [[links]] into
// \[\[links\]\]. We protect Obsidian constructs and escape only what would
// genuinely re-parse as different markup.
const PROTECT = /(!?\[\[[^\]\n]*\]\]|\[![\w-]+\][+-]?|%%.*?%%|\$[^$\n]+\$|\[\^[^\]\n]+\]|(?:^|(?<=[\s(]))#[\p{L}\p{N}_][\p{L}\p{N}_/-]*|<https?:[^>\s]+>|https?:\/\/[^\s<>()]+)/gu;

// Stars only become emphasis when an opening star (left-flanking, per
// CommonMark) is followed later by a star that can close. Escape only then.
function escapeStars(str) {
  const ws = (c) => c === undefined || /\s/.test(c);
  const punct = (c) => c !== undefined && /[\p{P}\p{S}]/u.test(c);
  const stars = [];
  for (let i = 0; i < str.length; i++) {
    if (str[i] !== '*' || str[i - 1] === '\\') continue;
    const prev = str[i - 1]; const next = str[i + 1];
    const left = !ws(next) && (!punct(next) || ws(prev) || punct(prev));
    const right = !ws(prev) && (!punct(prev) || ws(next) || punct(next));
    stars.push({ i, left, right });
  }
  const opener = stars.findIndex((st) => st.left);
  if (opener < 0 || !stars.slice(opener + 1).some((st) => st.right || st.left)) return str;
  return str.replace(/(?<!\\)\*/g, (m, i) => { const st = stars.find((x) => x.i === i); return st && (st.left || st.right) ? '\\*' : m; });
}

function escapeText(str, startOfLine) {
  str = str.replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\');
  str = str.replace(/`/g, '\\`');
  str = escapeStars(str);
  str = str.replace(/_/g, (m, i) => (i > 0 && i + 1 < str.length && /\w/.test(str[i - 1]) && /\w/.test(str[i + 1]) ? m : '\\_'));
  str = str.replace(/~~/g, '\\~\\~').replace(/==/g, '\\=\\=');
  str = str.replace(/<(?=[A-Za-z/!?][^<>\n]*>)/g, '&lt;'); // only things that would parse as a tag
  str = str.replace(/\[([^\]\n]*)\](?=[([])/g, '\\[$1\\]');
  if (startOfLine) {
    str = str.replace(/^(\+[ ]|[-*>])/, '\\$&').replace(/^(\s*)(#{1,6})(\s|$)/, '$1\\$2$3').replace(/^(\s*\d+)\.\s/, '$1\\. ');
  }
  return str;
}

const QText = Text.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          const text = node.text;
          let last = 0;
          for (const m of text.matchAll(PROTECT)) {
            if (m.index > last) state.text(escapeText(text.slice(last, m.index), state.atBlank()), false);
            state.text(m[0], false);
            last = m.index + m[0].length;
          }
          if (last < text.length) state.text(escapeText(text.slice(last), state.atBlank()), false);
        },
        parse: {},
      },
    };
  },
});

// Obsidian treats single newlines as line breaks, so a hard break is a plain "\n".
const QHardBreak = HardBreak.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state, node, parent, index) {
          for (let i = index + 1; i < parent.childCount; i++) {
            if (parent.child(i).type !== node.type) { state.write(state.inTable ? '<br>' : '\n'); return; }
          }
        },
        parse: {},
      },
    };
  },
});

// Aligned blocks have no Markdown form, so they are written as HTML (Obsidian renders it).
function alignedSerializer(tag) {
  return function serialize(state, node) {
    const align = node.attrs.textAlign;
    if (!align || align === 'left') {
      if (tag === 'p') { state.renderInline(node); state.closeBlock(node); }
      else { state.write(state.repeat('#', node.attrs.level) + ' '); state.renderInline(node); state.closeBlock(node); }
      return;
    }
    const div = document.createElement('div');
    div.appendChild(DOMSerializer.fromSchema(node.type.schema).serializeFragment(node.content));
    const t = tag === 'p' ? 'p' : `h${node.attrs.level}`;
    state.write(`<${t} style="text-align: ${align}">${div.innerHTML}</${t}>`);
    state.closeBlock(node);
  };
}
const QParagraph = Paragraph.extend({ addStorage() { return { markdown: { serialize: alignedSerializer('p'), parse: {} } }; } });
const QHeading = Heading.extend({ addStorage() { return { markdown: { serialize: alignedSerializer('h'), parse: {} } }; } });

// ==highlight== in both directions; coloured highlights fall back to <mark style>.
function markdownItMark(md) {
  md.inline.ruler.before('emphasis', 'qmark', (state, silent) => {
    const s = state.pos; const src = state.src;
    if (src.charCodeAt(s) !== 0x3d || src.charCodeAt(s + 1) !== 0x3d) return false;
    const end = src.indexOf('==', s + 2);
    if (end < 0 || end === s + 2 || src.slice(s + 2, end).includes('\n')) return false;
    if (!silent) {
      state.push('qmark_open', 'mark', 1);
      const max = state.posMax; state.pos = s + 2; state.posMax = end;
      state.md.inline.tokenize(state);
      state.posMax = max;
      state.push('qmark_close', 'mark', -1);
    }
    state.pos = end + 2;
    return true;
  });
}
const QHighlight = Highlight.extend({
  addStorage() {
    return {
      markdown: {
        serialize: {
          open: (_s, mark) => (mark.attrs.color ? `<mark style="background-color: ${mark.attrs.color}">` : '=='),
          close: (_s, mark) => (mark.attrs.color ? '</mark>' : '=='),
          mixable: true, expelEnclosingWhitespace: true,
        },
        parse: { setup(md) { md.use(markdownItMark); } },
      },
    };
  },
}).configure({ multicolor: true });

// Images keep their original Markdown src; only the rendered DOM resolves it.
const QImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      src: { default: null, parseHTML: (el) => el.getAttribute('src'), renderHTML: (attrs) => ({ src: resolveAsset(attrs.src) }) },
    };
  },
}).configure({ inline: true, allowBase64: true });

// Keep colours exactly as written (the DOM would normalise #hex to rgb()).
const QColor = Color.extend({
  addGlobalAttributes() {
    return [{ types: this.options.types, attributes: { color: { default: null,
      parseHTML: (el) => (/(?:^|;)\s*color:\s*([^;]+)/i.exec(el.getAttribute('style') || '')?.[1] || '').trim() || null,
      renderHTML: (a) => (a.color ? { style: `color: ${a.color}` } : {}) } } }];
  },
});

// Nested list indentation follows the note (tabs by default, like Obsidian).
const QBulletList = BulletList.extend({
  addStorage() { return { markdown: { serialize(state, node) { state.renderList(node, getListIndent(), () => '- '); }, parse: {} } }; },
});
const QOrderedList = OrderedList.extend({
  addStorage() {
    return { markdown: { serialize(state, node) {
      const start = node.attrs.start || 1;
      const maxW = String(start + node.childCount - 1).length;
      const indent = getListIndent() === '\t' ? '\t' : state.repeat(' ', maxW + 2);
      state.renderList(node, indent, (i) => { const n = String(start + i); return state.repeat(' ', maxW - n.length) + n + '. '; });
    }, parse: {} } };
  },
});
const QTaskList = TaskList.extend({
  addStorage() { return { markdown: { serialize(state, node) { state.renderList(node, getListIndent(), () => '- '); } } }; },
});

// Lists that mix plain items and tasks ("- a\n- [ ] b") stay one list. markdown-it
// marks the whole list as a task list, so plain items become task items flagged
// `plain` (no checkbox, written back without "[ ] "). Without this the list split
// into alternating lists, and one starting with a plain item grew an empty checkbox.
const QTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      plain: { default: false, keepOnSplit: true, parseHTML: (el) => el.getAttribute('data-plain') === 'true', renderHTML: (a) => (a.plain ? { 'data-plain': 'true' } : {}) },
    };
  },
  // plain items keep their place in the list but show no checkbox
  addNodeView() {
    const base = this.parent?.();
    if (!base) return null;
    return (props) => {
      const view = base(props);
      const apply = (node) => {
        const label = view.dom.querySelector(':scope > label');
        if (label) { label.style.visibility = node.attrs.plain ? 'hidden' : ''; label.setAttribute('aria-hidden', node.attrs.plain ? 'true' : 'false'); }
        if (node.attrs.plain) view.dom.setAttribute('data-plain', 'true'); else view.dom.removeAttribute('data-plain');
      };
      apply(props.node);
      const update = view.update;
      view.update = (node, ...rest) => { const ok = update ? update(node, ...rest) : false; if (ok) apply(node); return ok; };
      return view;
    };
  },
  addStorage() {
    return { markdown: {
      serialize(state, node) {
        if (!node.attrs.plain) state.write(node.attrs.checked ? '[x] ' : '[ ] ');
        state.renderContent(node);
      },
      parse: {
        updateDOM(element) {
          element.querySelectorAll('.task-list-item').forEach((item) => {
            const input = item.querySelector('input');
            item.setAttribute('data-type', 'taskItem');
            if (input) { item.setAttribute('data-checked', input.checked); input.remove(); }
          });
          element.querySelectorAll('.contains-task-list > li:not(.task-list-item)').forEach((item) => {
            item.setAttribute('data-type', 'taskItem');
            item.setAttribute('data-plain', 'true');
          });
        },
      },
    } };
  },
});

// Checklists stay tight ("- [ ] a\n- [ ] b") like other lists.
const TightTaskLists = Extension.create({
  name: 'tightTaskLists',
  addGlobalAttributes() {
    return [{ types: ['taskList'], attributes: { tight: { default: true, parseHTML: (el) => el.getAttribute('data-tight') === 'true' || !el.querySelector('p'), renderHTML: (a) => ({ 'data-tight': a.tight ? 'true' : null }) } } }];
  },
});

// ---------------------------------------------------------------------------
// Live-preview decorations for Obsidian syntax.
export const obsidianKey = new PluginKey('obsidian');
const LINK_RE = /(!?)\[\[([^\]\n|#^]*)(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g;
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;
const COMMENT_RE = /%%.*?%%/g;
const CALLOUT_RE = /^\[!([\w-]+)\]([+-]?)/;
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

function textblocks(doc, fn) {
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      if (node.type.name === 'codeBlock') return false;
      fn(node, pos, () => node.textBetween(0, node.content.size, null, '\ufffc'));
      return false;
    }
    return true;
  });
}
function inCode(node, offset) {
  // true when the character at offset carries an inline code mark
  let found = false; let at = 0;
  node.forEach((child) => {
    if (found) return;
    const size = child.isText ? child.text.length : 1;
    if (offset >= at && offset < at + size) found = child.marks.some((m) => m.type.name === 'code');
    at += size;
  });
  return found;
}

// Decorations per paragraph are cached on the (immutable) ProseMirror node, so
// a keystroke only re-scans the paragraph it changed. The paragraph holding the
// selection is always recomputed, because links there show their brackets.
let blockCache = new WeakMap();
export function resetDecorationCache() { blockCache = new WeakMap(); }

function blockSpecs(node, text, opts, sel) {
  // sel: [from, to] relative to the block's content, or null when the selection is elsewhere
  const specs = [];
  const touches = (a, b) => sel && sel[0] <= b && sel[1] >= a;
  const resolve = opts.resolve || (() => null);
  for (const m of text.matchAll(LINK_RE)) {
    if (inCode(node, m.index)) continue;
    const a = m.index; const b = a + m[0].length;
    const embed = m[1] === '!'; const target = m[2]; const heading = m[3] || ''; const alias = m[4];
    const active = touches(a, b);
    if (embed && IMG_EXT.test(target)) {
      specs.push({ w: b, src: resolveAsset(target, true), target });
      specs.push({ a, b, attrs: { class: active ? 'md-syntax' : 'wl-hide' } });
      continue;
    }
    const resolved = resolve(target);
    const cls = `wl${resolved || !target ? '' : ' wl-unresolved'}${active ? ' wl-active' : ''}${embed ? ' wl-embed' : ''}`;
    specs.push({ a, b, attrs: { class: cls, 'data-target': target + heading, title: active ? '' : (resolved ? resolved.replace(/\.md$/, '') : `Create “${target}”`) } });
    if (active) {
      specs.push({ a, b: a + 2 + m[1].length, attrs: { class: 'wl-bracket' } });
      specs.push({ a: b - 2, b, attrs: { class: 'wl-bracket' } });
    } else {
      // show the alias, or just the note name for path links like [[Folder/Note]]
      const slash = target.lastIndexOf('/');
      const visibleStart = alias != null ? b - 2 - alias.length : a + 2 + m[1].length + (slash >= 0 && !heading ? slash + 1 : 0);
      specs.push({ a, b: visibleStart, attrs: { class: 'wl-hide' } });
      specs.push({ a: b - 2, b, attrs: { class: 'wl-hide' } });
    }
  }
  for (const m of text.matchAll(TAG_RE)) {
    if (/^\d+$/.test(m[2]) || inCode(node, m.index)) continue;
    const a = m.index + m[1].length;
    specs.push({ a, b: a + 1 + m[2].length, attrs: { class: 'tag-pill', 'data-tag': m[2] } });
  }
  for (const m of text.matchAll(COMMENT_RE)) {
    if (inCode(node, m.index)) continue;
    specs.push({ a: m.index, b: m.index + m[0].length, attrs: { class: 'md-comment', title: 'Hidden in Obsidian’s reading view' } });
  }
  return specs;
}

function buildDecorations(state, opts) {
  const decos = [];
  const { from: selFrom, to: selTo } = state.selection;
  const touches = (a, b) => selFrom <= b && selTo >= a;

  textblocks(state.doc, (node, pos, getText) => {
    const base = pos + 1;
    const selInside = selTo >= base && selFrom <= base + node.content.size;
    let specs;
    if (selInside) specs = blockSpecs(node, getText(), opts, [selFrom - base, selTo - base]);
    else {
      specs = blockCache.get(node);
      if (!specs) { specs = blockSpecs(node, getText(), opts, null); blockCache.set(node, specs); }
    }
    for (const sp of specs) {
      if (sp.w != null) {
        const { src, target } = sp;
        decos.push(Decoration.widget(base + sp.w, () => {
          const wrap = document.createElement('span');
          wrap.className = 'embed-image';
          const img = document.createElement('img');
          img.src = src; img.alt = target; img.draggable = false;
          wrap.appendChild(img);
          return wrap;
        }, { side: 1, key: `img-${target}` }));
      } else if (sp.b > sp.a) decos.push(Decoration.inline(base + sp.a, base + sp.b, sp.attrs));
    }
  });

  // callouts: > [!type] Title  (never descend into paragraph text)
  state.doc.descendants((node, pos) => {
    if (node.isTextblock) return false;
    if (node.type.name !== 'blockquote') return true;
    const first = node.firstChild;
    if (!first || !first.isTextblock) return false;
    const text = first.textBetween(0, first.content.size, null, '￼');
    const m = CALLOUT_RE.exec(text);
    if (!m) return true;
    const type = m[1].toLowerCase();
    decos.push(Decoration.node(pos, pos + node.nodeSize, { class: `callout callout-${type}`, 'data-callout': type }));
    const a = pos + 2; const b = a + m[0].length;
    decos.push(Decoration.inline(a, b, { class: touches(a, b) ? 'callout-marker callout-marker-active' : 'callout-marker', 'data-callout': type }));
    const nl = text.indexOf('￼');
    const titleEnd = pos + 2 + (nl >= 0 ? nl : text.length);
    if (titleEnd > b) decos.push(Decoration.inline(b, titleEnd, { class: 'callout-title' }));
    return true;
  });

  return DecorationSet.create(state.doc, decos);
}

export const ObsidianSyntax = Extension.create({
  name: 'obsidianSyntax',
  addOptions() { return { resolve: null, onOpenLink: null, onOpenTag: null, onHoverLink: null }; },
  addProseMirrorPlugins() {
    const opts = this.options;
    let hoverTimer = null;
    return [new Plugin({
      key: obsidianKey,
      state: {
        init: (_, state) => buildDecorations(state, opts),
        apply: (tr, old, _o, state) => {
          if (tr.getMeta(obsidianKey)) resetDecorationCache();
          return tr.docChanged || tr.selectionSet || tr.getMeta(obsidianKey) ? buildDecorations(state, opts) : old.map(tr.mapping, tr.doc);
        },
      },
      props: {
        decorations(state) { return obsidianKey.getState(state); },
        handleDOMEvents: {
          mousedown(view, event) {
            const link = event.target.closest?.('.wl');
            if (link && !link.classList.contains('wl-active') && event.button === 0) {
              event.preventDefault();
              opts.onOpenLink?.(link.dataset.target, { newPane: event.metaKey || event.ctrlKey });
              return true;
            }
            const tag = event.target.closest?.('.tag-pill');
            if (tag && (event.metaKey || event.ctrlKey)) { event.preventDefault(); opts.onOpenTag?.(tag.dataset.tag); return true; }
            return false;
          },
          mouseover(view, event) {
            const link = event.target.closest?.('.wl');
            clearTimeout(hoverTimer);
            if (!link || link.classList.contains('wl-active')) { opts.onHoverLink?.(null); return false; }
            hoverTimer = setTimeout(() => opts.onHoverLink?.(link.dataset.target, link.getBoundingClientRect()), 450);
            return false;
          },
          mouseleave() { clearTimeout(hoverTimer); opts.onHoverLink?.(null); return false; },
        },
      },
    })];
  },
});

// ---------------------------------------------------------------------------
// Find & replace highlighting.
export const searchKey = new PluginKey('search');
export function findMatches(doc, query, { caseSensitive = false, wholeWord = false } = {}) {
  if (!query) return [];
  const esc = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(wholeWord ? `\\b${esc}\\b` : esc, caseSensitive ? 'g' : 'gi');
  const out = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, null, '\ufffc');
    for (const m of text.matchAll(re)) out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length });
    return false;
  });
  return out;
}
export const SearchHighlight = Extension.create({
  name: 'searchHighlight',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: searchKey,
      state: {
        init: () => ({ matches: [], current: -1 }),
        apply(tr, value) {
          const meta = tr.getMeta(searchKey);
          if (meta) return meta;
          if (tr.docChanged) return { matches: value.matches.map((m) => ({ from: tr.mapping.map(m.from), to: tr.mapping.map(m.to) })).filter((m) => m.to > m.from), current: value.current };
          return value;
        },
      },
      props: {
        decorations(state) {
          const { matches, current } = searchKey.getState(state);
          if (!matches.length) return null;
          return DecorationSet.create(state.doc, matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? 'search-hit search-hit-current' : 'search-hit' })));
        },
      },
    })];
  },
});

// ---------------------------------------------------------------------------
// Comment anchors (comments themselves live in the sidecar file).
export const commentKey = new PluginKey('comments');
export function locateQuote(doc, quote, hint = 0) {
  if (!quote) return null;
  let best = null;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, null, '\ufffc');
    let i = text.indexOf(quote);
    while (i >= 0) {
      const from = pos + 1 + i;
      if (!best || Math.abs(from - hint) < Math.abs(best.from - hint)) best = { from, to: from + quote.length };
      i = text.indexOf(quote, i + 1);
    }
    return false;
  });
  return best;
}
export const CommentHighlight = Extension.create({
  name: 'commentHighlight',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: commentKey,
      state: {
        init: () => ({ comments: [], active: null }),
        apply(tr, value) { return tr.getMeta(commentKey) || value; },
      },
      props: {
        decorations(state) {
          const { comments, active } = commentKey.getState(state);
          const decos = [];
          for (const c of comments) {
            if (c.resolved) continue;
            const loc = locateQuote(state.doc, c.quote, c.pos || 0);
            if (loc) decos.push(Decoration.inline(loc.from, loc.to, { class: c.id === active ? 'comment-hl comment-hl-active' : 'comment-hl', 'data-comment': c.id }));
          }
          return DecorationSet.create(state.doc, decos);
        },
      },
    })];
  },
});

// ---------------------------------------------------------------------------
// [[ autocomplete. Rendering is delegated to React through a tiny store.
export const suggestStore = {
  state: null, listeners: new Set(), keyHandler: null,
  set(s) { this.state = s; this.listeners.forEach((l) => l(s)); },
  subscribe(l) { this.listeners.add(l); return () => this.listeners.delete(l); },
};
export const WikiLinkSuggest = Extension.create({
  name: 'wikiLinkSuggest',
  addOptions() { return { items: () => [] }; },
  addProseMirrorPlugins() {
    const getItems = this.options.items;
    return [Suggestion({
      editor: this.editor,
      pluginKey: new PluginKey('wikiSuggest'),
      char: '[[',
      allowSpaces: true,
      allowedPrefixes: null,
      items: ({ query }) => (query.includes(']') || query.length > 80 ? [] : getItems(query)),
      command: ({ editor, range, props }) => {
        const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size));
        const to = after === ']]' ? range.to + 2 : range.to;
        editor.chain().focus().insertContentAt({ from: range.from, to }, `[[${props.insert}]]`).run();
      },
      render: () => ({
        onStart: (p) => suggestStore.set({ items: p.items, rect: p.clientRect?.(), command: p.command, query: p.query }),
        onUpdate: (p) => suggestStore.set({ items: p.items, rect: p.clientRect?.(), command: p.command, query: p.query }),
        onKeyDown: ({ event }) => (suggestStore.keyHandler ? suggestStore.keyHandler(event) : false),
        onExit: () => suggestStore.set(null),
      }),
    })];
  },
});

// Marks the top-level block holding the caret, so focus mode can dim the rest.
export const CurrentBlock = Extension.create({
  name: 'currentBlock',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('currentBlock'),
      props: {
        decorations(state) {
          const { $from } = state.selection;
          if ($from.depth < 1) return null;
          const start = $from.before(1);
          const node = state.doc.nodeAt(start);
          if (!node) return null;
          return DecorationSet.create(state.doc, [Decoration.node(start, start + node.nodeSize, { class: 'is-current-block' })]);
        },
      },
    })];
  },
});

// ---------------------------------------------------------------------------
export function buildExtensions({ resolve, onOpenLink, onOpenTag, onHoverLink, suggestItems, placeholder, smartQuotes = true }) {
  return [
    StarterKit.configure({ text: false, hardBreak: false, paragraph: false, heading: false, bulletList: false, orderedList: false, codeBlock: { HTMLAttributes: { spellcheck: 'false' } } }),
    QText, QHardBreak, QParagraph, QBulletList, QOrderedList, QHeading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
    Underline,
    Link.configure({ openOnClick: false, autolink: true, linkOnPaste: true, protocols: ['obsidian', 'file', 'zotero', 'things', 'bear', 'x-devonthink-item', 'hook'], HTMLAttributes: { rel: 'noopener noreferrer', target: null } }),
    QImage, QHighlight, TextStyle, QColor,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Placeholder.configure({ placeholder: placeholder || 'Start writing…' }),
    QTaskList, QTaskItem.configure({ nested: true }), TightTaskLists,
    Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
    ...(smartQuotes ? [Typography.configure({ oneHalf: false, oneQuarter: false, threeQuarters: false, plusMinus: false, notEqual: false, laquo: false, raquo: false, multiplication: false, superscriptTwo: false, superscriptThree: false, copyright: false, registeredTrademark: false, trademark: false, servicemark: false, leftArrow: false, rightArrow: false })] : []),
    Markdown.configure({ html: true, tightLists: true, bulletListMarker: '-', linkify: false, breaks: true, transformPastedText: true, transformCopiedText: true }),
    ObsidianSyntax.configure({ resolve, onOpenLink, onOpenTag, onHoverLink }),
    SearchHighlight, CommentHighlight,
    WikiLinkSuggest.configure({ items: suggestItems }),
    CurrentBlock,
  ];
}
