import React, { useEffect, useMemo, useState } from 'react';
import { Section } from '../ui.jsx';
import { analyze, gradeLabel } from '../../lib/insights.js';

export default function InsightsPanel({ editor }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!editor) return undefined;
    const read = () => setText(editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n\n', ' ').replace(/!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_m, a, b) => b || a).replace(/%%.*?%%/g, ''));
    read();
    let t = null;
    const fn = () => { clearTimeout(t); t = setTimeout(read, 500); };
    // 'transaction' also catches the note being loaded, which isn't a user 'update'
    const onTx = ({ transaction }) => { if (transaction.docChanged) fn(); };
    editor.on('transaction', onTx);
    return () => { clearTimeout(t); editor.off('transaction', onTx); };
  }, [editor]);
  const a = useMemo(() => analyze(text), [text]);

  if (a.words < 30) return <div className="panel-empty"><p>Write at least 30 words to see insights about readability, vocabulary and rhythm.</p><p className="hint">Everything is calculated on this Mac. Nothing leaves your computer.</p></div>;

  const pct = Math.min(1, a.grade / 18);
  const R = 52; const C = 2 * Math.PI * R;
  const maxBucket = Math.max(1, ...a.buckets.map((b) => b.count));
  const rhythm = a.lengths.slice(-60);
  const maxLen = Math.max(1, ...rhythm);

  return (
    <div className="insights">
      <Section title="Text complexity">
        <p className="hint">Estimated school grade needed to follow the text, from sentence length and word length.</p>
        <div className="gauge">
          <svg viewBox="0 0 128 128" width="150" height="150" aria-hidden="true">
            <circle cx="64" cy="64" r={R} className="gauge-track" />
            <circle cx="64" cy="64" r={R} className="gauge-fill" strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 64 64)" />
          </svg>
          <div className="gauge-center">
            <div className="gauge-num display">{a.grade.toFixed(1)}</div>
            <div className="gauge-cap">Grade level</div>
          </div>
        </div>
        <div className="gauge-label">{gradeLabel(a.grade)}. Reading ease {Math.round(a.ease)} of 100.</div>
        <div className="stat-row">
          <div><b>{a.words.toLocaleString()}</b><span>Words</span></div>
          <div><b>{a.sentences}</b><span>Sentences</span></div>
          <div><b>{a.syllablesPerWord.toFixed(1)}</b><span>Syllables per word</span></div>
        </div>
      </Section>

      <Section title="Vocabulary diversity">
        <div className="meter"><div className="meter-fill" style={{ width: `${Math.round(a.mattr * 100)}%` }} /></div>
        <div className="meter-label"><b>{Math.round(a.mattr * 100)}%</b> of words are unique within any 100-word stretch. Most fiction sits between 65% and 80%.</div>
        {a.repeated.length > 0 && (
          <>
            <div className="sub-label">Words you lean on</div>
            <div className="chips">{a.repeated.map(([w, c]) => <span key={w} className="chip chip-static">{w} <span className="muted">{c}</span></span>)}</div>
          </>
        )}
      </Section>

      <Section title="Sentence length">
        <div className="bars" role="img" aria-label="Sentence length distribution">
          {a.buckets.map((b) => (
            <div key={b.label} className="bar-col">
              <div className="bar-track"><div className="bar" style={{ height: `${(b.count / maxBucket) * 100}%` }} /></div>
              <div className="bar-num">{b.count}</div>
              <div className="bar-label">{b.label}</div>
            </div>
          ))}
        </div>
        <div className="meter-label">Average sentence: <b>{a.avg.toFixed(1)} words</b>. Measured in words per sentence.</div>
      </Section>

      <Section title="Sentence rhythm">
        <p className="hint">Each bar is a sentence, in order. Varied heights read as natural rhythm; long flat runs can feel monotonous.</p>
        <div className="rhythm" role="img" aria-label="Sentence lengths in order">
          {rhythm.map((l, i) => <span key={i} style={{ height: `${Math.max(6, (l / maxLen) * 100)}%` }} />)}
        </div>
        <div className="meter-label">Variation: <b>{a.sd < 4 ? 'low' : a.sd < 8 ? 'moderate' : 'high'}</b> (±{a.sd.toFixed(1)} words).</div>
      </Section>

      <Section title="At a glance" defaultOpen={false}>
        <div className="kv"><span>Reading time</span><b>{Math.max(1, Math.round(a.readingMinutes))} min</b></div>
        <div className="kv"><span>Speaking time</span><b>{Math.max(1, Math.round(a.speakingMinutes))} min</b></div>
        <div className="kv"><span>Adverbs ending in -ly</span><b>{a.adverbs}</b></div>
        {a.longest && <><div className="sub-label">Longest sentence</div><blockquote className="quote-sm">{a.longest}</blockquote></>}
      </Section>
    </div>
  );
}
