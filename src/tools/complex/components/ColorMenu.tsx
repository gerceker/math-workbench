import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Preset colours offered first; any other comes from the picker. */
export const PRESET_COLORS: { name: string; hex: string }[] = [
  { name: 'red', hex: '#e03131' },
  { name: 'orange', hex: '#f76707' },
  { name: 'yellow', hex: '#f2c200' },
  { name: 'green', hex: '#2f9e44' },
  { name: 'teal', hex: '#0c9488' },
  { name: 'blue', hex: '#1c7ed6' },
  { name: 'indigo', hex: '#4c4fd6' },
  { name: 'purple', hex: '#9c36b5' },
  { name: 'pink', hex: '#e64980' },
  { name: 'brown', hex: '#8d5a2b' },
  { name: 'grey', hex: '#868e96' },
  { name: 'black', hex: '#111111' },
];

/** <input type="color"> only takes #rrggbb. */
function toHex(c: string): string {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + [...c.slice(1)].map((h) => h + h).join('');
  const m = c.match(/\d+(\.\d+)?/g);
  if (c.startsWith('rgb') && m && m.length >= 3) return '#' + m.slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, '0')).join('');
  return '#1c7ed6';
}

/** The menu of a line's swatch: preset colours, a picker for any colour, back to the automatic
 *  colour, and show/hide. It opens beside the swatch (anchor) and closes on a click elsewhere or Escape. */
export function ColorMenu({ anchor, color, custom, hidden, what, onColor, onToggleHidden, onClose }: {
  anchor: HTMLElement;
  /** The colour shown now (custom or automatic). */
  color: string;
  /** Whether the line has its own colour (else it follows the palette). */
  custom: boolean;
  hidden: boolean;
  what: string;
  onColor: (c: string | null) => void;
  onToggleHidden: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const h = ref.current?.offsetHeight ?? 0;
    setPos({ left: r.right + 10, top: Math.max(8, Math.min(r.top - 8, window.innerHeight - h - 8)) });
  }, [anchor]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [anchor, onClose]);

  const current = color.toLowerCase();
  return createPortal(
    <div ref={ref} className="color-menu" style={pos} role="dialog" aria-label="Line colour">
      <div className="color-grid">
        {PRESET_COLORS.map((p) => (
          <button
            key={p.hex}
            className={`color-chip ${custom && current === p.hex ? 'on' : ''}`}
            style={{ background: p.hex }}
            title={p.name}
            aria-label={p.name}
            onClick={() => onColor(p.hex)}
          />
        ))}
      </div>
      <div className="color-row">
        <label className="color-pick" title="Any colour">
          <input type="color" value={toHex(color)} onChange={(e) => onColor(e.target.value)} />
          <span>Custom…</span>
        </label>
        <button className="color-auto" disabled={!custom} onClick={() => onColor(null)} title="Back to the automatic colour">
          Auto
        </button>
      </div>
      <button className="color-hide" onClick={onToggleHidden}>{hidden ? `Show ${what}` : `Hide ${what}`}</button>
    </div>,
    document.body
  );
}
