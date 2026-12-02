import React from 'react';
import { ChevronDown } from 'lucide-react';
import { THEMES, EDITOR_FONTS, resolveTheme } from '../lib/themes.js';
import { Toggle } from './ui.jsx';
import { FOCUS_STYLES } from './FocusChrome.jsx';

export default function Settings({ settings, updateSettings, vault, files, recentVaults, onSwitchVault, onOpenVaultPath }) {
  const Select = ({ value, onChange, children, style }) => (
    <div className="select-wrap set-control">
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)} style={style}>{children}</select>
      <ChevronDown size={14} className="select-chev" />
    </div>
  );
  const Row = ({ label, sub, children }) => (
    <div className="set-row"><div><div className="set-label">{label}</div>{sub && <div className="set-sub">{sub}</div>}</div>{children}</div>
  );
  return (
    <div className="settings">
      <div className="settings-inner">
        <h1>Settings</h1>

        <section className="set-section">
          <h2 className="set-title">Appearance</h2>
          <div className="set-card">
            <div className="theme-grid" role="radiogroup" aria-label="Theme">
              <ThemeCard label="Match system" t={THEMES[resolveTheme('system')]} on={settings.theme === 'system'} onPick={() => updateSettings({ theme: 'system' })} />
              {Object.entries(THEMES).map(([id, t]) => <ThemeCard key={id} label={t.label} t={t} on={resolveTheme(settings.theme) === id && settings.theme !== 'system'} onPick={() => updateSettings({ theme: id })} />)}
            </div>
          </div>
        </section>

        <section className="set-section">
          <h2 className="set-title">Writing</h2>
          <div className="set-card">
            <Row label="Font" sub="A note can override it under Text in the side panel.">
              <Select value={settings.editorFont} onChange={(v) => updateSettings({ editorFont: v })} style={{ fontFamily: EDITOR_FONTS.find((f) => f.id === settings.editorFont)?.stack }}>
                {EDITOR_FONTS.map((f) => <option key={f.id} value={f.id}>{f.id}</option>)}
              </Select>
            </Row>
            <Row label="Text size">
              <Select value={settings.fontSize} onChange={(v) => updateSettings({ fontSize: Number(v) })}>
                {[15, 16, 17, 18, 19, 20, 21, 22, 24].map((n) => <option key={n} value={n}>{n} px</option>)}
              </Select>
            </Row>
            <Row label="Line spacing">
              <Select value={settings.lineHeight} onChange={(v) => updateSettings({ lineHeight: Number(v) })}>
                {[1.5, 1.6, 1.7, 1.8, 2].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Row>
            <Row label="Line length" sub="How wide the text column gets on a big window.">
              <div className="segmented set-control">
                {[[600, 'Narrow'], [680, 'Medium'], [780, 'Wide']].map(([v, l]) => <button key={v} className={(settings.measure || 680) === v ? 'is-on' : ''} onClick={() => updateSettings({ measure: v })}>{l}</button>)}
              </div>
            </Row>
            <Row label="Layout" sub="Pages shows the note as sheets of paper.">
              <div className="segmented set-control">
                {[['pageless', 'Pageless'], ['pages', 'Pages']].map(([v, l]) => <button key={v} className={settings.layout === v ? 'is-on' : ''} onClick={() => updateSettings({ layout: v })}>{l}</button>)}
              </div>
            </Row>
            <Row label="Indent paragraphs" sub="Book-style first-line indents instead of a gap between paragraphs. Display only; the file is unchanged.">
              <Toggle checked={!!settings.indentParagraphs} onChange={(v) => updateSettings({ indentParagraphs: v })} label="Indent paragraphs" />
            </Row>
            <Row label="Smart punctuation" sub="Curly quotes, em dashes from --, and … from three periods.">
              <Toggle checked={settings.smartQuotes} onChange={(v) => updateSettings({ smartQuotes: v })} label="Smart punctuation" />
            </Row>
            <Row label="Underline spelling mistakes">
              <Toggle checked={settings.spellcheck} onChange={(v) => updateSettings({ spellcheck: v })} label="Spell check" />
            </Row>
          </div>
        </section>

        <section className="set-section">
          <h2 className="set-title">Focus mode (⌘⇧F)</h2>
          <div className="set-card">
            <Row label="Backdrop" sub="Page puts your text on a sheet like Word. Dark room is soft text on black in any theme.">
              <div className="segmented set-control">
                {FOCUS_STYLES.map((f) => <button key={f.id} className={(settings.focusStyle || 'page') === f.id ? 'is-on' : ''} onClick={() => updateSettings({ focusStyle: f.id })}>{f.label}</button>)}
              </div>
            </Row>
            <Row label="Go full screen" sub="Like Word’s focus view. Leaving focus mode restores the window.">
              <Toggle checked={settings.focusFullscreen} onChange={(v) => updateSettings({ focusFullscreen: v })} label="Full screen in focus mode" />
            </Row>
            <Row label="Dim other paragraphs" sub="Only the paragraph you are writing stays at full strength. Also in the focus bar.">
              <Toggle checked={settings.dimParagraphs} onChange={(v) => updateSettings({ dimParagraphs: v })} label="Dim other paragraphs" />
            </Row>
            <Row label="Typewriter scrolling" sub="Keeps the line you are typing at the same height on screen. Also in the focus bar.">
              <Toggle checked={settings.typewriter} onChange={(v) => updateSettings({ typewriter: v })} label="Typewriter scrolling" />
            </Row>
          </div>
        </section>

        <section className="set-section">
          <h2 className="set-title">Notes</h2>
          <div className="set-card">
            <Row label="Folder for new notes" sub="Used for ⌘N from home and for notes created from links.">
              <Select value={settings.newNoteFolder} onChange={(v) => updateSettings({ newNoteFolder: v })}>
                <option value="">Vault root</option>
                {vault.folders.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Row>
            <Row label="Automatic versions" sub="How often a copy is kept in version history while you write.">
              <Select value={settings.snapshotMinutes} onChange={(v) => updateSettings({ snapshotMinutes: Number(v) })}>
                {[5, 10, 20, 30, 60].map((n) => <option key={n} value={n}>Every {n} minutes</option>)}
              </Select>
            </Row>
          </div>
        </section>

        <section className="set-section">
          <h2 className="set-title">Vault</h2>
          <div className="set-card">
            <Row label={vault.name} sub={<><span className="mono-path">{vault.root}</span><br />{files.length} Markdown files. History, comments and alternates live in the hidden <code>.draft</code> folder, which Obsidian ignores.</>}>
              <div className="set-actions">
                <button className="btn btn-sm" onClick={() => window.api.shell.reveal('.')}>Reveal</button>
                <button className="btn btn-sm" onClick={onSwitchVault}>Open folder…</button>
              </div>
            </Row>
            {recentVaults.filter((p) => p !== vault.root).map((p) => (
              <Row key={p} label={p.split('/').filter(Boolean).pop()} sub={<span className="mono-path">{p}</span>}>
                <button className="btn btn-sm" onClick={() => onOpenVaultPath(p)}>Switch</button>
              </Row>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function ThemeCard({ label, t, on, onPick }) {
  return (
    <button role="radio" aria-checked={on} className={`theme-card${on ? ' is-on' : ''}`} onClick={onPick}>
      <span className="theme-preview">
        <span className="theme-side" style={{ background: t.side, borderRight: `1px solid ${t.line}` }} />
        <span className="theme-page" style={{ background: t.bg, color: t.text }}>
          <span className="theme-aa">Aa</span>
          <span className="theme-line" style={{ background: t.text3 }} />
          <span className="theme-line short" style={{ background: t.text3 }} />
        </span>
      </span>
      <span className="theme-name">{label}</span>
    </button>
  );
}
