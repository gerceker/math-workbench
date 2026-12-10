import type { ComponentProps } from 'react';
import { View2DCanvas as SharedView2DCanvas } from '../../../shared/plot2d/View2D';
import { useStore } from '../store';

// The 2D view moved to src/shared/plot2d/View2D.tsx (shared by every tool). Here it is bound to the
// complex grapher's settings: a drag moves the centre saved in its store.
export * from '../../../shared/plot2d/View2D';

export function View2DCanvas(props: Omit<ComponentProps<typeof SharedView2DCanvas>, 'onPan'>) {
  return <SharedView2DCanvas {...props} onPan={(p) => useStore.getState().setSettings(p)} />;
}
