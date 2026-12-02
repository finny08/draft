// Writing insights, computed locally from the document text.

const STOP = new Set('a an and are as at be but by for from had has have he her his i in is it its me my of on or our she so that the their them then there they this to was we were what when which who will with you your not no do did just than too very can could would should into out up down over about all any been more most some such only own same also back even'.split(' '));

function syllables(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g);
  return m ? m.length : 1;
}

export function analyze(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[.!?…])["”’)\]]*\s+(?=[“"'(\[]?[A-Z0-9])/).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
  const words = clean.match(/[\p{L}\p{N}’'-]+/gu) || [];
  const wc = words.length;
  const sc = Math.max(1, sentences.length);
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  const grade = wc ? Math.max(0, 0.39 * (wc / sc) + 11.8 * (syl / Math.max(1, wc)) - 15.59) : 0;
  const ease = wc ? Math.min(100, Math.max(0, 206.835 - 1.015 * (wc / sc) - 84.6 * (syl / Math.max(1, wc)))) : 0;

  // vocabulary: moving-average type/token ratio over 100-word windows
  const lower = words.map((w) => w.toLowerCase().replace(/[’']/g, "'"));
  let mattr = 0;
  if (lower.length) {
    const W = Math.min(100, lower.length);
    let sum = 0; let n = 0;
    for (let i = 0; i + W <= lower.length; i += Math.max(1, Math.floor(W / 4))) { sum += new Set(lower.slice(i, i + W)).size / W; n++; }
    mattr = sum / Math.max(1, n);
  }
  const freq = new Map();
  for (const w of lower) if (w.length > 3 && !STOP.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
  const repeated = [...freq.entries()].filter(([, c]) => c > 2).sort((a, b) => b[1] - a[1]).slice(0, 8);

  const lengths = sentences.map((s) => (s.match(/[\p{L}\p{N}’'-]+/gu) || []).length);
  const avg = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
  const buckets = [
    { label: '1–7', min: 1, max: 7 }, { label: '8–14', min: 8, max: 14 }, { label: '15–21', min: 15, max: 21 },
    { label: '22–28', min: 22, max: 28 }, { label: '29+', min: 29, max: Infinity },
  ].map((b) => ({ ...b, count: lengths.filter((l) => l >= b.min && l <= b.max).length }));
  const sd = lengths.length ? Math.sqrt(lengths.reduce((a, l) => a + (l - avg) ** 2, 0) / lengths.length) : 0;
  const adverbs = lower.filter((w) => w.length > 4 && w.endsWith('ly') && !['only', 'early', 'family', 'reply', 'belly', 'holy', 'ugly', 'july', 'italy', 'lovely', 'friendly'].includes(w)).length;

  return {
    words: wc, sentences: sentences.length, syllablesPerWord: wc ? syl / wc : 0,
    grade, ease, mattr, repeated, lengths, avg, buckets, sd, adverbs,
    readingMinutes: wc / 238, speakingMinutes: wc / 140,
    longest: sentences[lengths.indexOf(Math.max(0, ...lengths))] || '',
  };
}

export function gradeLabel(g) {
  if (g < 6) return 'Very easy to read';
  if (g < 9) return 'Easy to read';
  if (g < 12) return 'Moderately complex';
  if (g < 16) return 'Complex';
  return 'Very complex';
}
