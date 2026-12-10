import { Component, useEffect, useState, type ReactNode } from 'react';

// Recovery from expressions too heavy to compute. Three safeguards:
//  1. Crash-loop guard: a flag is set when the page starts loading and cleared once it has run
//     smoothly for a few seconds (or is closed normally). If it is still set on the next visit,
//     the last one froze or crashed, so a recovery screen comes up before anything is computed.
//  2. Freeze watchdog: a heartbeat notices when the page was blocked for several seconds and
//     offers the same fixes in a banner once it responds again.
//  3. Errors: a render error (error boundary) or an uncaught exception shows them too.

const STORE_KEY = 'complex-grapher'; // the persisted expressions and settings (see store.ts)
const BOOT_KEY = 'complex-grapher:booting';
const SETTLE_MS = 4000; // running this long without trouble counts as a good start
const FREEZE_MS = 3000; // a blocked main thread this long is reported

/** True when the previous visit never settled (it hung or crashed while loading). */
export function startBoot(): boolean {
  let crashed = false;
  try {
    crashed = localStorage.getItem(BOOT_KEY) !== null;
    localStorage.setItem(BOOT_KEY, String(Date.now()));
  } catch { /* storage unavailable: no guard */ }
  const settle = () => { try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ } };
  // Closing or reloading a responsive page is a normal end, not a crash.
  window.addEventListener('pagehide', settle);
  return crashed;
}

/** Called once the app has mounted: clears the flag after it has run smoothly for a while. */
function settleLater() {
  let last = performance.now();
  const beat = window.setInterval(() => { last = performance.now(); }, 250);
  window.setTimeout(function check() {
    // Only settle if the page is actually responsive (no long freeze just now).
    if (performance.now() - last < 1000) {
      window.clearInterval(beat);
      try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ }
    } else window.setTimeout(check, 1000);
  }, SETTLE_MS);
}

/** Keeps the expressions but hides them all, so nothing heavy is drawn; then reloads. */
export function hideAllAndReload() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const st = JSON.parse(raw);
      if (Array.isArray(st?.state?.rows)) {
        st.state.rows = st.state.rows.map((r: { hidden?: boolean }) => ({ ...r, hidden: true }));
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(st));
    }
    localStorage.removeItem(BOOT_KEY);
  } catch { /* fall through to a plain reload */ }
  location.reload();
}

/** Clears the saved expressions and settings (and any cached files), then reloads. */
export async function clearAndReload() {
  try {
    localStorage.removeItem(STORE_KEY);
    localStorage.removeItem(BOOT_KEY);
    sessionStorage.clear();
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch { /* ignore */ }
  location.reload();
}

function reload() {
  try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ }
  location.reload();
}

/** The saved lines, for the recovery screen (so the user sees what is about to be hidden). */
function savedLines(): string[] {
  try {
    const st = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    return (st?.state?.rows ?? []).map((r: { latex?: string }) => r.latex ?? '').filter((l: string) => l.trim());
  } catch {
    return [];
  }
}

function Actions({ onContinue }: { onContinue?: () => void }) {
  return (
    <div className="recover-actions">
      <button className="primary" onClick={hideAllAndReload} title="Keep every line, but hidden: show them again one by one">
        Hide all lines and reload
      </button>
      <button onClick={() => void clearAndReload()} title="Delete the saved expressions and settings">
        Clear saved data and reload
      </button>
      {onContinue ? <button onClick={onContinue}>Open anyway</button> : <button onClick={reload}>Reload</button>}
    </div>
  );
}

/** Shown instead of the app when the last visit froze or crashed while loading. */
export function RecoveryScreen({ onContinue }: { onContinue: () => void }) {
  const lines = savedLines();
  return (
    <div className="recover-screen">
      <div className="recover-card">
        <h1>The grapher didn't finish loading last time</h1>
        <p>
          It probably froze or crashed while computing one of your expressions (a very heavy function, a
          huge range or too fine a resolution). You can open it with every line hidden and show them again
          one at a time, or start over.
        </p>
        {lines.length > 0 && (
          <details>
            <summary>{lines.length} saved line{lines.length > 1 ? 's' : ''}</summary>
            <ol>{lines.map((l, i) => <li key={i}><code>{l}</code></li>)}</ol>
          </details>
        )}
        <Actions onContinue={onContinue} />
      </div>
    </div>
  );
}

/** A render error anywhere below shows the recovery options instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="recover-screen">
        <div className="recover-card">
          <h1>Something went wrong</h1>
          <p>The grapher hit an error while drawing. Reloading usually helps; if it keeps happening, hide or clear the lines.</p>
          <pre>{this.state.error.message}</pre>
          <Actions />
        </div>
      </div>
    );
  }
}

/** Watches for long freezes and uncaught errors while the app runs; shows a banner for them. */
export function Watchdog() {
  const [issue, setIssue] = useState<string | null>(null);
  useEffect(() => {
    settleLater();
    let last = performance.now();
    const beat = window.setInterval(() => {
      const now = performance.now();
      const gap = now - last - 500;
      // A hidden tab's timers are throttled, so only count gaps while it is visible.
      if (gap > FREEZE_MS && document.visibilityState === 'visible') {
        setIssue(`The page was frozen for ${(gap / 1000).toFixed(1)} s while computing. A line may be too heavy (a slow function, a large range or a high resolution).`);
      }
      last = now;
    }, 500);
    const onError = (e: ErrorEvent) => {
      // ResizeObserver loop notices are harmless.
      if (/ResizeObserver/.test(e.message)) return;
      setIssue(`An error occurred: ${e.message}`);
    };
    const onRejection = (e: PromiseRejectionEvent) => setIssue(`An error occurred: ${String((e.reason as Error)?.message ?? e.reason)}`);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.clearInterval(beat);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  if (!issue) return null;
  return (
    <div className="recover-banner" role="alert">
      <span>{issue}</span>
      <Actions />
      <button className="close" title="Dismiss" onClick={() => setIssue(null)}>×</button>
    </div>
  );
}
