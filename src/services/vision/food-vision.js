/**
 * Snap a meal → foods (V1–V3, docs/CALCULATIONS.md). Free, on-device, works offline.
 *
 * V2 Looking: the whole photo (letterboxed, nothing cut off) plus a 3×3 grid of
 *    overlapping half-size squares, so separate foods on one plate each get a look.
 * V3 Picking: scores are food-only and include look-alike neighbours (built in
 *    tools/build-vision.py). Confident: the whole photo's top 3 at ≥ 30%, or a
 *    mostly-food grid square's top food at ≥ 25% (×0.9); strongest first, stop below
 *    30% of the best. If nothing is confident, the most-voted food (each look adds its
 *    top two) is the best guess. The best is listed; up to 4 more are offered as
 *    "Also on the plate?" chips. "No food" only when every look is mostly not food.
 *    Tuned on the app's food photos and plates built from them (tools/build-vision.py).
 */
const BASE = new URL('../../../', import.meta.url).href;
const META_URL = new URL('assets/vision/meta.json', BASE).href;
let metaP = null;
const loadMeta = () => (metaP ??= fetch(META_URL).then((r) => r.json()));

let worker = null, seq = 0, labelsP = null;
const waiting = new Map();
let onWorkerEvent = null;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./vision-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.id == null) { onWorkerEvent?.(m); return; }
    const w = waiting.get(m.id); waiting.delete(m.id);
    if (!w) return;
    if (m.ok) w.resolve(m); else w.reject(new Error(m.error || 'Food vision failed'));
  };
  worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Food vision failed to start')); waiting.clear(); worker = null; };
  return worker;
}
function call(type, data = {}, transfer = []) {
  const id = ++seq;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); getWorker().postMessage({ id, type, ...data }, transfer); });
}

export const loadLabels = () => (labelsP ??= fetch(new URL('assets/vision/labels.json', BASE).href).then((r) => r.json()));

/** True once the model is saved on the phone (no download needed). */
export async function visionReady() {
  try { const m = await loadMeta(); return !!(await (await caches.open('hercules-big')).match(new URL(`assets/vision/${m.file}`, BASE).href)); } catch { return false; }
}

/** Start the one-time download early (e.g. when the camera opens). */
export function warmUp(onProgress) {
  onWorkerEvent = (m) => { if (m.type === 'progress') onProgress?.(m.p); };
  return call('init');
}

async function decode(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode(); // <img> applies the photo's EXIF rotation
  return { img, url, w: img.naturalWidth, h: img.naturalHeight };
}

function toTensor(ctx, SIZE, mean, std) {
  const d = ctx.getImageData(0, 0, SIZE, SIZE).data, f = new Float32Array(3 * SIZE * SIZE), A = SIZE * SIZE;
  for (let i = 0; i < A; i++) for (let c = 0; c < 3; c++) f[i + c * A] = (d[i * 4 + c] / 255 - mean[c]) / std[c];
  return f;
}

/** V2: whole photo + 3×3 grid of half-size squares. Boxes are 0–1 fractions. */
export function cropsFor(img, w, h, { size: SIZE = 224, mean = [0, 0, 0], std = [1, 1, 1] } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const out = [], boxes = [];
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = 'rgb(128,128,128)'; ctx.fillRect(0, 0, SIZE, SIZE);
  const s = SIZE / Math.max(w, h);
  ctx.drawImage(img, (SIZE - w * s) / 2, (SIZE - h * s) / 2, w * s, h * s);
  out.push(toTensor(ctx, SIZE, mean, std)); boxes.push({ x: 0, y: 0, w: 1, h: 1 });
  const side = Math.min(w, h) * 0.5;
  for (const fy of [0, 0.5, 1]) for (const fx of [0, 0.5, 1]) {
    const x = (w - side) * fx, y = (h - side) * fy;
    ctx.drawImage(img, x, y, side, side, 0, 0, SIZE, SIZE);
    out.push(toTensor(ctx, SIZE, mean, std)); boxes.push({ x: x / w, y: y / h, w: side / w, h: side / h });
  }
  return { crops: out, boxes };
}

const target = (l) => l.h ? `home:${l.h}` : (l.q || l.n).toLowerCase();

