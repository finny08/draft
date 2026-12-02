import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// ---------- toasts ----------
const toastBus = new Set();
export function toast(message, kind = 'info', action) {
  toastBus.forEach((fn) => fn({ id: Math.random(), message, kind, action }));
}
export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const fn = (t) => {
      setItems((prev) => [...prev.slice(-2), t]);
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), t.action ? 6000 : 3200);
    };
    toastBus.add(fn);
    return () => toastBus.delete(fn);
  }, []);
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span>{t.message}</span>
          {t.action && <button className="toast-action" onClick={() => { t.action.run(); setItems((p) => p.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>,
    document.body,
  );
}

// ---------- hand-drawn ellipse (the active-item marker) ----------
export function Ellipse({ className = '' }) {
  return (
    <svg className={`ellipse ${className}`} viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M38 8 C 92 1, 170 4, 192 22 C 206 36, 168 54, 102 56 C 44 58, 6 50, 5 33 C 4 18, 36 9, 74 6 C 92 5, 104 5, 112 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ---------- floating layer positioned against an anchor ----------
export function Floating({ anchor, onClose, children, placement = 'bottom-start', className = '', offset = 6 }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ top: -9999, left: -9999 });
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
    const m = ref.current.getBoundingClientRect();
    let top = placement.startsWith('top') ? r.top - m.height - offset : r.bottom + offset;
    let left = placement.endsWith('end') ? r.right - m.width : placement.endsWith('center') ? r.left + r.width / 2 - m.width / 2 : r.left;
    if (top + m.height > window.innerHeight - 8) top = Math.max(8, r.top - m.height - offset);
    if (top < 8) top = r.bottom + offset;
    left = Math.min(Math.max(8, left), window.innerWidth - m.width - 8);
    setPos({ top, left });
  }, [anchor, placement, offset, children]);
  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (anchor?.contains?.(e.target)) return;
      onClose?.();
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [anchor, onClose]);
  return createPortal(<div ref={ref} className={`floating ${className}`} style={pos}>{children}</div>, document.body);
}

// ---------- dropdown menu ----------
export function Menu({ anchor, items, onClose, placement }) {
  const [active, setActive] = useState(-1);
  const actionable = items.map((it, i) => (it && !it.separator && !it.disabled && !it.heading ? i : -1)).filter((i) => i >= 0);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const cur = actionable.indexOf(active);
        const next = e.key === 'ArrowDown' ? actionable[(cur + 1) % actionable.length] : actionable[(cur - 1 + actionable.length) % actionable.length];
        setActive(next);
      } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); items[active].run?.(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <Floating anchor={anchor} onClose={onClose} placement={placement} className="menu" >
      <div role="menu">
        {items.filter(Boolean).map((it, i) => {
          if (it.separator) return <div key={i} className="menu-sep" />;
          if (it.heading) return <div key={i} className="menu-heading">{it.heading}</div>;
          const Icon = it.icon;
          return (
            <button key={i} role="menuitem" className={`menu-item${it.danger ? ' danger' : ''}${active === i ? ' active' : ''}${it.checked ? ' checked' : ''}`} disabled={it.disabled}
              onMouseEnter={() => setActive(i)} onClick={() => { it.run?.(); onClose(); }}>
              {Icon && <Icon size={15} strokeWidth={1.6} />}
              <span className="menu-label">{it.label}</span>
              {it.hint && <kbd>{it.hint}</kbd>}
              {it.checked && <span className="menu-check" aria-label="selected">✓</span>}
            </button>
          );
        })}
      </div>
    </Floating>
  );
}

export function useMenu() {
  const [state, setState] = useState(null);
  return {
    open: (e, items, placement) => { e.stopPropagation(); e.preventDefault(); setState({ anchor: e.currentTarget, items, placement }); },
    node: state && <Menu anchor={state.anchor} items={state.items} placement={state.placement} onClose={() => setState(null)} />,
  };
}

// ---------- modal ----------
export function Modal({ title, onClose, children, width = 480, className = '' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} style={{ width }} role="dialog" aria-modal="true" aria-label={title}>
        {title && (
          <div className="modal-head">
            <h2 className="display">{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={1.6} /></button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PromptModal({ title, label, initial = '', confirm = 'Save', onSubmit, onClose, options }) {
  const [value, setValue] = useState(initial);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <form className="modal-body" onSubmit={(e) => { e.preventDefault(); onSubmit(value); onClose(); }}>
        <label className="field">
          <span className="field-label">{label}</span>
          <input ref={ref} className="input" value={value} onChange={(e) => setValue(e.target.value)} list={options ? 'prompt-options' : undefined} />
          {options && <datalist id="prompt-options">{options.map((o) => <option key={o} value={o}>{o || 'Vault root'}</option>)}</datalist>}
        </label>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">{confirm}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmModal({ title, body, confirm = 'Confirm', danger, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose} width={420}>
      <div className="modal-body">
        <p className="modal-text">{body}</p>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className={`btn btn-primary${danger ? ' btn-danger' : ''}`} autoFocus onClick={() => { onConfirm(); onClose(); }}>{confirm}</button>
        </div>
      </div>
    </Modal>
  );
}

export function IconButton({ label, children, active, className = '', ...rest }) {
  return (
    <button className={`icon-btn${active ? ' is-active' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} className={`switch${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

export function Section({ title, children, defaultOpen = true, action }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`psection${open ? ' open' : ''}`}>
      <header className="psection-head">
        <button className="psection-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span>{title}</span>
          <span className="psection-sign" aria-hidden="true">{open ? '–' : '+'}</span>
        </button>
        {action}
      </header>
      {open && <div className="psection-body">{children}</div>}
    </section>
  );
}
