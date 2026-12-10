import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import './Labels.css';

export type LabelItem = { p: [number, number, number]; text: string; cls: string; color?: string };

// DOM text labels pinned to 3D points (one CSS2D layer over the canvas).
export function Labels({ items }: { items: LabelItem[] }) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const [renderer] = useState(() => {
    const r = new CSS2DRenderer();
    r.domElement.className = 'label-layer';
    return r;
  });

  useEffect(() => {
    const host = gl.domElement.parentElement?.parentElement;
    host?.appendChild(renderer.domElement);
    return () => renderer.domElement.remove();
  }, [gl, renderer]);

  useEffect(() => renderer.setSize(size.width, size.height), [renderer, size]);

  // Labels are added in the effect (not in a memo) so that a cleanup + re-run, as StrictMode
  // does on mount, leaves them in place. Removing a CSS2DObject also detaches its DOM element.
  const [group] = useState(() => new THREE.Group());
  useEffect(() => {
    const objs = items.map((it) => {
      const el = document.createElement('div');
      el.className = it.cls;
      el.textContent = it.text;
      if (it.color) el.style.color = it.color;
      const o = new CSS2DObject(el);
      o.position.set(...it.p);
      return o;
    });
    if (objs.length) group.add(...objs);
    return () => { if (objs.length) group.remove(...objs); };
  }, [items, group]);

  useFrame(({ scene, camera }) => renderer.render(scene, camera));

  return <primitive object={group} />;
}
