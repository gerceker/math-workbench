// The complex grapher, as a tool of Math Workbench: loaded on its own when its page is opened.
import { useState } from 'react';
import * as THREE from 'three';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import 'mathlive/static.css'; // layout for typeset labels (Functions panel)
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

export default function ComplexGrapher() {
  const [recovering, setRecovering] = useState(crashedLastTime);
  if (recovering) return <RecoveryScreen onContinue={() => setRecovering(false)} />;
  return (
    <ErrorBoundary>
      <App />
      <Watchdog />
    </ErrorBoundary>
  );
}
