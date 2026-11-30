/**
 * Camera barcode scanner that works on iPhone.
 * Safari has no BarcodeDetector, so we use ZXing (bundled with the app, no
 * network) and the native detector only where it exists. Reads UPC/EAN product
 * barcodes and QR codes (GS1 Digital Link QR codes carry the product number).
 */
import { h } from '../../components/dom.js';
import { Button } from '../../components/primitives.js';
import { openSheet } from '../../components/overlays.js';
import { haptic } from '../../components/haptics.js';

/** Product number from whatever the camera read, or null. */
export function gtinFrom(raw) {
  const s = String(raw ?? '').trim();
  const dl = s.match(/(?:^|\/)01\/(\d{8,14})(?:\/|\?|$)/) ?? s.match(/[?&](?:gtin|ean|upc|barcode)=(\d{8,14})/i);
  let d = dl ? dl[1] : /^\d{8,14}$/.test(s) ? s : null;
  if (!d) return null;
  if (d.length === 14 && d.startsWith('0')) d = d.slice(1); // GTIN-14 → EAN-13
  return d;
}

async function nativeReader(video) {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const formats = (await window.BarcodeDetector.getSupportedFormats?.()) ?? [];
    const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code', 'code_128', 'data_matrix'].filter((f) => !formats.length || formats.includes(f));
    const det = new window.BarcodeDetector({ formats: want });
    return async () => (await det.detect(video).catch(() => []))[0]?.rawValue ?? null;
  } catch { return null; }
}

/**
 * Opens the camera right away (call from a tap). onCode(gtin) is called once
 * with the product number. onManual() switches to typing the number.
 */
export function openScanner({ onCode, onManual }) {
  const video = h('video', { class: 'scanner__video', playsinline: true, muted: true, autoplay: true });
  video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
  const status = h('div', { class: 'scanner__status' }, 'Starting camera…');
  let stopped = false, stream = null, zx = null, raf = 0;
  const stop = () => { stopped = true; cancelAnimationFrame(raf); try { zx?.stop(); } catch { /* */ } stream?.getTracks().forEach((t) => t.stop()); };
  const found = (raw) => {
    if (stopped) return;
    const code = gtinFrom(raw);
    if (!code) { status.textContent = 'That code isn’t a product barcode. Try the barcode on the package.'; return; }
    haptic('success'); stop(); sheet.close(); onCode(code);
  };
  const sheet = openSheet({ title: 'Scan Barcode', onClose: stop, content: h('div', { class: 'stack' },
    h('div', { class: 'scanner' }, video, h('div', { class: 'scanner__frame', 'aria-hidden': 'true' }), status),
    h('p', { class: 't-footnote c-2', style: { margin: 0 } }, 'Point at the barcode or QR code on the package. It scans by itself.'),
    Button({ label: 'Type the Number Instead', iconName: 'barcode', block: true, onClick: () => { stop(); sheet.close(); onManual?.(); } })) });

  (async () => {
    try {
      const constraints = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };
      const native = await nativeReader(video);
      if (native) {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (stopped) return stop();
        video.srcObject = stream; await video.play();
        status.textContent = 'Looking for a barcode…';
        const tick = async () => { if (stopped) return; const v = await native(); if (v) found(v); else raf = requestAnimationFrame(tick); };
        tick();
      } else {
        const { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } = await import('../../vendor/zxing/zxing.min.js');
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128, BarcodeFormat.DATA_MATRIX]], [DecodeHintType.TRY_HARDER, true]]);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        if (stopped) return;
        zx = await reader.decodeFromConstraints(constraints, video, (result) => { if (result) found(result.getText()); });
        if (stopped) { try { zx.stop(); } catch { /* */ } return; }
        status.textContent = 'Looking for a barcode…';
      }
    } catch (e) {
      status.textContent = e?.name === 'NotAllowedError' ? 'Camera blocked. Allow it in Settings → Safari → Camera (or Hercules), or type the number.' : 'Camera unavailable. Type the number under the barcode instead.';
    }
  })();
}
