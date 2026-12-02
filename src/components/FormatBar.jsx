import React from 'react';
import { BubbleMenu } from '@tiptap/react';
import { Bold, Italic, Strikethrough, Highlighter, Link, Quote, MessageSquarePlus, EyeOff } from 'lucide-react';
import { useEditorTick, wrapHidden, LinkPopover } from './Toolbar.jsx';

// Appears over selected text: the handful of formats people actually reach for
// while drafting. Everything else lives in Markdown shortcuts or the Text panel.
export default function FormatBar({ editor, files, onComment, linkAnchor, setLinkAnchor }) {
  useEditorTick(editor);
  if (!editor) return null;
  const is = (n, a) => editor.isActive(n, a);
  const run = (fn) => () => fn(editor.chain().focus()).run();
  const B = ({ label, active, onClick, children, className = '' }) => (
    <button className={`tb-btn ${className}${active ? ' is-active' : ''}`} aria-label={label} title={label} aria-pressed={!!active}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );
  return (
    <>
      <BubbleMenu editor={editor} tippyOptions={{ duration: 120, placement: 'top', maxWidth: 'none', offset: [0, 10] }}
        shouldShow={({ state, from, to }) => from !== to && !state.selection.node && state.doc.textBetween(from, to, ' ').trim().length > 0}>
        <div className="bubble" role="toolbar" aria-label="Format selection">
          <B label="Heading 1 (⌘⌥1)" className="tb-text" active={is('heading', { level: 1 })} onClick={run((c) => c.toggleHeading({ level: 1 }))}>H1</B>
          <B label="Heading 2 (⌘⌥2)" className="tb-text" active={is('heading', { level: 2 })} onClick={run((c) => c.toggleHeading({ level: 2 }))}>H2</B>
          <span className="tb-sep" />
          <B label="Bold (⌘B)" active={is('bold')} onClick={run((c) => c.toggleBold())}><Bold size={15} strokeWidth={2.2} /></B>
          <B label="Italic (⌘I)" active={is('italic')} onClick={run((c) => c.toggleItalic())}><Italic size={15} strokeWidth={1.8} /></B>
          <B label="Strikethrough (⌘⇧S)" active={is('strike')} onClick={run((c) => c.toggleStrike())}><Strikethrough size={15} strokeWidth={1.8} /></B>
          <B label="Highlight (⌘⇧H)" active={is('highlight')} onClick={run((c) => c.toggleHighlight())}><Highlighter size={15} strokeWidth={1.8} /></B>
          <span className="tb-sep" />
          <B label="Link (⌘K)" active={is('link')} onClick={(e) => setLinkAnchor(e.currentTarget)}><Link size={15} strokeWidth={1.8} /></B>
          <B label="Quote" active={is('blockquote')} onClick={run((c) => c.toggleBlockquote())}><Quote size={15} strokeWidth={1.8} /></B>
          <B label="Hidden note (%%…%%)" onClick={() => wrapHidden(editor)}><EyeOff size={15} strokeWidth={1.8} /></B>
          <B label="Comment (⌘⌥M)" onClick={onComment}><MessageSquarePlus size={15} strokeWidth={1.8} /></B>
        </div>
      </BubbleMenu>
      {linkAnchor && <LinkPopover anchor={linkAnchor} editor={editor} files={files} onClose={() => setLinkAnchor(null)} />}
    </>
  );
}
