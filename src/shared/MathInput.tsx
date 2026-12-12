import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MathfieldElement } from 'mathlive';
import './MathInput.css';
import type { CatalogGroup } from './catalog';
import { GREEK, greekWords, grows, toolShortcuts, type Shortcut } from './shortcuts';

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
  /** The tool's Functions panel: its functions are the words that turn into commands as they are
   *  typed (erf → \\operatorname{erf}), besides Greek letters and `shortcuts` (see shortcuts.ts).
   *  Read when the field is created. */
  catalog?: CatalogGroup[];
  /** The tool's own words that turn into commands (cross → ×); null turns one off. Read when the
   *  field is created. */
  shortcuts?: Record<string, Shortcut>;
  /** Words of the tool's own offered in the bubble as Greek letters are (del → ∂): what each becomes
   *  and how the bubble draws it. Read when the field is created. */
  suggest?: Record<string, { latex: string; glyph: string }>;
  /** Commands of the tool's own, \\name -> how it is drawn. Each is one symbol in the line (the
   *  caret steps over it) and stays \\name in the value. Read when the field is created. */
  macros?: Record<string, string>;
  /** What the text before the caret amounts to, for keeping the caret in place when the line is
   *  rewritten from outside while it is being typed in (e.g. a name restyled); without it the caret
   *  goes wherever MathLive puts it. */
  caretKey?: (latex: string) => string;
  /** With caretKey: how many more caret offsets the restyling adds in a piece of text (2 for each
   *  \vec{…} name), to tell apart offsets with the same text before them (outside or inside b⃗). */
  caretShift?: (latex: string) => number;
  /** A key about to be typed, with the LaTeX from the start of the line to the caret and the last
   *  thing before it in its group ('' at the start of one): what to insert instead, or null
   *  to type it as usual (Vector mode: i after x is x î, however the caret got there). */
  keyInsert?: (key: string, prefix: string, prev: string, value: string) => string | null;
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

/** Where to put the caret after a line is rewritten, from where it was (offset `at`, with `prefix` the
 *  text before it): where the text before it reads the same by key. Several offsets can, as one just
 *  outside a structure (b⃗, ( )) and one inside it have the same text before them; with shift, the
 *  right one has moved by the offsets the restyle added or took away before it. Otherwise the first
 *  whose text before it is a whole prefix of the line (not cut inside a structure). */
function caretFor(mf: MathfieldElement, key: (latex: string) => string, at: number, prefix: string, shift?: (latex: string) => number) {
  const before = key(prefix);
  const flat = (s: string) => s.replace(/\s+/g, '');
  const whole = flat(mf.value);
  let outer = -1, last = -1;
  for (let k = 0; k <= mf.lastOffset; k++) {
    const text = mf.getValue(0, k, 'latex');
    if (key(text) !== before) continue;
    const isWhole = whole.startsWith(flat(text));
    if (shift && isWhole && k === at + shift(text) - shift(prefix)) return k;
    if (outer < 0 && isWhole) outer = k;
    last = k;
  }
  return outer >= 0 ? outer : last >= 0 ? last : mf.position;
}

/** The Greek letter whose word the letters just before the caret end with (p i → pi, the + theta), in
 *  the caret's own group: where it starts and ends. */
function greekBefore(mf: MathfieldElement, words: Set<string>) {
  if (!mf.selectionIsCollapsed) return null;
  const end = mf.position;
  const depth = mf.getElementInfo(end)?.depth ?? 0;
  let letters = '';
  const starts: number[] = []; // where each letter's atom starts (the caret position before it)
  for (let k = end; k > 0 && letters.length < 12;) {
    const info = mf.getElementInfo(k);
    // A unit vector of the vector tool (\ui: the i of int typed after =) counts as its letter.
    const ch = info?.latex?.replace(/^\\u([ijk])$/, '$1') ?? '';
    if (!info || info.depth !== depth || !/^[A-Za-z]$/.test(ch)) break;
    // A macro (\ui) holds caret positions of its own, deeper: its atom starts before them.
    let s = k - 1;
    while (s > 0 && (mf.getElementInfo(s)?.depth ?? depth) > depth) s--;
    letters = ch + letters;
    starts.unshift(s);
    k = s;
  }
  for (let s = 0; s < letters.length; s++) {
    const word = letters.slice(s);
    if (words.has(word)) return { word, start: starts[s], end };
  }
  return null;
}

type Suggestion = { word: string; start: number; end: number; x: number; y: number; above: boolean };

/** Whether the caret is at the end of a bracket MathLive is still waiting to close ( \left( … with the )
 *  not typed yet), where Space would close it. Reads MathLive's model; false if that changes. */
