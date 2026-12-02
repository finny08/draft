// Minimal-diff saving.
//
// Re-serialising a whole document normalises formatting the user never
// touched (blank lines before lists, tab indents, stray leading spaces).
// Instead we split the original Markdown into top-level blocks, pair each
// with the editor node it parsed into, and on save keep the original text of
// every block whose content is unchanged. Only edited blocks are re-written.

let listIndent = '\t';
export const getListIndent = () => listIndent;

// Follow the note's own convention; Obsidian defaults to tabs.
export function detectListIndent(src) {
  const tabs = (src.match(/^\t+(?:[-*+]|\d+[.)])\s/gm) || []).length;
  const spaces = (src.match(/^ {2,}(?:[-*+]|\d+[.)])\s/gm) || []).length;
  listIndent = spaces > tabs ? '  ' : '\t';
  return listIndent;
}

function lcs(a, b) {
  const n = a.length; const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = []; let i = 0; let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ t: 'same', i, j }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: 'del', i: i++ });
    else ops.push({ t: 'add', j: j++ });
  }
  while (i < n) ops.push({ t: 'del', i: i++ });
  while (j < m) ops.push({ t: 'add', j: j++ });
  return ops;
}

// Text-level structure of the original: top-level block slices plus the
// exact whitespace before, between and after them.
function splitBlocks(md, body) {
  const tokens = md.parse(body, {});
  const maps = tokens.filter((t) => t.level === 0 && t.nesting !== -1 && t.map).map((t) => t.map);
  const starts = [0];
  for (let i = 0; i < body.length; i++) if (body[i] === '\n') starts.push(i + 1);
  const at = (line) => (line < starts.length ? starts[line] : body.length);
  const blocks = maps.map(([a, b]) => {
    const start = at(a);
    let end = at(b);
    while (end > start && body[end - 1] === '\n') end--;
    return { start, end, text: body.slice(start, end) };
  });
  return {
    blocks,
    lead: blocks.length ? body.slice(0, blocks[0].start) : body,
    gaps: blocks.map((blk, i) => body.slice(blk.end, i + 1 < blocks.length ? blocks[i + 1].start : body.length)),
  };
}

export function preservingMarkdown(editor, origBody, origDoc) {
  const store = editor.storage.markdown;
  const full = () => store.getMarkdown();
  if (origBody == null || !origDoc || !origBody.trim()) return full();
  const one = (node) => store.serializer.serialize(editor.schema.topNodeType.create(null, [node])).replace(/\s+$/, '');

  let split;
  try { split = splitBlocks(store.parser.md, origBody); } catch { return full(); }
  const oldNodes = []; origDoc.forEach((n) => oldNodes.push(n));
  // If the parse doesn't line up 1:1 with the editor's nodes we can't pair
  // blocks safely, so fall back to a plain full serialisation.
  if (split.blocks.length !== oldNodes.length) return full();
  const newNodes = []; editor.state.doc.forEach((n) => newNodes.push(n));
  if (newNodes.length === 1 && newNodes[0].type.name === 'paragraph' && !newNodes[0].content.size) return '';

  const oldKeys = oldNodes.map(one);
  const newKeys = newNodes.map(one);
  const ops = lcs(oldKeys, newKeys);
  const pieces = [];
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k];
    if (op.t === 'same') pieces.push({ text: split.blocks[op.i].text, gap: split.gaps[op.i], orig: op.i });
    else if (op.t === 'del') {
      // a deletion followed by an addition is an edit in place: keep the spacing
      if (ops[k + 1]?.t === 'add') { pieces.push({ text: newKeys[ops[k + 1].j], gap: split.gaps[op.i], orig: op.i }); k++; }
    } else pieces.push({ text: newKeys[op.j], gap: '\n\n', orig: -1 });
  }
  if (!pieces.length) return '';
  const last = pieces[pieces.length - 1];
  const tail = last.orig === split.blocks.length - 1 ? split.gaps[last.orig] : '\n';
  const gapAfter = (p, i) => {
    if (i === pieces.length - 1) return '';
    // reuse the original spacing only next to the original neighbour
    if (p.orig >= 0 && pieces[i + 1].orig === p.orig + 1) return p.gap;
    return /\n\s*\n/.test(p.gap) ? p.gap : '\n\n';
  };
  return split.lead + pieces.map((p, i) => p.text + gapAfter(p, i)).join('') + tail;
}
