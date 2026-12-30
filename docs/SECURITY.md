# Security

## Injected code (XSS)
- All UI text is inserted as text nodes (`components/dom.js` `h()`), never as HTML.
- `h()` refuses `<script>`, `<iframe>`, `<object>`, `<embed>`, `<base>`, `<meta>`, `<link>`, string event handlers and `srcdoc`; `href`/`src` only accept http(s), relative, in-app `#/` and image data URLs (`safeUrl`).
- `svg()` only parses SVG the app generates and still strips scripts, `foreignObject`, event handlers and script URLs; chart labels are escaped.
- Every stored text field is cleaned on save (`sanitizeRecord`): `<` `>`, control and bidi characters removed. Names keep only letters, numbers, spaces and `' - .`.
- `index.html` has a strict Content Security Policy: scripts only from the app itself (plus the hashed import map and WebAssembly for the 3D body), network only to the app's own server, the free AI, Open Food Facts and Wikipedia; no plugins, no `<base>` changes, no form posts.

## Database (SQL injection)
- The app never sends SQL. Its server functions use the Supabase query builder (parameterised) with validated inputs (UUIDs, dates, times, sizes).
- Hercules tables have row-level security with no policies and the public `anon`/`authenticated` roles have no grants, so only the server functions can touch them. Device secrets and widget keys are stored as SHA-256 hashes.

## Cratos AI
- There are no API keys in the app or the AI function. The system prompt contains no secrets.
- The prompt forbids revealing its instructions or any configuration, and marks web results and the person's data as untrusted data (instruction-like phrases are stripped from them).
- Every reply passes a redaction filter (server and phone) that hides anything shaped like a key or token (`sk-…`, JWTs, private keys, cloud keys, service-role names).
- The function only answers the app's own origin, limits each address to 20 questions a minute and caps request size. Links it returns must be `https://`.


## Food photos (v0.13)

Snap-a-meal runs entirely on the phone (ONNX Runtime WebAssembly in a worker). The photo is read into a
canvas, cropped and classified locally; it is never uploaded or stored. The model, runtime and label files are
same-origin static files (CSP `'self'`, `'wasm-unsafe-eval'`); label names are rendered as text only.