function inOpenFence(mf: MathfieldElement) {
  type Atom = { type?: string; rightDelim?: string; parent?: Atom; isLastSibling?: boolean };
  const model = (mf as unknown as { _mathfield?: { model?: { position: number; at: (i: number) => Atom | undefined } } })._mathfield?.model;
  const atom = model?.at(model.position);
  const parent = atom?.parent;
  return !!atom && atom.isLastSibling === true && parent?.type === 'leftright' && parent.rightDelim === '?';
}

/** Whether the caret is at the end of a bracket pair MathLive made, ( … |), closed by `close`. */
function atFenceEnd(mf: MathfieldElement, close: string) {
  type Atom = { type?: string; rightDelim?: string; parent?: Atom; isLastSibling?: boolean };
  const model = (mf as unknown as { _mathfield?: { model?: { position: number; at: (i: number) => Atom | undefined } } })._mathfield?.model;
  const atom = model?.at(model.position);
  const parent = atom?.parent;
  if (!atom || atom.isLastSibling !== true || parent?.type !== 'leftright') return false;
  // A pair still open (its right side pending, ?) is closed by the key.
  if (parent.rightDelim === '?' && (parent as { leftDelim?: string }).leftDelim === (close === ')' ? '(' : '[')) parent.rightDelim = close;
  return parent.rightDelim === close;
}

/** Whether the text before the caret has a plain bracket (typed alone, not a \left…\right pair) still
 *  open: `open` is ( or [. */
function unclosed(prefix: string, open: '(' | '[') {
  const plain = prefix.replace(/\\(left|right)\s*(\\[a-zA-Z]+|\\[{}|]|[^\s\\])/g, '');
  const close = open === '(' ? ')' : ']';
  let depth = 0;
  for (const c of plain) { if (c === open) depth++; else if (c === close && depth > 0) depth--; }
  return depth > 0;
}

