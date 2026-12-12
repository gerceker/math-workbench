import { useEffect } from 'react';
import { useTracers } from './tracers';

/** Draw mode on/off for a 2D view: a drag on the plane draws a curve. Turning it on stops dropping
 *  points (the two would both take the drag); Esc turns it off, unless typing in a field. */
export function DrawButton({ drawing, setDrawing, className, title, label = 'Draw' }: {
  drawing: boolean;
  setDrawing: (on: boolean) => void;
  className: string;
  /** The tooltip while drawing, and while not. */
  title: { on: string; off: string };
  label?: string;
}) {
  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('math-field, input')) setDrawing(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawing, setDrawing]);
  return (
    <button
      type="button"
      className={`${className} ${drawing ? 'on' : ''}`}
      aria-pressed={drawing}
      title={drawing ? title.on : title.off}
      onClick={() => { setDrawing(!drawing); if (!drawing) useTracers.getState().setDropping(false); }}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
      {label}
    </button>
  );
}
