// The surface F(x, y, z) = 0 in the 3D box as a mesh: surface nets on an N³ grid. Plain arrays, no
// three.js, so it runs in a worker (see implicitWorker.ts).
//
// One vertex in each cell the surface passes through, at the mean of the crossings on the cell's
// edges, then moved onto the surface by Newton steps along ∇F (staying within a cell of where it
// started); a quad around each grid edge the surface crosses, joining the vertices of its four cells,
// facing from F < 0 to F > 0. Normals are ∇F, so curved surfaces shade smoothly even on a coarse grid.
// A sign change where |F| at the interpolated point is larger than at the edge's ends is a jump
// across a pole (1/x = y), not a zero: no crossing.

export type ImplicitMesh = { pos: Float32Array; nrm: Float32Array; idx: Uint32Array };

/** Scene units: a point p of the box [−S, S]³ is centre + p·k in the field's coordinates. The grid
 *  (N cells across the box) reaches a cell past the box on every side, so the surface runs out of it
 *  and clipping planes cut a clean edge at the box, not the staircase of the last whole cells.
 *  `pause` is awaited now and then (every ~25 ms of work) and returns true to give up (a newer
 *  request came): then the result is null. */
export async function implicitMesh(
  F: (x: number, y: number, z: number) => number, center: [number, number, number], k: number, box: number, cells: number,
  pause?: () => Promise<boolean>,
): Promise<ImplicitMesh | null> {
  const h = (2 * box) / cells, N = cells + 2, S = box + h; // one more cell on each side
  const [cx, cy, cz] = center, M = N + 1, M2 = M * M;
  const f = (x: number, y: number, z: number) => {
    try { const v = F(cx + x * k, cy + y * k, cz + z * k); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }
  };
  let since = performance.now();
  const breathe = async () => {
    if (!pause || performance.now() - since < 25) return false;
    const stop = await pause();
    since = performance.now();
    return stop;
  };

  const val = new Float64Array(M2 * M);
  for (let kz = 0, g = 0; kz <= N; kz++) {
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, g++) val[g] = f(-S + i * h, -S + j * h, -S + kz * h);
    if (await breathe()) return null;
  }

  const STEP = [1, M, M2];
  // Grid edge e = 3g + a (from grid point g along axis a): 0 not looked at, 1 crossed, 2 not; and
  // where along it the crossing is (0–1).
  const edge = new Uint8Array(3 * M2 * M), edgeT = new Float32Array(3 * M2 * M);
  const crossed = (g: number, a: number) => {
    const e = 3 * g + a;
    if (edge[e]) return edge[e] === 1;
    const va = val[g], vb = val[g + STEP[a]];
    let ok = (va < 0) !== (vb < 0) && Number.isFinite(va) && Number.isFinite(vb);
    if (ok) {
      const t = va / (va - vb);
      let x = -S + (g % M) * h, y = -S + (((g / M) | 0) % M) * h, z = -S + ((g / M2) | 0) * h;
      if (a === 0) x += t * h; else if (a === 1) y += t * h; else z += t * h;
      ok = Math.abs(f(x, y, z)) <= Math.max(Math.abs(va), Math.abs(vb));
      edgeT[e] = t;
    }
    edge[e] = ok ? 1 : 2;
    return ok;
  };

  // A cell's corners, and its 12 edges (from which corner, along which axis), as grid offsets.
  const CORNER = [0, 1, M, M + 1, M2, M2 + 1, M2 + M, M2 + M + 1];
  const EDGES: { off: number; a: number; o: [number, number, number] }[] = [];
  for (let a = 0; a < 3; a++) for (const u of [0, 1]) for (const v of [0, 1]) {
    const o: [number, number, number] = [0, 0, 0];
    o[(a + 1) % 3] = u; o[(a + 2) % 3] = v;
    EDGES.push({ off: o[0] + o[1] * M + o[2] * M2, a, o });
  }

  const cellVertex = new Int32Array(N * N * N).fill(-1);
  const pos: number[] = [], nrm: number[] = [];
  const d = h * 1e-3;
  for (let kz = 0; kz < N; kz++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const g0 = kz * M2 + j * M + i;
      let neg = 0, fin = 0;
      for (let c = 0; c < 8; c++) { const v = val[g0 + CORNER[c]]; if (v === v) { fin++; if (v < 0) neg++; } }
      if (neg === 0 || neg === fin) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const E of EDGES) {
        const g = g0 + E.off;
        if (!crossed(g, E.a)) continue;
        const t = edgeT[3 * g + E.a];
        sx += i + E.o[0] + (E.a === 0 ? t : 0);
        sy += j + E.o[1] + (E.a === 1 ? t : 0);
        sz += kz + E.o[2] + (E.a === 2 ? t : 0);
        n++;
      }
      if (!n) continue;
      const x0 = -S + (sx / n) * h, y0 = -S + (sy / n) * h, z0 = -S + (sz / n) * h;
      // ∇F at the first guess: the direction of the Newton steps, and the normal.
      const gx = (f(x0 + d, y0, z0) - f(x0 - d, y0, z0)) / (2 * d);
      const gy = (f(x0, y0 + d, z0) - f(x0, y0 - d, z0)) / (2 * d);
      const gz = (f(x0, y0, z0 + d) - f(x0, y0, z0 - d)) / (2 * d);
      const g2 = gx * gx + gy * gy + gz * gz;
      let x = x0, y = y0, z = z0;
      if (g2 > 0 && Number.isFinite(g2)) {
        for (let it = 0; it < 2; it++) {
          const v = f(x, y, z);
          if (!Number.isFinite(v)) break;
          const nx = x - (v * gx) / g2, ny = y - (v * gy) / g2, nz = z - (v * gz) / g2;
          if (Math.abs(nx - x0) > h || Math.abs(ny - y0) > h || Math.abs(nz - z0) > h) break;
          x = nx; y = ny; z = nz;
        }
      }
      cellVertex[(kz * N + j) * N + i] = pos.length / 3;
      pos.push(x, y, z);
      const len = Math.sqrt(g2);
      if (len > 0 && Number.isFinite(len)) nrm.push(gx / len, gy / len, gz / len); else nrm.push(0, 0, 1);
    }
    if (await breathe()) return null;
  }

  // A quad around each crossed edge that has four cells around it.
  const idx: number[] = [];
  const cell = (i: number, j: number, kz: number) => (i < 0 || j < 0 || kz < 0 || i >= N || j >= N || kz >= N ? -1 : cellVertex[(kz * N + j) * N + i]);
  const c = [0, 0, 0], p = [0, 0, 0], q = [0, 0, 0, 0];
  const AROUND = [[-1, -1], [0, -1], [0, 0], [-1, 0]]; // (b, e) offsets, in order around the axis
  for (let kz = 0, g = 0; kz <= N; kz++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, g++) {
    c[0] = i; c[1] = j; c[2] = kz;
    for (let a = 0; a < 3; a++) {
      if (edge[3 * g + a] !== 1) continue;
      const b = (a + 1) % 3, e = (a + 2) % 3;
      let ok = true;
      for (let r = 0; r < 4 && ok; r++) {
        p[0] = c[0]; p[1] = c[1]; p[2] = c[2];
        p[b] += AROUND[r][0]; p[e] += AROUND[r][1];
        q[r] = cell(p[0], p[1], p[2]);
        ok = q[r] >= 0;
      }
      if (!ok) continue;
      // Around axis a in this order the quad faces +a: keep it when F grows along the edge.
      if (val[g] < 0) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}
