import { BUILTIN_CONSTANTS, type ConstantId } from './constants';
import './ConstantsSettings.css';

/** The built-in constants of a tool, each on or off: off, its letter is a name of the user's own. */
export function ConstantsSettings({ off, onChange }: { off: readonly string[]; onChange: (off: ConstantId[]) => void }) {
  const toggle = (id: ConstantId) =>
    onChange(BUILTIN_CONSTANTS.map((c) => c.id).filter((c) => (c === id ? !off.includes(c) : off.includes(c))));
  return (
    <div className="consts">
      <div className="consts-title">Built-in constants</div>
      <div className="consts-list">
        {BUILTIN_CONSTANTS.map((c) => {
          const on = !off.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              className={`consts-item${on ? ' on' : ''}`}
              aria-pressed={on}
              title={on ? `${c.symbol} is ${c.name}, ${c.value}…: turn it off to use ${c.symbol} as a name of your own` : `${c.symbol} is a name of your own: turn it on for ${c.name}, ${c.value}…`}
              onClick={() => toggle(c.id)}
            >
              <span className="consts-symbol">{c.symbol}</span>
              <span className="consts-value">{on ? c.value : 'off'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
