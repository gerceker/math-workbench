// The orthographic ↔ perspective slider's numbers (Projection.tsx), apart so the stores can give
// their defaults without loading three.js.

const FOV_MIN = 0.5; // as good as orthographic: parallel edges stay parallel
const FOV_MAX = 65; // strong perspective (wider, the camera would come into the box of the vector field tool)
const tanHalf = (deg: number) => Math.tan((deg * Math.PI) / 360);

/** The field of view (degrees) at slider position t ∈ [0, 1]: tan(fov/2) grows evenly with t, so
 *  equal steps of the slider change the look by equal amounts. */
export function fovAt(t: number) {
  const a = tanHalf(FOV_MIN), b = tanHalf(FOV_MAX);
  return (Math.atan(a + Math.min(1, Math.max(0, t)) * (b - a)) * 360) / Math.PI;
}

/** The slider position of a field of view: a tool's default is its old fixed fov. */
export function perspectiveOf(fov: number) {
  return (tanHalf(fov) - tanHalf(FOV_MIN)) / (tanHalf(FOV_MAX) - tanHalf(FOV_MIN));
}
