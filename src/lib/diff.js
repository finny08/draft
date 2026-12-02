// Paragraph-then-word diff for comparing versions of prose.
function lcs(a, b, eq = (x, y) => x === y) {
  const n = a.length; const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = []; let i = 0; let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push({ t: 'same', a: a[i], b: b[j] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: 'del', a: a[i] }); i++; }
    else { ops.push({ t: 'add', b: b[j] }); j++; }
  }
  while (i < n) ops.push({ t: 'del', a: a[i++] });
  while (j < m) ops.push({ t: 'add', b: b[j++] });
  return ops;
}

const words = (s) => s.match(/\s+|[^\s]+/g) || [];

// Returns blocks: { kind: 'same'|'add'|'del'|'change', parts?: [{t, text}] , text }
export function diffProse(oldText, newText) {
  const A = oldText.split(/\n{2,}/); const B = newText.split(/\n{2,}/);
  if (A.length * B.length > 4e6) return [{ kind: 'change', parts: [{ t: 'del', text: oldText }, { t: 'add', text: newText }] }];
  const ops = lcs(A, B);
  const out = [];
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k];
    if (op.t === 'same') { out.push({ kind: 'same', text: op.a }); continue; }
    // pair a deletion with the following addition as an in-place change
    if (op.t === 'del' && ops[k + 1]?.t === 'add') {
      const wa = words(op.a); const wb = words(ops[k + 1].b);
      if (wa.length * wb.length < 2e6) {
        const wops = lcs(wa, wb);
        const parts = [];
        for (const w of wops) {
          const t = w.t; const text = t === 'add' ? w.b : w.a;
          if (parts.length && parts[parts.length - 1].t === t) parts[parts.length - 1].text += text; else parts.push({ t, text });
        }
        out.push({ kind: 'change', parts });
        k++;
        continue;
      }
    }
    out.push({ kind: op.t, text: op.t === 'add' ? op.b : op.a });
  }
  return out;
}

export function diffStats(oldText, newText) {
  let added = 0; let removed = 0;
  for (const b of diffProse(oldText, newText)) {
    const count = (s) => (s.match(/[\p{L}\p{N}’'-]+/gu) || []).length;
    if (b.kind === 'add') added += count(b.text);
    else if (b.kind === 'del') removed += count(b.text);
    else if (b.kind === 'change') for (const p of b.parts) { if (p.t === 'add') added += count(p.text); if (p.t === 'del') removed += count(p.text); }
  }
  return { added, removed };
}
