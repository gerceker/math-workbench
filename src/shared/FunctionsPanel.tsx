import { useEffect, useRef } from 'react';
import { convertLatexToMarkup } from 'mathlive';
import 'mathlive/static.css'; // layout for the typeset button labels
import { insertInto, lastFocusedRow } from './MathInput';
import './FunctionsPanel.css';
import type { CatalogGroup } from './catalog';

// The Functions popover of a tool's expression list: buttons by category; clicking one inserts it
// into the line being edited.

// Typeset each button label once.
const markup = new Map<string, string>();
const render = (latex: string) => {
  let m = markup.get(latex);
  if (!m) markup.set(latex, (m = convertLatexToMarkup(latex)));
  return m;
};

/** The list's lines and focus, as a tool's store has them. */
type ListState = { rows: { id: string }[]; focusId: string | null; setFocus: (id: string | null) => void };

/** Popover listing every function by category. The button that opens it carries
 *  data-functions-toggle (a click on it doesn't count as a click outside). */
export function FunctionsPanel({ catalog, list, onClose }: { catalog: CatalogGroup[]; list: () => ListState; onClose: () => void }) {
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
    const { rows, focusId, setFocus } = list();
    // The line being edited, else the one edited last, else the empty line at the bottom.
    const last = lastFocusedRow();
    const id = focusId ?? (last && rows.some((r) => r.id === last) ? last : rows[rows.length - 1].id);
    setFocus(id);
    insertInto(id, latex);
    onClose();
  };

  return (
    <div className="fn-panel" ref={ref} role="dialog" aria-label="Functions">
      {catalog.map((g) => (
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
