import './settings.css';

// The parts of a tool's settings panel (the sliders button over the list): a .settings box of
// .field rows (a label and a number input or a range slider), then .toggles.

/** A switch with its label. */
export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)}>
      <span className="knob" />
      {label}
    </button>
  );
}

/** Enter in a number field commits it (its onBlur reads it). */
export const enterBlur = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};
