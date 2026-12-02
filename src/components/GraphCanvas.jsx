import React, { useEffect, useRef, useState } from 'react';

// Small force-directed graph on canvas. Nodes are notes; edges are resolved links.
export default function GraphCanvas({ files, index, center = null, depth = 2, showOrphans = true, showUnresolved = false, filter = '', onOpen, height }) {
  const ref = useRef(null);
  const wrapRef = useRef(null);
  const sim = useRef(null);
  const [size, setSize] = useState({ w: 300, h: 300 });

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: height || e.contentRect.height }));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [height]);

  // build graph
  useEffect(() => {
    const nodes = new Map(); const edges = [];
    const add = (id, label, kind = 'note') => { if (!nodes.has(id)) nodes.set(id, { id, label, kind, x: (Math.random() - 0.5) * 300, y: (Math.random() - 0.5) * 300, vx: 0, vy: 0, deg: 0 }); return nodes.get(id); };
    for (const f of files) {
      for (const o of index.outgoing.get(f.path) || []) {
        if (o.resolved && o.resolved !== f.path) edges.push([f.path, o.resolved]);
        else if (!o.resolved && showUnresolved && o.target && !/\.\w+$/.test(o.target)) edges.push([f.path, `?${o.target}`]);
      }
    }
    let keep = null;
    if (center) {
      keep = new Set([center]);
      let frontier = [center];
      for (let d = 0; d < depth; d++) {
        const next = [];
        for (const [a, b] of edges) {
          if (frontier.includes(a) && !keep.has(b)) { keep.add(b); next.push(b); }
          if (frontier.includes(b) && !keep.has(a)) { keep.add(a); next.push(a); }
        }
        frontier = next;
      }
    }
    const q = filter.trim().toLowerCase();
    for (const f of files) {
      if (keep && !keep.has(f.path)) continue;
      if (q && !f.name.toLowerCase().includes(q)) continue;
      add(f.path, f.name);
    }
    const list = edges.filter(([a, b]) => (!keep || (keep.has(a) && keep.has(b))));
    for (const [a, b] of list) {
      if (b.startsWith('?')) { if (nodes.has(a)) add(b, b.slice(1), 'ghost'); }
      if (nodes.has(a) && nodes.has(b)) { nodes.get(a).deg++; nodes.get(b).deg++; }
    }
    if (!showOrphans && !center) for (const [id, n] of nodes) if (!n.deg) nodes.delete(id);
    const prev = sim.current?.nodes;
    if (prev) for (const [id, n] of nodes) { const p = prev.get(id); if (p) { n.x = p.x; n.y = p.y; } }
    if (center && nodes.has(center)) { const c = nodes.get(center); c.x = 0; c.y = 0; }
    sim.current = { nodes, edges: list.filter(([a, b]) => nodes.has(a) && nodes.has(b)), alpha: 1, hover: null, view: sim.current?.view || { x: 0, y: 0, k: nodes.size < 30 ? 1.35 : 1 }, drag: null };
  }, [files, index, center, depth, showOrphans, showUnresolved, filter]);

  // render loop
  useEffect(() => {
    const canvas = ref.current; const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr; canvas.height = size.h * dpr;
    canvas.style.width = `${size.w}px`; canvas.style.height = `${size.h}px`;
    let raf;
    const css = getComputedStyle(document.documentElement);
    const col = (v) => css.getPropertyValue(v).trim();
    const tick = () => {
      const s = sim.current; if (!s) { raf = requestAnimationFrame(tick); return; }
      const nodes = [...s.nodes.values()];
      if (s.alpha > 0.01) {
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            let dx = a.x - b.x; let dy = a.y - b.y; let d2 = dx * dx + dy * dy || 0.01;
            if (d2 > 90000) continue;
            const f = (900 / d2) * s.alpha; const d = Math.sqrt(d2);
            dx /= d; dy /= d; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
          }
        }
        for (const [ia, ib] of s.edges) {
          const a = s.nodes.get(ia); const b = s.nodes.get(ib);
          const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const f = (d - (nodes.length < 30 ? 120 : 70)) * 0.02 * s.alpha;
          a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
        }
        for (const n of nodes) {
          n.vx -= n.x * 0.004 * s.alpha; n.vy -= n.y * 0.004 * s.alpha;
          if (s.drag?.node === n) continue;
          n.vx *= 0.82; n.vy *= 0.82; n.x += n.vx; n.y += n.vy;
        }
        s.alpha *= 0.985;
      }
      const { x: vx, y: vy, k } = s.view;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      ctx.translate(size.w / 2 + vx, size.h / 2 + vy); ctx.scale(k, k);
      const hov = s.hover;
      const neighbors = new Set();
      if (hov) for (const [a, b] of s.edges) { if (a === hov) neighbors.add(b); if (b === hov) neighbors.add(a); }
      ctx.lineWidth = 1 / k;
      for (const [ia, ib] of s.edges) {
        const a = s.nodes.get(ia); const b = s.nodes.get(ib);
        const lit = hov && (ia === hov || ib === hov);
        ctx.strokeStyle = lit ? col('--brand-blue') : col('--border-tertiary');
        ctx.globalAlpha = hov && !lit ? 0.25 : 0.9;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      for (const n of nodes) {
        const r = 3.5 + Math.min(8, Math.sqrt(n.deg) * 1.8);
        const isC = n.id === center; const lit = n.id === hov || neighbors.has(n.id);
        ctx.globalAlpha = hov && !lit ? 0.3 : 1;
        ctx.fillStyle = isC || n.id === hov ? col('--brand-blue') : n.kind === 'ghost' ? col('--border-tertiary') : col('--content-secondary');
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        if (k > 0.6 || lit || isC || nodes.length < 40) {
          ctx.fillStyle = col('--content-primary');
          ctx.globalAlpha = hov && !lit ? 0.25 : isC || lit ? 1 : 0.75;
          ctx.font = `${isC ? 600 : 500} ${11 / Math.max(k, 0.8)}px Manrope, system-ui`;
          ctx.textAlign = 'center';
          ctx.fillText(n.label.length > 28 ? n.label.slice(0, 27) + '…' : n.label, n.x, n.y + r + 13 / Math.max(k, 0.8));
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, center]);

  const toWorld = (e) => {
    const r = ref.current.getBoundingClientRect(); const { x, y, k } = sim.current.view;
    return { x: (e.clientX - r.left - size.w / 2 - x) / k, y: (e.clientY - r.top - size.h / 2 - y) / k };
  };
  const hit = (p) => {
    let best = null; let bd = 14 / sim.current.view.k;
    for (const n of sim.current.nodes.values()) { const d = Math.hypot(n.x - p.x, n.y - p.y); if (d < bd) { bd = d; best = n; } }
    return best;
  };

  return (
    <div ref={wrapRef} className="graph-wrap" style={height ? { height } : undefined}>
      <canvas ref={ref} className="graph-canvas" role="img" aria-label="Graph of linked notes"
        onMouseMove={(e) => {
          const s = sim.current; if (!s) return;
          const p = toWorld(e);
          if (s.drag?.node) { s.drag.node.x = p.x; s.drag.node.y = p.y; s.drag.moved = true; s.alpha = Math.max(s.alpha, 0.3); return; }
          if (s.drag?.pan) { s.view.x += e.movementX; s.view.y += e.movementY; s.drag.moved = true; return; }
          const n = hit(p); s.hover = n?.id || null; ref.current.style.cursor = n ? 'pointer' : 'grab';
        }}
        onMouseDown={(e) => { const s = sim.current; const n = hit(toWorld(e)); s.drag = n ? { node: n } : { pan: true }; }}
        onMouseUp={() => { const s = sim.current; const d = s.drag; s.drag = null; if (d?.node && !d.moved && d.node.kind !== 'ghost') onOpen?.(d.node.id); else if (d?.node && !d.moved && d.node.kind === 'ghost') onOpen?.(d.node.label, true); }}
        onMouseLeave={() => { if (sim.current) { sim.current.hover = null; sim.current.drag = null; } }}
        onWheel={(e) => { const v = sim.current.view; const nk = Math.min(3, Math.max(0.3, v.k * (e.deltaY < 0 ? 1.1 : 0.9))); v.k = nk; }}
      />
    </div>
  );
}
