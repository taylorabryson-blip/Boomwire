/**
 * Progress photo → ask Cratos. The photo is shrunk on the phone and kept only
 * on this phone (Progress Photos); Cratos gets the body part and your question.
 */
import { h } from '../../components/dom.js';
import { Button } from '../../components/primitives.js';
import { openSheet } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';

export const PARTS = [['arms', 'Arms'], ['chest', 'Chest'], ['shoulders', 'Shoulders'], ['back', 'Back'], ['abs', 'Abs'], ['legs', 'Legs'], ['glutes', 'Glutes'], ['calves', 'Calves'], ['full', 'Full Body']];
export const partLabel = (p) => (PARTS.find((x) => x[0] === p)?.[1] ?? 'Body');

/** Shrink a picked image to ≤ max px on the long side, as JPEG. */
export async function shrink(file, max = 900, quality = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

/** Pick a photo (camera or library), then choose the part and the question. */
export function pickPhoto(onAsk) {
  const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  document.body.append(input);
  input.addEventListener('change', async () => {
    const f = input.files?.[0]; input.remove();
    if (!f) return;
    const dataUrl = await shrink(f);
    openPhotoSheet(dataUrl, onAsk);
  }, { once: true });
  input.click();
}

export function openPhotoSheet(dataUrl, onAsk) {
  let part = null;
  const q = h('textarea', { rows: 2, class: 'photo-q', placeholder: 'What do you want to know?', 'aria-label': 'Your question' });
  const ask = Button({ label: 'Ask Cratos', variant: 'primary', block: true, disabled: true, onClick: () => { sheet.close(); onAsk({ dataUrl, part, text: q.value.trim() || `How do I grow my ${partLabel(part).toLowerCase()}?` }); } });
  const chips = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Body part' });
  const draw = () => {
    chips.replaceChildren(...PARTS.map(([id, l]) => h('button', { class: 'chip', type: 'button', role: 'radio', 'aria-pressed': String(part === id), 'aria-checked': String(part === id),
      onClick: () => { const wasDefault = !q.value || q.value === `How do I grow my ${partLabel(part).toLowerCase()}?`; part = id; haptic(); if (wasDefault) q.value = `How do I grow my ${l.toLowerCase()}?`; ask.disabled = false; draw(); } }, l)));
  };
  draw();
  const sheet = openSheet({ title: 'Progress Photo', content: h('div', { class: 'stack' },
    h('img', { class: 'photo-preview', src: dataUrl, alt: 'Your photo' }),
    h('div', { class: 't-subhead c-2' }, 'What’s in the photo?'), chips, q, ask,
    h('p', { class: 't-caption c-3', style: { margin: 0 } }, 'Saved only on this phone in Progress Photos so you can compare over time. Cratos gets the body part and your question, not the picture.')) });
}
