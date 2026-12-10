import { useEffect, useRef } from 'react';
import { convertLatexToMarkup } from 'mathlive';
import { CATALOG } from '../math/catalog';
import { useStore } from '../store';
import { insertInto, lastFocusedRow } from './MathInput';

// Typeset each button label once.
const markup = new Map<string, string>();
const render = (latex: string) => {
  let m = markup.get(latex);
  if (!m) markup.set(latex, (m = convertLatexToMarkup(latex)));
  return m;
};

/** Popover listing every function by category; clicking one inserts it into the current line. */
export function FunctionsPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest('[data-functions-toggle]')) onClose();
    };
    // Capture phase: the caret usually stays in a math field, and MathLive would take Escape
    // as the start of a LaTeX command and swallow what is typed next.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);

  const insert = (latex: string) => {
    const { rows, focusId, setFocus } = useStore.getState();
    // The line being edited, else the one edited last, else the empty line at the bottom.
    const last = lastFocusedRow();
    const id =
      focusId ??
      (last && rows.some((r) => r.id === last) ? last : rows[rows.length - 1].id);
    setFocus(id);
    insertInto(id, latex);
    onClose();
  };

  return (
    <div className="fn-panel" ref={ref} role="dialog" aria-label="Functions">
      {CATALOG.map((g) => (
        <section key={g.name}>
          <h3>{g.name}</h3>
          <div className="fn-grid">
            {g.items.map((it) => (
              <button
                key={it.latex}
                className="fn-btn"
                title={it.title}
                // Keep the caret in the math field while clicking.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(it.latex)}
                dangerouslySetInnerHTML={{ __html: render(it.label) }}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
