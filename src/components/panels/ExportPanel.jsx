import React from 'react';
import { FileDown, FileType, FileCode2, FileText, ClipboardCopy, Eye, ExternalLink } from 'lucide-react';
import { toast } from '../ui.jsx';
import { fontStack } from '../../lib/themes.js';
import { splitFrontmatter, stripMarkdown } from '../../lib/vault.js';

function buildHTML(title, bodyHTML, prefs) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title>
<style>
body{font-family:${fontStack(prefs.font)};font-size:${prefs.size}px;line-height:${prefs.lineHeight};color:#222;max-width:680px;margin:48px auto;padding:0 24px}
h1,h2,h3{line-height:1.2;margin:1.6em 0 .5em}h1.title{font-size:2.4em;font-weight:400;margin-top:0}
blockquote{border-left:3px solid #ccc;margin:1em 0;padding:.2em 1em;color:#555}
code{font-family:ui-monospace,monospace;font-size:.9em;background:#f3f3f1;padding:.1em .3em;border-radius:4px}
pre{background:#f3f3f1;padding:12px 14px;border-radius:8px;overflow:auto}pre code{background:none;padding:0}
img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px 10px}mark{background:#ffe81a66}
.wl{color:#2173be;text-decoration:none}.wl-hide,.md-comment{display:none}.tag-pill{color:#2173be}
ul[data-type=taskList]{list-style:none;padding-left:0}ul[data-type=taskList] li{display:flex;gap:8px}
@page{margin:22mm}
</style></head><body><h1 class="title">${title.replace(/</g, '&lt;')}</h1>${bodyHTML}</body></html>`;
}

export default function ExportPanel({ editor, file, prefs, currentText }) {
  const name = file.name;
  const html = () => {
    const dom = editor.view.dom.cloneNode(true);
    dom.querySelectorAll('.wl-hide, .md-comment').forEach((n) => n.remove());
    dom.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
    return buildHTML(name, dom.innerHTML, prefs);
  };
  const save = async (format) => {
    try {
      const out = await window.api.exportFile({ defaultName: name, format, content: format === 'txt' ? stripMarkdown(splitFrontmatter(currentText()).body) : currentText(), html: format === 'html' || format === 'pdf' ? html() : undefined });
      if (out) toast(`Exported to ${out.split('/').pop()}`);
    } catch (e) { toast(`Export failed: ${e.message}`, 'error'); }
  };
  const copy = async (rich) => {
    if (rich) {
      const h = html();
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([editor.getText()], { type: 'text/plain' }) })]);
    } else await navigator.clipboard.writeText(currentText());
    toast(rich ? 'Copied as formatted text' : 'Copied as Markdown');
  };
  const Row = ({ icon: Icon, label, sub, onClick }) => (
    <button className="export-row" onClick={onClick}><Icon size={18} strokeWidth={1.4} /><span className="export-text"><span>{label}</span><span className="muted">{sub}</span></span></button>
  );
  return (
    <div className="export">
      <div className="label-caps">Save a copy</div>
      <Row icon={FileDown} label="PDF" sub="Print-ready, uses this document’s font" onClick={() => save('pdf')} />
      <Row icon={FileCode2} label="Web page (.html)" sub="A single self-contained file" onClick={() => save('html')} />
      <Row icon={FileType} label="Markdown (.md)" sub="Exactly what’s stored in your vault" onClick={() => save('md')} />
      <Row icon={FileText} label="Plain text (.txt)" sub="No formatting" onClick={() => save('txt')} />
      <div className="label-caps">Copy</div>
      <Row icon={ClipboardCopy} label="Copy as formatted text" sub="For email, Google Docs or Word" onClick={() => copy(true)} />
      <Row icon={ClipboardCopy} label="Copy as Markdown" sub="For Obsidian, GitHub or other editors" onClick={() => copy(false)} />
      <div className="label-caps">On this Mac</div>
      <Row icon={Eye} label="Reveal in Finder" sub={file.path} onClick={() => window.api.shell.reveal(file.path)} />
      <Row icon={ExternalLink} label="Open in Obsidian" sub="Opens this note in the Obsidian app" onClick={() => window.api.shell.openInObsidian(file.path)} />
    </div>
  );
}
