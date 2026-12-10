import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import 'mathlive/static.css'; // layout for typeset labels (Functions panel)
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/400.css';
import './styles.css';
import App from './App';
import { ErrorBoundary, RecoveryScreen, Watchdog, startBoot } from './recovery';

// Fonts come from the bundled CSS above; don't let MathLive fetch them at runtime.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

// The on-screen math keyboard (touch screens) covers the bottom of the page: the layout leaves
// room for it, so the expression being typed stays in view.
{
  const kb = (window as unknown as { mathVirtualKeyboard?: EventTarget & { visible: boolean; boundingRect: DOMRect } }).mathVirtualKeyboard;
  kb?.addEventListener('geometrychange', () => {
    document.documentElement.style.setProperty('--kb-h', `${kb.visible ? kb.boundingRect.height : 0}px`);
  });
}

// Math convention: z is up (x = Re, y = Im, z = height).
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

// If the last visit froze or crashed while loading, offer to recover before computing anything.
const crashedLastTime = startBoot();
// The saved theme right away, so the recovery screen (which comes before App) uses it too.
try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('complex-grapher') ?? 'null')?.state?.theme ?? 'light'; } catch { /* default */ }

function Root() {
  const [recovering, setRecovering] = useState(crashedLastTime);
  if (recovering) return <RecoveryScreen onContinue={() => setRecovering(false)} />;
  return (
    <ErrorBoundary>
      <App />
      <Watchdog />
    </ErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
