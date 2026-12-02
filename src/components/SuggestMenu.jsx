import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Plus } from 'lucide-react';
import { suggestStore } from '../editor/extensions.js';

export default function SuggestMenu() {
  const [s, setS] = useState(suggestStore.state);
  const [sel, setSelState] = useState(0);
  const selRef = useRef(0);
  const setSel = (v) => { const n = typeof v === 'function' ? v(selRef.current) : v; selRef.current = n; setSelState(n); };
  useEffect(() => suggestStore.subscribe((next) => { setS(next); setSel(0); }), []);
  useEffect(() => {
    suggestStore.keyHandler = (e) => {
      const st = suggestStore.state;
      if (!st || !st.items.length) return false;
      if (e.key === 'ArrowDown') { setSel((i) => (i + 1) % st.items.length); return true; }
      if (e.key === 'ArrowUp') { setSel((i) => (i - 1 + st.items.length) % st.items.length); return true; }
      if (e.key === 'Enter' || e.key === 'Tab') {
        st.command(st.items[Math.min(selRef.current, st.items.length - 1)]);
        setSel(0);
        return true;
      }
      if (e.key === 'Escape') { suggestStore.set(null); return true; }
      return false;
    };
    return () => { suggestStore.keyHandler = null; };
  }, []);
  if (!s || !s.rect || !s.items.length) return null;
  const top = Math.min(s.rect.bottom + 6, window.innerHeight - 300);
  return createPortal(
    <div className="suggest" style={{ top, left: Math.min(s.rect.left, window.innerWidth - 320) }} role="listbox" aria-label="Link to a note">
      {s.items.map((it, i) => (
        <button key={i} role="option" aria-selected={i === sel} className={`suggest-item${i === sel ? ' is-sel' : ''}`} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); s.command(it); }}>
          {it.create ? <Plus size={14} strokeWidth={1.8} /> : <FileText size={14} strokeWidth={1.5} />}
          <span className="suggest-name">{it.create ? `Link to new note “${it.name}”` : it.name}</span>
          {!it.create && it.folder && <span className="suggest-folder">{it.folder}</span>}
        </button>
      ))}
    </div>,
    document.body,
  );
}
