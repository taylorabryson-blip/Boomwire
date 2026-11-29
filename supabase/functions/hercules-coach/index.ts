// Cratos brain: a free, keyless AI model (Pollinations) + live web lookups
// (DuckDuckGo Lite, Wikipedia). No API keys, no cost. Nothing is stored.
// POST { messages: [{role:'user'|'assistant', content}], context: string, today: 'YYYY-MM-DD', search?: boolean, prepare?: boolean }
// → { reply, sources: [{title,url}] }   or with prepare: { system, sources } so the phone can ask the
// model itself (its own free quota) and only fall back to this server for the answer.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const UA = 'HerculesCoach/1.0 (fitness app; https://github.com/taylorabryson-blip/Boomwire)';
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });

const dbg: Record<string, unknown> = {};
const STOP = new Set('a an the and or but if is are was were be been am do does did i me my you your we our it its to of in on at for with what who whom which when where why how should can could would will tonight today please tell about this that these those just get got have has'.split(' '));
const keywords = (q: string) => q.toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).slice(0, 8).join(' ');
const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n);
const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return await Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

async function ddg(q: string) {
  const r = await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' } });
  dbg.ddg = r.status;
  if (r.status !== 200) return [];
  const html = await r.text();
  dbg.ddgLen = html.length;
  const links = [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*class='result-link'>(.*?)<\/a>/gs)].map((m) => {
    const u = m[1].replace(/&amp;/g, '&'); const real = u.match(/uddg=([^&]+)/);
    return { url: real ? decodeURIComponent(real[1]) : u.startsWith('//') ? `https:${u}` : u, title: strip(m[2]) };
  });
  const snips = [...html.matchAll(/class='result-snippet'>(.*?)<\/td>/gs)].map((m) => strip(m[1]));
  return snips.slice(0, 5).map((s, i) => ({ title: links[i]?.title ?? '', url: links[i]?.url ?? '', text: s }));
}

async function wiki(q: string) {
  const r = await fetch(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=3`, { headers: { 'User-Agent': UA } });
  if (!r.ok) return [];
  const pages = ((await r.json()).pages ?? []).slice(0, 2);
  // The article summary has the real facts (who won, when, what it is).
  return (await Promise.all(pages.map(async (p: any) => {
    try {
      const s = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(p.key)}`, { headers: { 'User-Agent': UA } });
      const d = s.ok ? await s.json() : null;
      return { title: p.title, url: `https://en.wikipedia.org/wiki/${p.key}`, text: strip(d?.extract || `${p.description ?? ''}. ${p.excerpt ?? ''}`) };
    } catch { return null; }
  }))).filter(Boolean);
}

const SYSTEM = (today: string, context: string, web: string) => `You are Cratos, the coach inside Hercules, a fitness and nutrition app. Today is ${today}. Your built-in knowledge stops earlier than that, so for anything that may have happened recently, trust the web results below over your memory. If the results don't cover a recent event, say you're not sure of the latest instead of claiming it hasn't happened.
Talk like a sharp, warm, real coach: plain words, short paragraphs, no filler, no "As an AI". Think it through and give a genuine, specific answer to ANY question, fitness or not. Use the person's data below when it matters; don't recite it.
Be honest: if something is unsafe, say so. For medical symptoms (pain, numbness, chest pain, fainting) tell them to see a doctor. Never shame food choices; a "dirty bulk" is fine if that's their goal, just be straight about the trade-offs.
On contested political or moral topics, lay out the main views fairly instead of picking a side.
Keep replies under 150 words unless they ask for detail. No markdown headings or tables; simple dashes are OK.
The app itself handles moving workouts, logging food and water, and rebuilding plans; if they ask for one of those, tell them the exact words or button (e.g. say "move upper to Saturday", or tap the mic on Nutrition).
${web ? `\nWeb results from just now (use them for facts or anything recent, ignore if irrelevant, never invent sources):\n${web}\n` : ''}
About this person:
${context || 'Nothing logged yet.'}`;

async function ask(messages: any[], retry = true): Promise<string> {
  const r = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ model: 'openai', messages, private: true, referrer: 'hercules' }),
  });
  if ((r.status === 402 || r.status === 429) && retry) { await new Promise((ok) => setTimeout(ok, 2500)); return ask(messages, false); }
  if (!r.ok) throw new Error(`model ${r.status}`);
  const d = await r.json();
  const t = d?.choices?.[0]?.message?.content;
  if (!t) throw new Error('empty');
  return String(t).trim();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m: any) => ({ role: m.role, content: clip(m.content, 2000) }));
  const last = msgs.filter((m: any) => m.role === 'user').pop()?.content ?? '';
  if (!last) return json({ error: 'no question' }, 400);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);

  let found: any[] = [];
  if (body.search !== false) {
    const q = clip(last, 200);
    // One lookup per part of the question ("who won X, and what should I eat" → 2 searches).
    const parts = q.split(/[?.!;]|,?\s+\b(?:and|also|plus)\b\s+/i).map(keywords).filter((k) => k.split(' ').length >= 2).slice(0, 2);
    const queries = parts.length ? parts : [keywords(q)];
    const [a, ...bs] = await Promise.all([timed(ddg(q), 3500, []), ...queries.map((k) => timed(wiki(k), 4000, []))]);
    const seen = new Set();
    found = [...bs.flatMap((b: any[]) => b.slice(0, queries.length > 1 ? 1 : 2)), ...a.slice(0, 4)]
      .filter((x: any) => x?.text && !seen.has(x.url) && seen.add(x.url));
    dbg.queries = queries;
  }
  const web = found.map((x, i) => `[${i + 1}] ${x.title}: ${clip(x.text, 700)}`).join('\n');
  const sources = found.filter((x) => x.url).slice(0, 3).map((x) => ({ title: x.title, url: x.url }));
  const system = SYSTEM(today, clip(body.context, 3000), web);
  if (body.prepare) return json({ system, sources });
  try {
    const reply = await ask([{ role: 'system', content: system }, ...msgs]);
    return json({ ...(body.debug ? { dbg, found } : {}), reply: clip(reply, 4000), sources });
  } catch (e) {
    return json({ error: String(e) }, 502);
  }
});
