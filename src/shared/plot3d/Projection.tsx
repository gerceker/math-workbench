import { useLayoutEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { fovAt } from './fov';
import './Projection.css';

export { fovAt, perspectiveOf } from './fov';

// Orthographic ↔ perspective, as one slider: a "dolly zoom". The camera stays a perspective one; the
// slider sets its field of view (fov.ts), from almost none (as good as orthographic: parallel edges
// stay parallel) to a wide one (strong perspective), and the camera moves along its line of
// sight so what it looks at keeps its size on the screen. Everything that measures the view from
// the camera's distance and field of view (zoom, pan, point sizes) keeps working at every setting.

const tanHalf = (deg: number) => Math.tan((deg * Math.PI) / 360);

const ORIGIN = new THREE.Vector3();

/** Inside a Canvas: keeps the camera's field of view at the slider's t, moving it along its line of
 *  sight (towards the controls' target) so the scene keeps its size, and its near and far planes
 *  around what it looks at (far off at a tiny fov, the camera would otherwise clip the scene). */
export function ProjectionRig({ t }: { t: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update(): void } | null;

  useLayoutEffect(() => {
    const fov = fovAt(t);
    if (Math.abs(fov - camera.fov) < 1e-9) return;
    const target = controls?.target ?? ORIGIN;
    const k = tanHalf(camera.fov) / tanHalf(fov);
    camera.position.sub(target).multiplyScalar(k).add(target);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls?.update();
  }, [t, camera, controls]);

  useFrame(() => {
    const d = camera.position.distanceTo(controls?.target ?? ORIGIN);
    if (!(d > 0)) return;
    const near = d / 100, far = d * 100;
    if (Math.abs(camera.near - near) > near * 0.05 || Math.abs(camera.far - far) > far * 0.05) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}

/** A cube drawn with parallel edges (orthographic) or with its far face smaller (perspective). */
function CubeIcon({ perspective }: { perspective: boolean }) {
  return (
    <svg className="proj-icon" viewBox="0 0 20 20" aria-hidden>
      {perspective ? (
        <>
          <rect x="1.5" y="3" width="11" height="14" rx="0.5" />
          <rect x="15" y="7.5" width="3.5" height="5" rx="0.3" />
          <path d="M12.5 3 L18.5 7.5 M12.5 17 L18.5 12.5 M1.5 3 L15 7.5 M1.5 17 L15 12.5" />
        </>
      ) : (
        <>
          <rect x="2" y="6" width="11" height="11" rx="0.5" />
          <path d="M2 6 L7 2 H18 V13 L13 17 M13 6 L18 2" />
        </>
      )}
    </svg>
  );
}

/** The slider: orthographic at the left, perspective at the right. A double click puts back the
 *  tool's default. */
export function ProjectionSlider({ value, onChange, defaultValue, className = '' }: {
  value: number; onChange: (t: number) => void; defaultValue: number; className?: string;
}) {
  return (
    <label
      className={`proj-slider ${className}`}
      title="Orthographic ↔ perspective (double-click: default)"
      onDoubleClick={() => onChange(defaultValue)}
    >
      <button type="button" className="proj-end" aria-label="Orthographic" onClick={() => onChange(0)}><CubeIcon perspective={false} /></button>
      <input
        type="range" min={0} max={1} step={0.005} value={value}
        aria-label="Orthographic to perspective"
        onChange={(e) => onChange(+e.target.value)}
      />
      <button type="button" className="proj-end" aria-label="Perspective" onClick={() => onChange(1)}><CubeIcon perspective /></button>
    </label>
  );
}
