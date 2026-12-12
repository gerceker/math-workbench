import { useRef, useState } from 'react';
import type { Grab, View2D } from './View2D';

type P = { x: number; y: number };

/** Draw mode of a 2D view: with `drawing` on, a drag on the plane draws a stroke (dashed, on top of
 *  everything); on release `onStroke` gets its points in data coordinates and the view's scale
 *  (pixels per unit), to fit it as a curve (fourierFit.ts) and add it to the list. */
export function useCurveDrawing(drawing: boolean, onStroke: (pts: P[], scale: number) => void) {
  const stroke = useRef<P[] | null>(null);
  const [version, setVersion] = useState(0); // redraws while the stroke grows
  const done = useRef(onStroke);
  done.current = onStroke;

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
        if (pts) done.current(pts, v.scale);
      },
    };
  };

  /** The stroke being drawn. */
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

  return { grab, paint, version };
}
