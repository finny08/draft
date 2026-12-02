import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { parseProps, serializeProps } from '../../lib/vault.js';

// Obsidian-style Properties: edits the YAML frontmatter at the top of the file.
export default function PropertiesPanel({ frontRef, onFrontmatterChange }) {
  const [props, setProps] = useState(() => parseProps(frontRef.current));
  const [raw, setRaw] = useState(false);
  const [rawText, setRawText] = useState(frontRef.current);

  const commit = (next) => { setProps(next); const fm = serializeProps(next); setRawText(fm); onFrontmatterChange(fm); };

  return (
    <div className="props">
      <p className="hint">Properties are saved as YAML at the top of the Markdown file, the same format Obsidian uses.</p>
      {!raw ? (
        <>
          {props.map((p, i) => (
            <div key={i} className="prop-row">
              <input className="input input-sm prop-key" value={p.key} placeholder="name" aria-label="Property name"
                onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} onBlur={() => commit(props)} />
              <input className="input input-sm prop-val" value={p.value} placeholder="value" aria-label={`Value of ${p.key || 'property'}`}
                onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} onBlur={() => commit(props)} />
              <button className="icon-btn icon-btn-sm" aria-label={`Remove ${p.key || 'property'}`} onClick={() => commit(props.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
          ))}
          <button className="btn btn-sm" onClick={() => setProps([...props, { key: '', value: '' }])}><Plus size={14} />Add property</button>
        </>
      ) : (
        <textarea className="input textarea mono" rows={10} value={rawText} onChange={(e) => setRawText(e.target.value)}
          onBlur={() => { const t = rawText.trim() ? (rawText.trim().startsWith('---') ? rawText.trim() + '\n' : `---\n${rawText.trim()}\n---\n`) : ''; onFrontmatterChange(t); setProps(parseProps(t)); }} />
      )}
      <label className="check"><input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} />Edit as YAML</label>
    </div>
  );
}
