import { useRef, useState } from 'react';
import { useStore } from '../store';
import { fitCurve } from '../math/fourierFit';
import type { Grab, View2D } from './View2D';

type P = { x: number; y: number };

/** Draw mode of the Plane and z → w modes: with it on, a drag on the z plane draws a stroke; on
 *  release the stroke is fitted (see fitCurve) and added to the list as a curve z = … in t. */
export function useCurveDrawing() {
  const drawing = useStore((s) => s.drawing);
  const stroke = useRef<P[] | null>(null);
  const [version, setVersion] = useState(0); // redraws while the stroke grows

  const grab = (sx: number, sy: number, v: View2D, hover: boolean): Grab | null => {
    if (!drawing) return null;
    const move = (x: number, y: number) => {
      stroke.current?.push({ x, y });
      setVersion((n) => n + 1);
    };
    if (hover) return { move, cursor: 'crosshair' };
    stroke.current = [{ x: (sx - v.ox) / v.scale, y: -(sy - v.oy) / v.scale }];
    return {
      move,
      cursor: 'crosshair',
      end: () => {
        const pts = stroke.current;
        stroke.current = null;
        setVersion((n) => n + 1);
        const fit = pts && fitCurve(pts, v.scale);
        if (fit) {
          const st = useStore.getState();
          st.addCurve(fit.latex, fit.tMin, fit.tMax);
          if (st.settings.curvesOff[st.mode]) st.setSettings({ curvesOff: { ...st.settings.curvesOff, [st.mode]: false } });
        }
      },
    };
  };

  /** The stroke being drawn, on top of everything. */
  const paint = (g: CanvasRenderingContext2D, v: View2D) => {
    const pts = stroke.current;
    if (!pts || pts.length < 2) return;
    g.save();
    g.strokeStyle = v.C.marker;
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.setLineDash([6, 5]);
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(v.px(p.x), v.py(p.y)) : g.moveTo(v.px(p.x), v.py(p.y))));
    g.stroke();
    g.restore();
  };

  return { drawing, grab, paint, version };
}
