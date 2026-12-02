import React from 'react';
import { FolderOpen, FolderPlus, Folder } from 'lucide-react';

export default function Welcome({ recent, onOpen, onCreate, onOpenPath }) {
  return (
    <div className="welcome">
      <div className="drag-strip" />
      <div className="welcome-inner">
        <h1 className="welcome-mark">Draft</h1>
        <p className="welcome-lede">A quiet place to write. Every note is a plain Markdown file in a folder you own, so the same vault opens in Obsidian.</p>
        <div className="welcome-actions">
          <button className="welcome-row" onClick={onOpen}>
            <FolderOpen size={18} strokeWidth={1.5} />
            <span><div className="welcome-row-title">Open a folder</div><div className="welcome-row-sub">An Obsidian vault or any folder of notes</div></span>
          </button>
          <button className="welcome-row" onClick={onCreate}>
            <FolderPlus size={18} strokeWidth={1.5} />
            <span><div className="welcome-row-title">Create a new vault</div><div className="welcome-row-sub">Starts with a few example notes you can delete</div></span>
          </button>
        </div>
        {recent?.length > 0 && (
          <div className="welcome-recent">
            <div className="label-caps">Recent vaults</div>
            <div className="welcome-actions">
              {recent.map((p) => (
                <button key={p} className="welcome-row" onClick={() => onOpenPath(p)}>
                  <Folder size={16} strokeWidth={1.5} />
                  <span><div className="welcome-row-title">{p.split('/').filter(Boolean).pop()}</div><div className="welcome-row-sub">{p.replace(/^\/Users\/[^/]+/, '~')}</div></span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
