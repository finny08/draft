// Vault indexing: link resolution, backlinks and tags, Obsidian-style.

export const WIKILINK_RE = /(!?)\[\[([^\]\n|#^]*)(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g;
export const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;

export function splitFrontmatter(src) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(src);
  if (!m) return { frontmatter: '', body: src };
  return { frontmatter: m[0], body: src.slice(m[0].length) };
}

// Minimal YAML reader for flat properties (what Obsidian's Properties view edits).
export function parseProps(frontmatter) {
  if (!frontmatter) return [];
  const inner = frontmatter.replace(/^---\r?\n/, '').replace(/\r?\n---[ \t]*(\r?\n)?$/, '');
  const props = []; let cur = null;
  for (const line of inner.split(/\r?\n/)) {
    const kv = /^([^\s:#][^:]*):\s*(.*)$/.exec(line);
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (kv) { cur = { key: kv[1].trim(), value: kv[2].trim() }; props.push(cur); }
    else if (item && cur) { cur.list = cur.list || []; cur.list.push(item[1].trim()); }
  }
  return props.map((p) => ({ key: p.key, value: p.list ? p.list.join(', ') : p.value.replace(/^["']|["']$/g, '') }));
}
export function serializeProps(props) {
  const clean = props.filter((p) => p.key.trim());
  if (!clean.length) return '';
  const lines = clean.map((p) => {
    const v = p.value.trim();
    if ((p.key === 'tags' || p.key === 'aliases') && v.includes(',')) return `${p.key}:\n${v.split(',').map((s) => `  - ${s.trim()}`).join('\n')}`;
    return `${p.key}: ${/[:#\[\]{}]/.test(v) ? JSON.stringify(v) : v}`;
  });
  return `---\n${lines.join('\n')}\n---\n`;
}

export function stripMarkdown(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/%%[\s\S]*?%%/g, ' ')
    .replace(/!\[\[[^\]]*\]\]/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(WIKILINK_RE, (_m, _e, t, _h, a) => a || t)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '') // table separator rows and rules
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/\[![\w-]+\][+-]?/g, '')
    .replace(/[*_~=`|]/g, '')
    .replace(/^-{3,}$/gm, '');
}

export function excerpt(content, n = 160) {
  const { body } = splitFrontmatter(content);
  const lines = body.split('\n');
  if (lines[0] && /^#\s/.test(lines[0])) lines.shift();
  return stripMarkdown(lines.join('\n')).replace(/\s+/g, ' ').trim().slice(0, n);
}

export function wordCount(text) {
  const m = text.match(/[\p{L}\p{N}’'-]+/gu);
  return m ? m.length : 0;
}

// Per-note parse results, reused until that note's text changes, so saving one
// note doesn't re-scan the whole vault.
const parseCache = new Map(); // path -> { content, links, tags }
function parseNote(f) {
  const content = f.content || '';
  const hit = parseCache.get(f.path);
  if (hit && hit.content === content) return hit;
  const { body, frontmatter } = splitFrontmatter(content);
  const scan = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const links = [];
  for (const m of scan.matchAll(WIKILINK_RE)) links.push({ target: m[2], embed: !!m[1], alias: m[4] });
  const tags = new Set();
  for (const m of scan.matchAll(TAG_RE)) if (!/^\d+$/.test(m[2])) tags.add(m[2]);
  for (const p of parseProps(frontmatter)) if (p.key === 'tags') p.value.split(/[,\s]+/).filter(Boolean).forEach((t) => tags.add(t.replace(/^#/, '')));
  const rec = { content, links, tags: [...tags] };
  parseCache.set(f.path, rec);
  return rec;
}

export function buildIndex(files) {
  const byPath = new Map();
  const byLowerPath = new Map(); // lowercase path without .md -> path
  const byName = new Map(); // lowercase basename -> [paths]
  for (const f of files) {
    byPath.set(f.path, f);
    byLowerPath.set(f.path.slice(0, -3).toLowerCase(), f.path);
    const k = f.name.toLowerCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(f.path);
  }
  if (parseCache.size > files.length * 2 + 50) for (const k of parseCache.keys()) if (!byPath.has(k)) parseCache.delete(k);
  const resolve = (target, fromPath) => {
    if (!target) return fromPath || null;
    let t = target.trim().replace(/\\/g, '/');
    if (t.toLowerCase().endsWith('.md')) t = t.slice(0, -3);
    const lower = t.toLowerCase();
    const exact = byLowerPath.get(lower);
    if (exact) return exact;
    const base = lower.split('/').pop();
    const cands = byName.get(base);
    if (!cands) return null;
    if (cands.length === 1) return cands[0];
    const folder = fromPath ? fromPath.split('/').slice(0, -1).join('/') : '';
    return cands.find((p) => p.startsWith(folder + '/')) || [...cands].sort((a, b) => a.length - b.length)[0];
  };

  const outgoing = new Map(); const backlinks = new Map(); const tags = new Map(); const unresolved = new Map();
  for (const f of files) {
    const parsed = parseNote(f);
    const outs = [];
    for (const l of parsed.links) {
      const resolved = resolve(l.target, f.path);
      outs.push({ ...l, resolved });
      if (resolved) {
        if (!backlinks.has(resolved)) backlinks.set(resolved, new Map());
        const bl = backlinks.get(resolved);
        bl.set(f.path, (bl.get(f.path) || 0) + 1);
      } else if (!l.embed || !/\.\w+$/.test(l.target)) {
        const k = l.target.trim();
        if (k) { if (!unresolved.has(k)) unresolved.set(k, new Set()); unresolved.get(k).add(f.path); }
      }
    }
    outgoing.set(f.path, outs);
    for (const t of parsed.tags) { if (!tags.has(t)) tags.set(t, new Set()); tags.get(t).add(f.path); }
    f._tags = parsed.tags;
  }
  return { byPath, resolve, outgoing, backlinks, tags, unresolved };
}

export function relTime(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 45) return 'Just now';
  const units = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week'], [2629800, 'month'], [31557600, 'year']];
  let label = 'minute'; let val = 1;
  for (let i = 0; i < units.length; i++) {
    const [size, name] = units[i];
    const next = units[i + 1];
    if (!next || s < next[0]) { val = Math.max(1, Math.round(s / size)); label = name; break; }
  }
  return `${val} ${label}${val === 1 ? '' : 's'} ago`;
}

// Subsequence fuzzy match with a score; lower is better.
// Match quality for the switchers. Lower is better; null means no match.
// Exact > prefix > word start > substring > every word present > tight
// subsequence (e.g. initials: "mv" → "Mara Vell"). Loose scattered-letter
// matches are rejected, so "ad" doesn't pull up every note with an a and a d.
const WORDCHAR = /[\p{L}\p{N}]/u;
export function fuzzy(query, text) {
  if (!query) return 0;
  const q = query.toLowerCase().trim(); const t = text.toLowerCase();
  if (!q) return 0;
  if (t === q) return -3000;
  if (t.startsWith(q)) return -2000 + t.length / 10;
  const idx = t.indexOf(q);
  if (idx >= 0) return (WORDCHAR.test(t[idx - 1]) ? 0 : -1000) + idx * 2 + t.length / 10;
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    let sc = 0;
    for (const w of words) { const i = t.indexOf(w); if (i < 0) return null; sc += i; }
    return 50 + sc + t.length / 10;
  }
  if (q.length < 2) return null;
  let ti = 0; let last = -1; let gaps = 0; let starts = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    if (last >= 0) gaps += found - last - 1;
    if (found === 0 || !WORDCHAR.test(t[found - 1])) starts++;
    last = found; ti = found + 1;
  }
  const initials = starts === q.length; // every letter starts a word ("mv" → Mara Vell)
  const anchored = starts >= 2 && gaps <= q.length * 3; // mostly word starts ("sid" → Story ideas)
  const tight = q.length >= 3 && gaps <= q.length * 1.5;
  if (!initials && !anchored && !tight) return null;
  return 200 + gaps - starts * 4 + t.length / 10;
}

export const sanitizeName = (s) => s.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();
