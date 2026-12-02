import React, { useMemo } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { Section } from '../ui.jsx';
import { splitFrontmatter, stripMarkdown, WIKILINK_RE } from '../../lib/vault.js';

function contexts(content, matcher, max = 2) {
  const body = splitFrontmatter(content).body;
  const out = [];
  for (const para of body.split(/\n{2,}|\n(?=[-*#>])/)) {
    if (matcher(para)) {
      const t = stripMarkdown(para).replace(/\s+/g, ' ').trim();
      out.push(t.length > 220 ? t.slice(0, t.lastIndexOf(' ', 220)) + '…' : t);
    }
    if (out.length >= max) break;
  }
  return out;
}

export default function LinksPanel({ file, files, index, openDoc, openLinkTarget, editor }) {
  const back = [...(index.backlinks.get(file.path)?.keys() || [])].map((p) => index.byPath.get(p)).filter(Boolean);
  const outgoing = index.outgoing.get(file.path) || [];
  const uniqOut = [...new Map(outgoing.filter((o) => !o.embed || !/\.\w+$/.test(o.target)).map((o) => [o.resolved || o.target, o])).values()];
  const linkedHere = new Set(back.map((f) => f.path));

  const unlinked = useMemo(() => {
    if (file.name.length < 3) return [];
    const re = new RegExp(`(^|[^\\p{L}\\[|])${file.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\]])`, 'iu');
    return files.filter((f) => f.path !== file.path && !linkedHere.has(f.path) && re.test(splitFrontmatter(f.content).body.replace(WIKILINK_RE, '')))
      .map((f) => ({ f, ctx: contexts(f.content.replace(WIKILINK_RE, ''), (p) => re.test(p), 1) })).slice(0, 20);
  }, [files, file.path, file.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const linkMention = async (f) => {
    const re = new RegExp(`(^|[^\\p{L}\\[|])(${file.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\p{L}\\]])`, 'iu');
    const { frontmatter, body } = splitFrontmatter(f.content);
    const next = frontmatter + body.replace(re, (_m, pre, word) => `${pre}${word === file.name ? `[[${file.name}]]` : `[[${file.name}|${word}]]`}`);
    await window.api.file.write(f.path, next);
  };

  const curTags = file._tags || [];

  return (
    <div className="links">
      <Section title={`Linked mentions (${back.length})`}>
        {!back.length && <p className="hint">No other notes link here yet. Type <code>[[{file.name}]]</code> in another note to connect it.</p>}
        {back.map((f) => (
          <button key={f.path} className="mention" onClick={() => openDoc(f.path, { heading: undefined })}>
            <span className="mention-title display-sm">{f.name}</span>
            {contexts(f.content, (p) => [...p.matchAll(WIKILINK_RE)].some((m) => index.resolve(m[2], f.path) === file.path)).map((c, i) => <span key={i} className="mention-ctx">{c}</span>)}
          </button>
        ))}
      </Section>
      <Section title={`Unlinked mentions (${unlinked.length})`} defaultOpen={unlinked.length > 0}>
        {!unlinked.length && <p className="hint">Notes that mention “{file.name}” without linking it will appear here.</p>}
        {unlinked.map(({ f, ctx }) => (
          <div key={f.path} className="mention">
            <button className="mention-title display-sm" onClick={() => openDoc(f.path)}>{f.name}</button>
            {ctx.map((c, i) => <span key={i} className="mention-ctx">{c}</span>)}
            <button className="link-btn" onClick={() => linkMention(f)}><Plus size={13} />Link it</button>
          </div>
        ))}
      </Section>
      <Section title={`Outgoing links (${uniqOut.length})`}>
        {!uniqOut.length && <p className="hint">Links you add to this document appear here.</p>}
        {uniqOut.map((o) => (
          <button key={o.resolved || o.target} className={`out-link${o.resolved ? '' : ' is-unresolved'}`} onClick={() => openLinkTarget(o.target, file.path)}>
            <ArrowUpRight size={14} strokeWidth={1.6} />
            <span>{o.resolved ? index.byPath.get(o.resolved)?.name : o.target}</span>
            {!o.resolved && <span className="muted">Not created yet</span>}
          </button>
        ))}
      </Section>
      {curTags.length > 0 && (
        <Section title="Tags">
          <div className="chips">{curTags.map((t) => <span key={t} className="chip chip-static">#{t} <span className="muted">{index.tags.get(t)?.size}</span></span>)}</div>
        </Section>
      )}
    </div>
  );
}
