import React, { useMemo } from 'react';
import { SquarePen, Search, CalendarDays, Hash, Waypoints } from 'lucide-react';
import { excerpt, relTime } from '../lib/vault.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function Home({ files, index, vault, route, navigate, openDoc, createDoc, openPalette, openDaily }) {
  const recent = useMemo(() => [...files].sort((a, b) => b.mtime - a.mtime).slice(0, 14), [files]);
  const tags = useMemo(() => [...index.tags.entries()].sort((a, b) => b[1].size - a[1].size), [index]);
  const words = useMemo(() => files.reduce((n, f) => n + (f.content.match(/\S+/g)?.length || 0), 0), [files]);

  if (route.view === 'tags') {
    const tagged = route.tag ? [...(index.tags.get(route.tag) || [])].map((p) => index.byPath.get(p)).filter(Boolean).sort((a, b) => b.mtime - a.mtime) : null;
    return (
      <div className="home">
        <div className="home-inner">
          <h1 className="home-greet">{route.tag ? `#${route.tag}` : 'Tags'}</h1>
          <p className="home-sub">{route.tag ? <button className="link-btn" onClick={() => navigate({ view: 'tags' })}>All tags</button> : `${tags.length} tags in ${vault.name}`}</p>
          {tagged ? <NoteList notes={tagged} openDoc={openDoc} /> : (
            <div className="tag-cloud">
              {tags.length === 0 && <div className="empty">No #tags yet.</div>}
              {tags.map(([t, set]) => <button key={t} className="tag-chip" onClick={() => navigate({ view: 'tags', tag: t })}>#{t}<span className="tag-chip-count">{set.size}</span></button>)}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="home">
      <div className="home-inner">
        <h1 className="home-greet">{greeting()}</h1>
        <p className="home-sub">{vault.name} · {files.length} {files.length === 1 ? 'note' : 'notes'} · {words.toLocaleString()} words</p>
        <div className="home-actions">
          <button className="btn btn-primary" onClick={() => createDoc()}><SquarePen size={14} strokeWidth={1.8} />New note<kbd style={{ marginLeft: 4, color: 'inherit', borderColor: 'currentColor', opacity: 0.6, background: 'transparent' }}>⌘N</kbd></button>
          <button className="btn" onClick={() => openPalette('files')}><Search size={14} strokeWidth={1.8} />Jump to…</button>
          <button className="btn" onClick={openDaily}><CalendarDays size={14} strokeWidth={1.8} />Today</button>
          <span className="flex" />
          <button className="btn" onClick={() => navigate({ view: 'tags' })} title="Tags"><Hash size={14} strokeWidth={1.8} /></button>
          <button className="btn" onClick={() => navigate({ view: 'graph' })} title="Graph"><Waypoints size={14} strokeWidth={1.8} /></button>
        </div>
        <div className="home-section"><span>Recently edited</span></div>
        {recent.length === 0 ? <div className="empty">Nothing here yet. Start a note with ⌘N.</div> : <NoteList notes={recent} openDoc={openDoc} />}
      </div>
    </div>
  );
}

function NoteList({ notes, openDoc }) {
  return (
    <div className="home-list">
      {notes.map((f) => (
        <button key={f.path} className="home-item" onClick={() => openDoc(f.path)}>
          <span className="home-item-title">{f.name}{f.folder && <span className="home-item-folder">{f.folder}</span>}</span>
          <span className="home-item-time">{relTime(f.mtime)}</span>
          <span className="home-item-ex">{excerpt(f.content, 140) || 'Empty note'}</span>
        </button>
      ))}
    </div>
  );
}