/** V3: turn per-crop probabilities into a short list of foods. Pure; tested. */
export function pickFoods(P, labels, boxes, { tw = 0.3, tc = 0.25, rel = 0.3, nmax = 0.7, chips = 4, sure = 0.9 } = {}) {
  const n = labels.length;
  const nb = labels.map((l, i) => [i, ...(l.nb ?? [])]);
  const near = (a, b) => a === b || nb[a].includes(b) || (labels[a].sm ?? []).includes(b) || (labels[a].h && labels[a].h === labels[b].h);
  // Show the home-cooking name when a look-alike is one of your dishes ("Baked mac and cheese").
  const named = (j) => labels[j].h ? j : (labels[j].nb ?? []).find((k) => labels[k].h) ?? j;
  const order = (arr) => [...arr.keys()].sort((x, y) => arr[y] - arr[x]);
  // "Not food" share of each look; then food-only scores, pooled over look-alike neighbours.
  const neg = P.map((p) => labels.reduce((s, l, i) => s + (l.x ? p[i] : 0), 0));
  const pooled = P.map((p, c) => {
    const f = Float32Array.from(p, (v, i) => (labels[i].x ? 0 : v / Math.max(1e-9, 1 - neg[c])));
    return Float32Array.from(nb, (js) => js.reduce((s, j) => s + f[j], 0));
  });
  if (neg[0] > 0.6 && neg.slice(1).every((v) => v > 0.6)) return { items: [], maybe: [], notFood: true };

  // Confident finds: whole photo's top 3 at ≥ tw; a mostly-food grid square's top food at ≥ tc.
  const cand = new Map();
  const bump = (j, sc, i) => { const c = cand.get(j) ?? { score: 0, crops: [] }; if (sc > c.score) { c.score = sc; c.crops.unshift(i); } else c.crops.push(i); cand.set(j, c); };
  pooled.forEach((ps, i) => {
    if (neg[i] > nmax) return;
    const o = order(ps);
    if (i === 0) { for (const j of o.slice(0, 3)) if (ps[j] >= tw) bump(j, ps[j], i); }
    else if (ps[o[0]] >= tc) bump(o[0], ps[o[0]] * 0.9, i);
  });
  // Votes: every look adds its top two (whole photo counts once in full).
  const votes = new Float32Array(n);
  pooled.forEach((ps, i) => { if (i === 0) ps.forEach((v, j) => { votes[j] += v; }); else order(ps).slice(0, 2).forEach((j, r) => { votes[j] += ps[j] * (r ? 0.5 : 1); }); });
  const topCrop = (j) => pooled.map((ps, i) => (i > 0 && order(ps)[0] === j ? i : -1)).filter((i) => i > 0);

  const make = (j, score, crops) => {
    const grid = crops.filter((i) => i > 0).map((i) => boxes[i]);
    const box = grid.length ? { x: Math.min(...grid.map((q) => q.x)), y: Math.min(...grid.map((q) => q.y)), x2: Math.max(...grid.map((q) => q.x + q.w)), y2: Math.max(...grid.map((q) => q.y + q.h)) } : null;
    const where = crops[0] ?? 0, l = labels[named(j)], alts = [];
    for (const k of order(P[where])) {
      if (alts.length >= 4) break;
      if (k === j || labels[k].x || (labels[k].h && labels[k].h === l.h) || alts.includes(labels[k])) continue;
      alts.push(labels[k]);
    }
    return { j, label: l, score, box: box && { x: box.x, y: box.y, w: box.x2 - box.x, h: box.y2 - box.y }, alts };
  };
  const picks = [];
  let best = null;
  for (const [j, c] of [...cand].sort((x, y) => y[1].score - x[1].score)) {
    if (labels[j].x) continue;
    best ??= c.score;
    if (c.score < rel * best) break;
    if (picks.some((p) => near(p.j, j))) continue;
    picks.push(make(j, c.score, c.crops));
  }
  // Nothing confident: go with the most-voted food as the best guess.
  if (!picks.length) { const j = order(votes).find((k) => !labels[k].x); picks.push(make(j, votes[j] / P.length, topCrop(j))); }
  const items = picks.filter((p, i) => i === 0 || p.score >= sure);
  // "Also on the plate?": other finds, then the next most-voted foods.
  const maybe = picks.filter((p, i) => i > 0 && p.score < sure);
  for (const j of order(votes)) {
    if (maybe.length >= chips) break;
    if (labels[j].x || votes[j] <= 0 || [...items, ...maybe].some((p) => near(p.j, j) || near(named(p.j), named(j)))) continue;
    maybe.push(make(j, votes[j] / P.length, topCrop(j)));
  }
  return { items, maybe, notFood: false };
}

/**
 * @param {File|Blob} file
 * @param {{onProgress?:(p:number)=>void, onStep?:(done:number,total:number)=>void}} hooks
 */
export async function detectFoods(file, { onProgress, onStep } = {}) {
  onWorkerEvent = (m) => { if (m.type === 'progress') onProgress?.(m.p); if (m.type === 'step') onStep?.(m.done, m.total); };
  const [labels, pic, meta] = await Promise.all([loadLabels(), decode(file), loadMeta()]);
  const { crops, boxes } = cropsFor(pic.img, pic.w, pic.h, meta);
  const { probs } = await call('classify', { crops }, crops.map((c) => c.buffer));
  return { ...pickFoods(probs, labels, boxes), url: pic.url, w: pic.w, h: pic.h };
}
