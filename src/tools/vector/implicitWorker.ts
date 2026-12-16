/// <reference lib="webworker" />
import { compileProgram, type LineResult } from './math/compile';
import { implicitMesh } from './math/implicitMesh';

// Meshes a surface F(x, y, z) = 0 off the page's thread (see ImplicitSurface3D): it compiles the same
// lines the page does and builds a coarse mesh, then a fine one. A newer request (the view moved, a
// line changed) makes it drop what it is doing and start on that.

export type MeshRequest = {
  /** The lines (joined by \u0000), the built-in constants turned off and the curves' t intervals
   *  (a;b per line, joined by ;): what the page compiles. index: the surface's line. */
  key: string; off: string[]; rangeKey: string; index: number;
  center: [number, number, number]; k: number; S: number;
};
export type MeshReply = { N: number; center: [number, number, number]; k: number; pos: Float32Array; nrm: Float32Array; idx: Uint32Array; fine: boolean };

const COARSE = 40, FINE = 104;

let latest: MeshRequest | null = null;
let running = false;
let compiled: { sig: string; results: LineResult[] } | null = null;

self.onmessage = (e: MessageEvent<MeshRequest>) => {
  latest = e.data;
  if (!running) void run();
};

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function run() {
  running = true;
  while (latest) {
    const req: MeshRequest = latest;
    latest = null;
    const sig = `${req.key}\u0001${req.off.join(',')}\u0001${req.rangeKey}`;
    if (compiled?.sig !== sig) {
      const tRanges = req.rangeKey.split(';').map((s) => { const [a, b] = s.split(',').map(Number); return { tMin: a, tMax: b }; });
      compiled = { sig, results: compileProgram(req.key.split('\u0000'), req.off, tRanges) };
    }
    const r = compiled.results[req.index];
    if (r?.kind !== 'implicit' || r.dim !== 3) continue;
    for (const N of [COARSE, FINE]) {
      if (latest) break;
      const m = await implicitMesh(r.fn, req.center, req.k, req.S, N, async () => { await tick(); return latest !== null; });
      if (!m) break;
      const reply: MeshReply = { N, center: req.center, k: req.k, ...m, fine: N === FINE };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [m.pos.buffer, m.nrm.buffer, m.idx.buffer]);
      await tick();
    }
  }
  running = false;
}
