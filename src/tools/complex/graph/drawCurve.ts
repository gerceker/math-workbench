import { useStore } from '../store';
import { fitCurve } from '../../../shared/plot2d/fourierFit';
import { useCurveDrawing as useDrawing } from '../../../shared/plot2d/drawCurve';

/** Draw mode of the Plane, z → w, Domain and Vector modes: a drag on the z plane draws a stroke; on
 *  release it is fitted (see fitCurve) and added to the list as a curve z = … in t. */
export function useCurveDrawing() {
  const drawing = useStore((s) => s.drawing);
  const { grab, paint, version } = useDrawing(drawing, (pts, scale) => {
    const fit = fitCurve(pts, scale);
    if (!fit) return;
    const st = useStore.getState();
    st.addCurve(fit.latex, fit.tMin, fit.tMax);
    if (st.settings.curvesOff[st.mode]) st.setSettings({ curvesOff: { ...st.settings.curvesOff, [st.mode]: false } });
  });
  return { drawing, grab, paint, version };
}
