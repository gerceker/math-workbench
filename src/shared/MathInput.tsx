import { useEffect, useRef } from 'react';
import { MathfieldElement } from 'mathlive';
import './MathInput.css';

// The on-screen math keyboard (touch screens) covers the bottom of the page: each tool's layout leaves
// room for it (padding-bottom: var(--kb-h)), so the expression being typed stays in view.
{
  const kb = (window as unknown as { mathVirtualKeyboard?: EventTarget & { visible: boolean; boundingRect: DOMRect } }).mathVirtualKeyboard;
  kb?.addEventListener('geometrychange', () => {
    document.documentElement.style.setProperty('--kb-h', `${kb.visible ? kb.boundingRect.height : 0}px`);
  });
}


type Props = {
  id: string;
  value: string;
  focused: boolean;
  onChange: (latex: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** Words that turn into commands as they are typed (e.g. erf → \\operatorname{erf}), on top of
   *  MathLive's own; null turns one of MathLive's off. Read when the field is created. */
  shortcuts?: Record<string, string | null | { value: string; after: string }>;
  /** Commands of the tool's own, \\name -> how it is drawn. Each is one symbol in the line (the
   *  caret steps over it) and stays \\name in the value. Read when the field is created. */
  macros?: Record<string, string>;
  /** What the text before the caret amounts to, for keeping the caret in place when the line is
   *  rewritten from outside while it is being typed in (e.g. a name restyled); without it the caret
   *  goes wherever MathLive puts it. */
  caretKey?: (latex: string) => string;
};

// A MathLive field for one line of a tool's expression list: Enter, Backspace on an empty line and
// the arrow keys at its ends move between lines; keys are read as on a US keyboard so word
// shortcuts work on any layout; the on-screen math keyboard opens only on touch screens.

// What each physical key types on a US keyboard, [plain, shift]: MathLive reads keys by
// position on such a layout (see the keydown handler).
const US_KEYS: Record<string, [string, string]> = {
  Minus: ['-', '_'], Equal: ['=', '+'], BracketLeft: ['[', '{'], BracketRight: [']', '}'],
  Backslash: ['\\', '|'], IntlBackslash: ['\\', '|'], Semicolon: [';', ':'], Quote: ["'", '"'],
  Backquote: ['`', '~'], Comma: [',', '<'], Period: ['.', '>'], Slash: ['/', '?'],
};
'1!2@3#4$5%6^7&8*9(0)'.match(/../g)!.forEach((p) => (US_KEYS['Digit' + p[0]] = [p[0], p[1]]));
for (const c of 'abcdefghijklmnopqrstuvwxyz') US_KEYS['Key' + c.toUpperCase()] = [c, c.toUpperCase()];
const usChar = (e: KeyboardEvent) => US_KEYS[e.code]?.[e.shiftKey ? 1 : 0];

// Every mounted field by row id, plus the row that last had focus: the Functions panel
// inserts into it even though clicking the panel moves focus away from the field.
const fields = new Map<string, MathfieldElement>();
let lastFocused: string | null = null;
export const lastFocusedRow = () => lastFocused;

/** Insert LaTeX (with #0 / #? slots) at the caret of a row's field and focus it. */
export function insertInto(id: string, latex: string) {
  const mf = fields.get(id);
  if (!mf) return false;
  // Focus first (the keyboard sink takes focus at once; focus() alone is deferred).
  mf.shadowRoot?.querySelector<HTMLElement>('[part="keyboard-sink"]')?.focus();
  mf.focus();
  mf.insert(latex, { format: 'latex', selectionMode: 'placeholder', focus: true, scrollIntoView: true });
  return true;
}

/** Where to put the caret after a line is rewritten: where the text before it reads `before` (by
 *  key). Several offsets can: one just outside a structure (b⃗) and one inside it, at the start of
 *  its body, both with the same text before them. The text before the right one is a whole prefix of
 *  the line (a part cut inside a structure is not: \mathbf{a} for \vec{\mathbf{a}}), and of those
 *  the first is the outermost. Otherwise the last offset that reads the same. */
function caretFor(mf: MathfieldElement, key: (latex: string) => string, before: string) {
  const flat = (s: string) => s.replace(/\s+/g, '');
  const whole = flat(mf.value);
  let last = -1;
  for (let k = 0; k <= mf.lastOffset; k++) {
    const text = mf.getValue(0, k, 'latex');
    if (key(text) !== before) continue;
    if (whole.startsWith(flat(text))) return k;
    last = k;
  }
  return last >= 0 ? last : mf.position;
}

const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function MathInput(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    const mf = new MathfieldElement();
    // Phones and tablets: MathLive's math keyboard (instead of the system one) when a line is
    // tapped; with a mouse, the physical keyboard only.
    mf.mathVirtualKeyboardPolicy = COARSE ? 'auto' : 'manual';
    mf.smartFence = true;
    mf.value = cb.current.value;
    mf.addEventListener('input', () => cb.current.onChange(mf.value));
    mf.addEventListener('focus', () => { lastFocused = cb.current.id; cb.current.onFocus(); });
    mf.addEventListener('blur', () => cb.current.onBlur());
    mf.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          cb.current.onEnter();
        } else if (e.key === 'Backspace' && mf.value === '') {
          e.preventDefault();
          e.stopPropagation();
          cb.current.onBackspaceEmpty();
        } else if (e.key.length === 1 && !/[\p{L}\p{N}]/u.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && usChar(e) !== undefined && usChar(e) !== e.key) {
          // MathLive picks its key bindings by the physical key (e.code) on a US-like layout it
          // guesses, and has no Turkish layout: there the "." key sits where US "/" is, so it
          // turned into a fraction. Where the key typed something else than on a US keyboard,
          // pass on the character actually typed ("/" from Shift+7 still makes a fraction).
          // Only symbols: MathLive reads letters and digits from e.key already, and re-sending them
          // would break its word shortcuts (the Turkish "i" key is not where US "i" is, so "sin"
          // came out as s·i·n). Keys that match a US keyboard go the usual way too.
          e.preventDefault();
          e.stopPropagation();
          mf.executeCommand(['typedText', e.key, { simulateKeystroke: true }]);
        }
      },
      { capture: true }
    );
    mf.addEventListener('move-out', (e) => {
      const d = (e as CustomEvent<{ direction: string }>).detail.direction;
      if (d === 'upward') { e.preventDefault(); cb.current.onMoveUp(); }
      if (d === 'downward') { e.preventDefault(); cb.current.onMoveDown(); }
    });
    host.current!.appendChild(mf);
    // The tool's own commands (readable only once the field is in the page); then the value again,
    // so they are read as such.
    if (cb.current.macros) {
      const own = Object.fromEntries(Object.entries(cb.current.macros).map(([k, def]) => [k, { def, args: 0, captureSelection: true, expand: false }]));
      mf.macros = { ...mf.macros, ...own };
      mf.setValue(cb.current.value, { silenceNotifications: true });
    }
    mf.menuItems = [];
    // MathLive turns "in" into ∈ (set membership), which also flashes up on the way to typing
    // "int"; nothing here uses sets, so drop it.
    const shortcuts: Record<string, unknown> = { ...mf.inlineShortcuts, ...cb.current.shortcuts };
    delete shortcuts.in;
    for (const [k, v] of Object.entries(cb.current.shortcuts ?? {})) if (v === null) delete shortcuts[k];
    mf.inlineShortcuts = shortcuts as typeof mf.inlineShortcuts;
    mfRef.current = mf;
    const id = cb.current.id;
    fields.set(id, mf);
    return () => {
      if (fields.get(id) === mf) fields.delete(id);
      mf.remove();
      mfRef.current = null;
    };
  }, []);

  // External changes (e.g. slider drags) flow back into the field. In a field being typed in, the
  // caret is put back where the text before it reads the same (by caretKey) as before the change.
  useEffect(() => {
    const mf = mfRef.current;
    if (!mf || mf.value === props.value) return;
    const key = cb.current.caretKey;
    const before = key && mf.hasFocus() ? key(mf.getValue(0, mf.position, 'latex')) : null;
    mf.setValue(props.value, { silenceNotifications: true });
    if (key && before !== null) mf.position = caretFor(mf, key, before);
  }, [props.value]);

  // A freshly created mathfield ignores focus() until MathLive has finished setting it up,
  // so keep trying for a few frames; otherwise keys typed right after Enter land in the old line.
  useEffect(() => {
    if (!props.focused) return;
    let frame = 0, tries = 0;
    const attempt = () => {
      const mf = mfRef.current;
      if (!mf) return;
      if (!mf.hasFocus()) mf.focus();
      if (!mf.hasFocus() && ++tries < 60) frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [props.focused]);

  return <div className="math-host" ref={host} />;
}
