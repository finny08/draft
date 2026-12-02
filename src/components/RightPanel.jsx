import React, { Suspense, lazy } from 'react';
import { Type, ListTree, Replace, BarChart3, History, MessageSquare, Link2, Braces, Share, GitBranch, MoreHorizontal, X } from 'lucide-react';
import { IconButton, useMenu } from './ui.jsx';
import FormatPanel from './panels/FormatPanel.jsx';
import OutlinePanel from './panels/OutlinePanel.jsx';
const FindPanel = lazy(() => import('./panels/FindPanel.jsx'));
const InsightsPanel = lazy(() => import('./panels/InsightsPanel.jsx'));
const HistoryPanel = lazy(() => import('./panels/HistoryPanel.jsx'));
const CommentsPanel = lazy(() => import('./panels/CommentsPanel.jsx'));
import LinksPanel from './panels/LinksPanel.jsx';
const PropertiesPanel = lazy(() => import('./panels/PropertiesPanel.jsx'));
const ExportPanel = lazy(() => import('./panels/ExportPanel.jsx'));
const AlternatesPanel = lazy(() => import('./panels/AlternatesPanel.jsx'));

// Tabs that are always one click away; the rest sit behind "More".
export const PANELS = [
  { id: 'outline', label: 'Outline', icon: ListTree, C: OutlinePanel, tab: true },
  { id: 'links', label: 'Links', icon: Link2, C: LinksPanel, tab: true },
  { id: 'history', label: 'Version history', icon: History, C: HistoryPanel, tab: true },
  { id: 'format', label: 'Text', icon: Type, C: FormatPanel, tab: true },
  { id: 'comments', label: 'Comments', icon: MessageSquare, C: CommentsPanel },
  { id: 'alternates', label: 'Alternate versions', icon: GitBranch, C: AlternatesPanel },
  { id: 'insights', label: 'Writing stats', icon: BarChart3, C: InsightsPanel },
  { id: 'find', label: 'Find and replace', icon: Replace, C: FindPanel },
  { id: 'properties', label: 'Properties', icon: Braces, C: PropertiesPanel },
  { id: 'export', label: 'Export', icon: Share, C: ExportPanel },
];

export default function RightPanel(props) {
  const { panel, setPanel, index, file, meta, drafts } = props;
  const menu = useMenu();
  const def = PANELS.find((p) => p.id === panel.view) || PANELS[0];
  const pick = (id) => setPanel({ open: true, view: id });

  const badge = (id) => {
    if (id === 'links') return index.backlinks.get(file.path)?.size || null;
    if (id === 'comments') return (meta.comments || []).filter((c) => !c.resolved).length || null;
    if (id === 'alternates') return drafts?.length || null;
    return null;
  };
  const more = PANELS.filter((p) => !p.tab);

  return (
    <aside className="rpanel" aria-label="Note tools">
      <div className="rpanel-tabs" role="tablist">
        <div className="drag-strip" />
        {PANELS.filter((p) => p.tab).map((p) => (
          <IconButton key={p.id} role="tab" aria-selected={def.id === p.id} label={p.label} active={def.id === p.id} onClick={() => pick(p.id)}>
            <p.icon size={15} strokeWidth={1.6} />
            {badge(p.id) && def.id !== p.id ? <span className="rpanel-badge">{badge(p.id)}</span> : null}
          </IconButton>
        ))}
        <IconButton label="More tools" active={!def.tab} onClick={(e) => menu.open(e, more.map((p) => ({ label: badge(p.id) ? `${p.label} (${badge(p.id)})` : p.label, icon: p.icon, checked: def.id === p.id, hint: p.id === 'find' ? '⌘F' : undefined, run: () => pick(p.id) })), 'bottom-end')}>
          <MoreHorizontal size={15} strokeWidth={1.6} />
        </IconButton>
        <span className="flex" />
        <IconButton label="Close panel (⌘⌥\)" onClick={() => setPanel((p) => ({ ...p, open: false }))}><X size={15} strokeWidth={1.6} /></IconButton>
      </div>
      <h2 className="rpanel-title">{def.label}</h2>
      <div className="rpanel-body">
        <Suspense fallback={null}><def.C {...props} /></Suspense>
      </div>
      {menu.node}
    </aside>
  );
}
