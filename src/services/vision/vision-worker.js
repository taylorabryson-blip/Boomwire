/**
 * Food vision worker (V1–V3, docs/CALCULATIONS.md). Runs Microsoft's TinyCLIP image
 * model (MIT) on the phone with ONNX Runtime (WebAssembly). Nothing leaves the device.
 * The main thread sends ready-made, normalised crops; we return one vector of label
 * probabilities per crop.
 */
import * as ort from '../../vendor/ort/ort.wasm.min.mjs';

const BASE = new URL('../../../', import.meta.url).href;
ort.env.wasm.numThreads = 1; // GitHub Pages can't enable cross-origin isolation
ort.env.wasm.wasmPaths = new URL('src/vendor/ort/', BASE).href;

let session = null, emb = null, dims = 512, n = 0, scale = 100, size = 224, ready = null;

async function fetchWithProgress(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed (${r.status})`);
  const total = Number(r.headers.get('content-length')) || 23e6;
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    onProgress(Math.min(0.99, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function init() {
  if (ready) return ready;
  ready = (async () => {
    const post = (p) => self.postMessage({ type: 'progress', p });
    const meta = await fetch(new URL('assets/vision/meta.json', BASE).href).then((r) => r.json());
    dims = meta.dims; scale = meta.scale; size = meta.size;
    const [model, bin] = await Promise.all([
      fetchWithProgress(new URL(`assets/vision/${meta.file}`, BASE).href, post),
      fetch(new URL('assets/vision/text-emb.bin', BASE).href).then((r) => r.arrayBuffer()),
    ]);
    const q = new Int8Array(bin);
    n = q.length / dims;
    emb = new Float32Array(q.length);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let d = 0; d < dims; d++) s += q[i * dims + d] ** 2;
      const k = 1 / Math.sqrt(s);
      for (let d = 0; d < dims; d++) emb[i * dims + d] = q[i * dims + d] * k;
    }
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

/** V1: cosine similarity to every label × the model's logit scale, softmax. */
function probs(vec) {
  let norm = 0;
  for (let d = 0; d < dims; d++) norm += vec[d] ** 2;
  norm = Math.sqrt(norm);
  const z = new Float32Array(n);
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let d = 0; d < dims; d++) s += emb[i * dims + d] * vec[d];
    z[i] = (scale * s) / norm;
    if (z[i] > max) max = z[i];
  }
  let sum = 0;
  for (let i = 0; i < n; i++) { z[i] = Math.exp(z[i] - max); sum += z[i]; }
  for (let i = 0; i < n; i++) z[i] /= sum;
  return z;
}

self.onmessage = async (e) => {
  const { id, type } = e.data;
  try {
    await init();
    if (type === 'init') { self.postMessage({ id, ok: true }); return; }
    if (type === 'classify') {
      const out = [];
      for (const crop of e.data.crops) {
        const t = new ort.Tensor('float32', crop, [1, 3, size, size]);
        const r = await session.run({ [session.inputNames[0]]: t });
        out.push(probs(r[session.outputNames[0]].data));
        self.postMessage({ type: 'step', done: out.length, total: e.data.crops.length });
      }
      self.postMessage({ id, ok: true, probs: out }, out.map((p) => p.buffer));
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message ?? err) });
  }
};
