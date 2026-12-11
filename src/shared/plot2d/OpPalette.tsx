import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './OpPalette.css';

type Kind = 'div' | 'curl';

// The ∇·F and ∇×F chips of a 2D plane: drag one onto the plane, or click it (a point near the
// centre), to add a line div(F)(p) / curl(F)(p) there (onAdd writes it). The point can then be typed
// exactly in the line, or the probe dragged; × removes all the probe lines.

export function OpPalette({ count, canvas, view, field, onAdd, onClear }: {
  /** How many probe lines there are (× shows when there is one). */
  count: number;
  /** A selector for the plane's canvas. */
  canvas: string;
  /** The view now: its centre and half-width. */
  view: () => { centerX: number; centerY: number; range: number };
  /** The field's name, for the tooltips. */
  field: string;
  /** Add a probe at (x, y); scale: pixels per unit, to round the point for the zoom. */
  onAdd: (kind: Kind, x: number, y: number, scale: number) => void;
  onClear: () => void;
}) {
  const [ghost, setGhost] = useState<{ kind: Kind; x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  /** The plane's rectangle and its pixels per unit. */
  const frame = () => {
    const el = document.querySelector<HTMLCanvasElement>(canvas);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { r, scale: Math.min(r.width, r.height) / 2 / view().range };
  };
  // The point of the plane under client (cx, cy), or null when not over it.
  const dropAt = (cx: number, cy: number) => {
    const f = frame();
    if (!f) return null;
    const { r, scale } = f;
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
    const s = view();
    return { x: s.centerX + (cx - r.left - r.width / 2) / scale, y: s.centerY - (cy - r.top - r.height / 2) / scale, scale };
  };

  const chip = (kind: Kind, text: string, title: string) => (
    <button
      key={kind}
      className={`op-chip op-${kind}`}
      title={title}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const st = start.current;
        if (!st) return;
        if (!st.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 5) return;
        st.moved = true;
        setGhost({ kind, x: e.clientX, y: e.clientY });
      }}
      onPointerUp={(e) => {
        const st = start.current;
        start.current = null;
        setGhost(null);
        if (!st) return;
        if (st.moved) {
          const at = dropAt(e.clientX, e.clientY);
          if (at) onAdd(kind, at.x, at.y, at.scale);
        } else {
          // A click: one near the centre, nudged so several clicks don't stack exactly.
          const s = view(), k = count % 6;
          onAdd(kind, s.centerX + s.range * 0.12 * Math.cos(k), s.centerY + s.range * 0.12 * Math.sin(k), frame()?.scale ?? 100);
        }
      }}
      onPointerCancel={() => { start.current = null; setGhost(null); }}
    >
      {text}
    </button>
  );

  return (
    <div className="op-palette">
      {chip('div', '∇·F', `Divergence: drag onto the plane (or click) to add a line div(${field})(p); type p exactly there, or drag the probe. Drag it off the plane to remove it`)}
      {chip('curl', '∇×F', `Curl (anticlockwise is positive): drag onto the plane (or click) to add a line curl(${field})(p); type p exactly there, or drag the probe. Drag it off the plane to remove it`)}
      {count > 0 && (
        <button className="op-clear" title="Remove all the div( )( ) and curl( )( ) lines" onClick={onClear} aria-label="Remove all probes">×</button>
      )}
      {ghost && createPortal(
        <div className={`op-ghost op-${ghost.kind}`} style={{ left: ghost.x, top: ghost.y }}>{ghost.kind === 'div' ? '∇·' : '∇×'}</div>,
        document.body,
      )}
    </div>
  );
}
