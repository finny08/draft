import React, { useState } from 'react';
import { Search } from 'lucide-react';
import GraphCanvas from './GraphCanvas.jsx';
import { Toggle } from './ui.jsx';

export default function GraphView({ files, index, openDoc }) {
  const [filter, setFilter] = useState('');
  const [orphans, setOrphans] = useState(true);
  const [unresolved, setUnresolved] = useState(false);
  const linkCount = [...index.outgoing.values()].reduce((n, l) => n + l.filter((o) => o.resolved).length, 0);
  return (
    <div className="dash graph-page">
      <div className="drag-strip" />
      <header className="dash-head">
        <div className="dash-title-wrap">
          <div className="dash-title-row"><h1 className="dash-title display">Graph <span className="dash-count">({files.length} notes, {linkCount} links)</span></h1></div>
        </div>
      </header>
      <div className="graph-stage">
        <GraphCanvas files={files} index={index} filter={filter} showOrphans={orphans} showUnresolved={unresolved} onOpen={(id, ghost) => (ghost ? null : openDoc(id))} />
        <div className="graph-controls">
          <div className="search-inline">
            <Search size={14} strokeWidth={1.6} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter notes" aria-label="Filter notes" />
          </div>
          <div className="setting-row"><span>Notes without links</span><Toggle checked={orphans} onChange={setOrphans} label="Show notes without links" /></div>
          <div className="setting-row"><span>Links to missing notes</span><Toggle checked={unresolved} onChange={setUnresolved} label="Show links to missing notes" /></div>
        </div>
      </div>
    </div>
  );
}
