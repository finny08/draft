// Resolves image paths written in Markdown to the draft:// protocol that the
// main process serves from the vault.
let ctx = { note: '', attachments: [] };
export function setAssetContext(next) { ctx = { ...ctx, ...next }; }

const encode = (rel) => 'draft://vault/' + rel.split('/').map(encodeURIComponent).join('/');

export function resolveAsset(src, wiki = false) {
  if (!src) return src;
  if (/^(https?:|data:|blob:|draft:)/i.test(src)) return src;
  const clean = decodeURIComponent(src.replace(/^<|>$/g, '').split('#')[0]);
  const folder = ctx.note.includes('/') ? ctx.note.slice(0, ctx.note.lastIndexOf('/')) : '';
  if (wiki) {
    // Obsidian embeds resolve by file name anywhere in the vault
    const name = clean.split('/').pop().toLowerCase();
    const hit = ctx.attachments.find((a) => a.toLowerCase() === clean.toLowerCase()) || ctx.attachments.find((a) => a.split('/').pop().toLowerCase() === name);
    return encode(hit || clean);
  }
  const relToNote = folder ? normalize(`${folder}/${clean}`) : normalize(clean);
  if (ctx.attachments.includes(relToNote)) return encode(relToNote);
  return encode(normalize(clean));
}

function normalize(p) {
  const out = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop(); else out.push(seg);
  }
  return out.join('/');
}