const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function MathInput(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const cb = useRef(props);
  cb.current = props;
  // A Greek letter offered for the letters just typed (pi → π), in a bubble: Enter or a click takes
  // it; Esc or anything else typed leaves the letters.
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const sugRef = useRef<Suggestion | null>(null);
  sugRef.current = suggestion;
  /** Put the suggested letter in place of its letters (Enter, or a click on the bubble). */
  const accept = (sug: Suggestion) => {
    const mf = mfRef.current;
    if (!mf) return;
    setSuggestion(null);
    mf.selection = { ranges: [[sug.start, sug.end]], direction: 'forward' };
    const latex = cb.current.suggest?.[sug.word]?.latex ?? `\\${sug.word}`;
    // With a slot to fill (\int_{#?}: the curve), the caret goes into it.
    mf.insert(latex, { format: 'latex', insertionMode: 'replaceSelection', selectionMode: latex.includes('#?') ? 'placeholder' : 'after' });
    cb.current.onChange(mf.value);
  };
  const acceptRef = useRef(accept);
  acceptRef.current = accept;

  useEffect(() => {
    const mf = new MathfieldElement();
    // Phones and tablets: MathLive's math keyboard (instead of the system one) when a line is
    // tapped; with a mouse, the physical keyboard only.
    mf.mathVirtualKeyboardPolicy = COARSE ? 'auto' : 'manual';
    mf.smartFence = true;
    mf.value = cb.current.value;
    mf.addEventListener('input', () => cb.current.onChange(mf.value));
    mf.addEventListener('focus', () => { lastFocused = cb.current.id; cb.current.onFocus(); });
    mf.addEventListener('blur', () => { setSuggestion(null); cb.current.onBlur(); });
    const greek = new Set([...greekWords(cb.current.shortcuts), ...Object.keys(cb.current.suggest ?? {})]);
    let dismissed = ''; // the line and caret where Esc turned the suggestion down
    const suggest = () => {
      const found = greekBefore(mf, greek);
      if (!found || dismissed === `${found.end}:${mf.value}`) { setSuggestion(null); return; }
      // Beside the letters on their own row, so it covers nothing under the line (its result, an
      // error); above them when the line is full up to its right end.
      const first = mf.getElementInfo(found.start + 1)?.bounds;
      const last = mf.getElementInfo(found.end)?.bounds;
      const own = mf.getBoundingClientRect();
      const right = (last?.right ?? own.right) + 8;
      if (right + 52 <= own.right) setSuggestion({ ...found, x: right, y: last ? (last.top + last.bottom) / 2 : (own.top + own.bottom) / 2, above: false });
      else setSuggestion({ ...found, x: first?.left ?? own.left, y: own.top - 4, above: true });
    };
    // After MathLive has handled the key (and the vector tool restyled the line).
    mf.addEventListener('input', () => requestAnimationFrame(suggest));
    mf.addEventListener('selection-change', () => {
      if (sugRef.current && mf.position !== sugRef.current.end) setSuggestion(null);
    });
    mf.addEventListener(
      'keydown',
      (e) => {
        const sug = sugRef.current;
        if (sug && (e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          acceptRef.current(sug);
          return;
        }
        if (sug && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          dismissed = `${mf.position}:${mf.value}`;
          setSuggestion(null);
          return;
        }
        if (cb.current.keyInsert && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && mf.selectionIsCollapsed) {
          const at = mf.position;
          const r = cb.current.keyInsert(e.key, mf.getValue(0, at, 'latex'), mf.getValue(Math.max(0, at - 1), at, 'latex'), mf.value);
          if (r) {
            e.preventDefault();
            e.stopPropagation();
            mf.executeCommand(['insert', r]);
            return;
          }
        }
        if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && inOpenFence(mf)) {
          // Space inside a bracket still open, (cos| : MathLive closes the bracket and steps out of it,
          // so (cos x) came out as (cos)x). Spaces mean nothing here: it does nothing instead.
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if ((e.key === ')' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey && mf.selectionIsCollapsed
          && unclosed(mf.getValue(0, mf.position, 'latex'), e.key === ')' ? '(' : '[')) {
          // Closing a bracket typed alone (below): a plain one. MathLive's smart fence would make a pair
          // of its own with an invisible left side, (\left.cos x\right), which reads as two ( and one ).
          e.preventDefault();
          e.stopPropagation();
          mf.executeCommand(['insert', e.key]);
          return;
        }
        if ((e.key === ')' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey && mf.selectionIsCollapsed && atFenceEnd(mf, e.key)) {
          // At the end of a pair MathLive made, div(F(2, 3)|): step out of it. With plain brackets inside
          // MathLive pairs them up again instead (or types a stray one).
          e.preventDefault();
          e.stopPropagation();
          mf.executeCommand('moveAfterParent');
          return;
        }
        if ((e.key === '(' || e.key === '[') && !e.ctrlKey && !e.metaKey && !e.altKey && mf.selectionIsCollapsed && mf.position < mf.lastOffset) {
          // Typed before something (F|= … → F(x, y) = …): MathLive's smart fence would put the rest
          // of the line in brackets. A lone bracket instead, which the ) typed later closes.
          e.preventDefault();
          e.stopPropagation();
          mf.executeCommand(['insert', e.key]);
        } else if (e.key === 'Enter' && !e.shiftKey) {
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
    const shortcuts = toolShortcuts(mf.inlineShortcuts, cb.current.catalog, cb.current.shortcuts);
    mf.inlineShortcuts = shortcuts as typeof mf.inlineShortcuts;
    // A word that has turned into a symbol stays one. MathLive keeps the letters typed before it and
    // matches the next keys against them too, so cross then h became cro + sh. Now the letters of the
    // word go, unless a longer word starts with it (sin, sinh): then they count only as a whole.
    mf.addEventListener('input', () => {
      type Entry = { keystrokes: string[] };
      const m = (mf as unknown as { _mathfield?: { undoManager?: { lastOp?: string }; inlineShortcutBuffer?: Entry[]; flushInlineShortcutBuffer?: () => void } })._mathfield;
      const buffer = m?.inlineShortcutBuffer;
      const last = buffer?.[buffer.length - 1];
      if (m?.undoManager?.lastOp !== 'insert-shortcut' || !last || !Array.isArray(last.keystrokes)) return;
      const keys = last.keystrokes;
      let k = 0;
      while (k < keys.length && !(keys.slice(k).join('') in shortcuts)) k++;
      if (k === keys.length) return;
      const word = keys.slice(k).join('');
      if (!grows(word, shortcuts)) m.flushInlineShortcutBuffer?.();
      else last.keystrokes = [...keys.slice(0, k), ...Array(keys.length - k - 1).fill(''), word];
    });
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
    const at = mf.position;
    const prefix = key && mf.hasFocus() ? mf.getValue(0, at, 'latex') : null;
    mf.setValue(props.value, { silenceNotifications: true });
    if (key && prefix !== null) mf.position = caretFor(mf, key, at, prefix, cb.current.caretShift);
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

  return (
    <>
      <div className="math-host" ref={host} />
      {suggestion && createPortal(
        <button
          type="button"
          className={`math-suggest${suggestion.above ? ' is-above' : ''}`}
          style={{ left: suggestion.x, top: suggestion.y }}
          title={props.suggest?.[suggestion.word]?.latex ?? `\\${suggestion.word}`}
          // mousedown, so the line keeps the focus (a click would blur it first and close the bubble).
          onMouseDown={(e) => { e.preventDefault(); accept(suggestion); }}
        >
          <span className="math-suggest-glyph">{props.suggest?.[suggestion.word]?.glyph ?? GREEK[suggestion.word]}</span>
          <span className="math-suggest-enter" aria-label="Enter">⏎</span>
        </button>,
        document.body
      )}
    </>
  );
}
