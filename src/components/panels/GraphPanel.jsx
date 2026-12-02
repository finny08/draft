import React, { useState } from 'react';
import GraphCanvas from '../GraphCanvas.jsx';

export default function GraphPanel({ file, files, index, openDoc, openLinkTarget }) {
  const [depth, setDepth] = useState(1);
  return (
    <div className="graph-panel">
      <GraphCanvas files={files} index={index} center={file.path} depth={depth} height={320}
        onOpen={(id, ghost) => (ghost ? openLinkTarget(id, file.path) : openDoc(id))} />
      <label className="field">
        <span className="field-label">Depth: {depth} {depth === 1 ? 'link' : 'links'} away</span>
        <input type="range" min="1" max="3" value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
      </label>
      <p className="hint">Drag to move notes, scroll to zoom, click a note to open it.</p>
    </div>
  );
}
