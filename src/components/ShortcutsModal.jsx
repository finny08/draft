import React from 'react';
import { Modal } from './ui.jsx';

const GROUPS = [
  ['Move around', [['Jump to a note', '⌘O  or  ⌘K'], ['Switch vault', '⌘⇧O'], ['Command palette', '⌘P'], ['New note', '⌘N'], ['Back / forward', '⌘[  ⌘]'], ['Toggle sidebar', '⌘\\'], ['Toggle side panel', '⌘⌥\\'], ['Light / dark', '⌘⇧L'], ['Settings', '⌘,']]],
  ['Write', [['Bold / italic / underline', '⌘B  ⌘I  ⌘U'], ['Link selected text', '⌘K'], ['Highlight', '⌘⇧H'], ['Heading 1–3', '⌘⌥1–3'], ['Link a note', '[['], ['Tag', '#word'], ['Strikethrough', '⌘⇧S']]],
  ['This note', [['Focus mode', '⌘⇧F  (Esc leaves)'], ['Find and replace', '⌘F'], ['Save a named version', '⌘S'], ['Markdown source', '⌘E'], ['Comment on selection', '⌘⌥M']]],
];

export default function ShortcutsModal({ onClose }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} width={640}>
      <div className="modal-body shortcuts">
        {GROUPS.map(([name, rows]) => (
          <div key={name} className="shortcut-group">
            <div className="label-caps">{name}</div>
            {rows.map(([label, keys]) => (
              <div key={label} className="shortcut-row"><span>{label}</span><kbd>{keys}</kbd></div>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}
