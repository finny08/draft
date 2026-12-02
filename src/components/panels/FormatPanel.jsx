import React from 'react';
import { ChevronDown, Plus, Minus } from 'lucide-react';
import { EDITOR_FONTS } from '../../lib/themes.js';

// How this note looks. Formatting the text itself lives in the selection bar
// and Markdown shortcuts; this panel is only typography.
export default function FormatPanel({ prefs, setPrefs, meta, saveMeta }) {
  const custom = meta?.prefs && Object.keys(meta.prefs).length > 0;
  return (
    <>
      <div className="field-label" style={{ margin: '2px 0 6px' }}>Font</div>
      <div className="select-wrap">
        <select className="select" value={prefs.font} onChange={(e) => setPrefs({ font: e.target.value })} aria-label="Font" style={{ fontFamily: EDITOR_FONTS.find((f) => f.id === prefs.font)?.stack }}>
          {EDITOR_FONTS.map((f) => <option key={f.id} value={f.id}>{f.id}</option>)}
        </select>
        <ChevronDown size={15} className="select-chev" />
      </div>
      <div className="frow">
        <div className="stepper" role="group" aria-label="Text size">
          <button aria-label="Smaller text" onClick={() => setPrefs({ size: Math.max(12, prefs.size - 1) })}><Minus size={14} /></button>
          <span>{prefs.size}px</span>
          <button aria-label="Larger text" onClick={() => setPrefs({ size: Math.min(28, prefs.size + 1) })}><Plus size={14} /></button>
        </div>
        <div className="select-wrap select-compact">
          <select className="select" value={prefs.lineHeight} onChange={(e) => setPrefs({ lineHeight: Number(e.target.value) })} aria-label="Line spacing">
            {[...new Set([1.4, 1.5, 1.6, 1.7, 1.8, 2, Number(prefs.lineHeight)])].sort((x, y) => x - y).map((v) => <option key={v} value={v}>{v} spacing</option>)}
          </select>
          <ChevronDown size={15} className="select-chev" />
        </div>
      </div>
      <div className="segmented" role="radiogroup" aria-label="Layout" style={{ marginTop: 4 }}>
        {[['pageless', 'Pageless'], ['pages', 'Pages']].map(([v, l]) => (
          <button key={v} role="radio" aria-checked={prefs.layout === v} className={prefs.layout === v ? 'is-on' : ''} onClick={() => setPrefs({ layout: v })}>{l}</button>
        ))}
      </div>
      <p className="hint">Applies to this note only and is stored beside the file, so the Markdown stays clean. Defaults are in Settings.</p>
      {custom && <button className="link-btn" onClick={() => saveMeta({ prefs: {} })}>Use the defaults for this note</button>}
    </>
  );
}
