import React, { useEffect, useRef, useState } from 'react';
import { X, Target, AlignCenterVertical, Rows3, Square } from 'lucide-react';
import { Floating, toast } from './ui.jsx';

export const FOCUS_STYLES = [
  { id: 'page', label: 'Page', hint: 'Your text on a sheet, like Word' },
  { id: 'plain', label: 'Plain', hint: 'Just the text on the theme background' },
  { id: 'dark', label: 'Dark room', hint: 'Soft text on black, whatever the theme' },
];

const fmtClock = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
};
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

// Everything focus mode draws around the text:
//  - a bar that appears when the pointer reaches the top edge (like Word's ribbon, but small)
//  - a hairline progress bar along the bottom edge when a goal is set
//  - quiet session stats in the corner that vanish while you type
export default function FocusChrome({ session, setGoal, fileName, words, settings, updateSettings, toggleFocus }) {
  const [now, setNow] = useState(Date.now());
  const [goalAnchor, setGoalAnchor] = useState(null);
  const [peek, setPeek] = useState(true); // show the bar briefly on entry so it's discoverable
  const celebrated = useRef(null);

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { const t = setTimeout(() => setPeek(false), 2200); return () => clearTimeout(t); }, [session.startAt]);

  const written = session.written;
  const goal = session.goal;
  const progress = !goal ? 0
    : goal.type === 'words' ? Math.min(1, Math.max(0, written) / goal.value)
    : Math.min(1, (now - goal.startAt) / (goal.value * 60000));
  const done = goal && progress >= 1;

  // celebrate once per session
  useEffect(() => {
    if (!done || celebrated.current === session.startAt) return;
    celebrated.current = session.startAt;
    toast(goal.type === 'words' ? `Goal reached: ${plural(goal.value, 'word')}` : `${goal.value} minutes done`);
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const goalLabel = !goal ? 'Goal'
    : goal.type === 'words' ? `${Math.max(0, written).toLocaleString()} / ${goal.value.toLocaleString()}`
    : done ? 'Time’s up' : `${fmtClock(goal.value * 60000 - (now - goal.startAt))} left`;

  const T = ({ on, label, onClick, children }) => (
    <button className={`fbar-btn${on ? ' is-on' : ''}`} onClick={onClick} aria-pressed={!!on} title={label} aria-label={label}>{children}</button>
  );

  return (
    <>
      <div className={`focus-top${peek || goalAnchor ? ' is-peek' : ''}`}>
        <div className="fbar" role="toolbar" aria-label="Focus mode">
          <span className="fbar-title" title={fileName}>{fileName}</span>
          <span className="fbar-sep" />
          <button className={`fbar-goal${goal ? ' has-goal' : ''}${done ? ' is-done' : ''}`} onClick={(e) => setGoalAnchor(e.currentTarget)} title="Set a goal for this session">
            <Target size={13} strokeWidth={1.8} />{goalLabel}
          </button>
          <span className="fbar-sep" />
          <T on={settings.dimParagraphs} label="Dim other paragraphs" onClick={() => updateSettings({ dimParagraphs: !settings.dimParagraphs })}><Rows3 size={15} strokeWidth={1.7} /></T>
          <T on={settings.typewriter} label="Typewriter scrolling" onClick={() => updateSettings({ typewriter: !settings.typewriter })}><AlignCenterVertical size={15} strokeWidth={1.7} /></T>
          <span className="fbar-sep" />
          <button className="fbar-exit" onClick={() => toggleFocus(false)} title="Leave focus mode (Esc)"><X size={14} strokeWidth={1.8} />Esc</button>
        </div>
      </div>

      {goal && <div className={`focus-progress${done ? ' is-done' : ''}`} aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>}

      <div className="focus-corner" aria-hidden="true">
        <span>{plural(words, 'word')}</span>
      </div>

      {goalAnchor && <GoalPopover anchor={goalAnchor} goal={goal} onClose={() => setGoalAnchor(null)} onPick={(g) => { setGoal(g); setGoalAnchor(null); }} />}
    </>
  );
}

function GoalPopover({ anchor, goal, onClose, onPick }) {
  const [custom, setCustom] = useState('');
  const is = (type, value) => goal?.type === type && goal?.value === value;
  return (
    <Floating anchor={anchor} onClose={onClose} placement="bottom-center" className="popover goal-pop">
      <div className="goal-label">Words this session</div>
      <div className="goal-row">
        {[250, 500, 1000, 2000].map((n) => <button key={n} className={`chip${is('words', n) ? ' is-on' : ''}`} onClick={() => onPick({ type: 'words', value: n })}>{n.toLocaleString()}</button>)}
        <form onSubmit={(e) => { e.preventDefault(); const n = parseInt(custom, 10); if (n > 0) onPick({ type: 'words', value: n }); }}>
          <input className="input input-sm goal-custom" inputMode="numeric" placeholder="Other" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} aria-label="Custom word goal" />
        </form>
      </div>
      <div className="goal-label">Or a timed sprint</div>
      <div className="goal-row">
        {[15, 25, 45, 60].map((n) => <button key={n} className={`chip${is('time', n) ? ' is-on' : ''}`} onClick={() => onPick({ type: 'time', value: n })}>{n} min</button>)}
      </div>
      {goal && <button className="link-btn goal-clear" onClick={() => onPick(null)}><Square size={10} />Clear goal</button>}
    </Floating>
  );
}
