import React, { useMemo } from 'react';
import { Floating } from './ui.jsx';
import { splitFrontmatter, stripMarkdown, relTime } from '../lib/vault.js';

// Obsidian-style page preview when hovering a [[link]].
export default function HoverPreview({ hover, index, from, onOpen, onClose, onKeep }) {
  const name = hover.target.split('#')[0];
  const path = index.resolve(name, from);
  const f = path ? index.byPath.get(path) : null;
  const paras = useMemo(() => {
    if (!f) return [];
    const body = splitFrontmatter(f.content).body.replace(/^#\s.*\n/, '');
    return stripMarkdown(body).split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4);
  }, [f]);
  return (
    <Floating anchor={hover.rect} onClose={onClose} placement="bottom-start" className="hover-preview">
      <div onMouseEnter={onKeep} onMouseLeave={onClose}>
        {f ? (
          <>
            <button className="hover-title display" onClick={() => onOpen(hover.target)}>{f.name}</button>
            <div className="hover-meta">{f.folder || 'My work'}, edited {relTime(f.mtime).toLowerCase()}</div>
            <div className="hover-body">{paras.length ? paras.map((p, i) => <p key={i}>{p}</p>) : <p className="muted">This note is empty.</p>}</div>
          </>
        ) : (
          <>
            <div className="hover-title display">{name}</div>
            <div className="hover-body"><p className="muted">This note doesn’t exist yet. Click the link to create it.</p></div>
          </>
        )}
      </div>
    </Floating>
  );
}
