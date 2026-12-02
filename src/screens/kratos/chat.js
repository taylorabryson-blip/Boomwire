/** Ask Cratos — chat with the coach (secondary to the button-driven dashboard). */
import { h } from '../../components/dom.js';
import { icon } from '../../components/icons.js';
import { kratosAvatar } from '../../components/brand.js';
import { NavHeader, IconButton } from '../../components/primitives.js';
import { haptic } from '../../components/haptics.js';
import * as repo from '../../services/storage/repository.js';
import { listMessages, sendToKratos, sendPhotoToKratos, ensureGreeting, getPlan } from '../../services/coach.js';
import { pickPhoto } from './photo-sheet.js';
import { PlanCard } from './plan-card.js';
import { listen, speak, stopSpeaking, voicePrefs, unlockSpeech, listenErrorText } from '../../services/voice.js';
import { toast } from '../../components/overlays.js';

const SUGGESTIONS = [
  'What’s today?',
  'Am I eating enough?',
  'What should I eat tonight?',
  'How do I grow my arms?',
  'I don’t feel like it',
  'Best snacks for my goal?',
  'Rebuild my plan',
];

export async function mount(root) {
  // Messages-style layout: solid background, header on top, the conversation
  // scrolls in between, and the input bar sits on the bottom edge (above the
  // keyboard when it's open). Opens on the newest message.
  root.classList.add('screen--chat');
  document.body.classList.add('chat-open');
  await ensureGreeting();
  const chat = h('div', { class: 'chat' });
  const scroller = h('div', { class: 'chat-scroll' }, chat);
  root.append(NavHeader({ title: 'Ask Cratos', back: { href: '#/kratos', label: 'Cratos' } }), scroller);

  const input = h('textarea', { rows: 1, placeholder: 'Ask Cratos anything…', enterkeyhint: 'send', 'aria-label': 'Message Cratos' });
  const send = h('button', { class: 'composer__send', type: 'button', 'aria-label': 'Send', disabled: true }, icon('send', 18));
  const chips = h('div', { class: 'chips chips--scroll' }, SUGGESTIONS.map((t) => h('button', { class: 'chip', type: 'button', onClick: () => submit(t) }, t)));
  const mic = h('button', { class: 'composer__mic', type: 'button', 'aria-label': 'Talk to Cratos' }, icon('mic', 20));
  const cam = h('button', { class: 'composer__mic composer__cam', type: 'button', 'aria-label': 'Send a progress photo', onClick: () => { haptic(); unlockSpeech(); pickPhoto((p) => submit(p.text, { photo: p })); } }, icon('camera', 20));
  const composer = h('div', { class: 'composer' }, h('div', { class: 'composer__inner' }, chips, h('div', { class: 'composer__bar' }, cam, mic, input, send)));
  root.append(composer);
  // Keyboard: fit the screen to what's visible so the bar rides on top of it.
  const vv = window.visualViewport;
  const fit = () => { if (!vv) return; root.style.height = `${vv.height}px`; root.style.transform = `translateY(${vv.offsetTop}px)`; if (nearBottom) scrollDown(false); };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  let nearBottom = true;
  scroller.addEventListener('scroll', () => { nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; }, { passive: true });
  input.addEventListener('focus', () => setTimeout(() => scrollDown(true), 300));

  const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(120, input.scrollHeight)}px`; send.disabled = !input.value.trim(); };
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(input.value); } });
  send.addEventListener('click', () => { unlockSpeech(); submit(input.value); });

  // Voice: tap the mic, talk, it sends itself. Replies are read back in your chosen voice.
  let rec = null;
  const stopRec = () => { rec?.stop(); rec = null; mic.classList.remove('is-listening'); input.placeholder = 'Ask Cratos anything…'; };
  mic.addEventListener('click', () => {
    if (rec) { stopRec(); return; }
    haptic();
    rec = listen({
      onPartial: (t) => { input.value = t; grow(); },
      onFinal: (t) => { stopRec(); submit(t, { spoken: true }); },
      onError: (code) => { stopRec(); const m = listenErrorText(code); if (m) toast(m.title, { iconName: 'mic', subtitle: m.subtitle }); },
      onEnd: () => { if (rec) stopRec(); },
    });
    if (!rec) { input.focus(); toast('Use the keyboard’s 🎤 key', { iconName: 'mic', subtitle: 'Voice input isn’t available in this browser.' }); return; }
    mic.classList.add('is-listening'); input.placeholder = 'Listening…';
  });

  let busy = false;
  async function submit(text, { spoken = false, photo = null } = {}) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; haptic();
    input.value = ''; grow();
    if (photo) chat.append(h('img', { class: 'msg-photo', src: photo.dataUrl, alt: 'Your photo' }));
    chat.append(h('div', { class: 'msg msg--user' }, text));
    const typing = h('div', { class: 'msg-row' }, kratosAvatar(28), h('div', { class: 'msg msg--kratos typing' }, h('i'), h('i'), h('i')));
    chat.append(typing);
    scrollDown();
    const [_] = await Promise.all([photo ? sendPhotoToKratos(photo) : sendToKratos(text), new Promise((r) => setTimeout(r, 650))]);
    typing.remove();
    await draw();
    haptic('success');
    busy = false;
    const prefs = voicePrefs(await repo.getSettings());
    if (prefs.replies === 'always' || (prefs.replies === 'voice' && spoken)) {
      const last = (await listMessages()).filter((m) => m.role !== 'user').pop();
      if (last) speak(last.text, prefs);
    }
  }

  const photoCache = new Map();
  const photoNode = (id) => {
    const img = h('img', { class: 'msg-photo', alt: 'Progress photo' });
    const set = (u) => { if (u) img.src = u; else img.remove(); };
    if (photoCache.has(id)) set(photoCache.get(id));
    else repo.get('progressPhotos', id).then((p) => { photoCache.set(id, p?.dataUrl ?? null); set(p?.dataUrl); }).catch(() => set(null));
    return img;
  };
  async function draw() {
    const [msgs, plan] = await Promise.all([listMessages(), getPlan()]);
    const lastPlanIdx = msgs.map((m) => m.card?.type).lastIndexOf('plan');
    let lastDate = null;
    const nodes = [];
    msgs.forEach((m, i) => {
      if (m.date !== lastDate) {
        lastDate = m.date;
        nodes.push(h('div', { class: 'msg-time' }, new Date(m.createdAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })));
      }
      if (m.role === 'user') {
        if (m.card?.type === 'photo') nodes.push(photoNode(m.card.photoId));
        nodes.push(h('div', { class: 'msg msg--user selectable' }, m.text));
      } else {
        nodes.push(h('div', { class: 'msg-row' }, kratosAvatar(28), h('div', { class: 'msg msg--kratos selectable' }, m.text)));
        if (m.card?.type === 'sources') nodes.push(h('div', { class: 'msg-sources' }, m.card.items.map((x) => h('a', { href: x.url, target: '_blank', rel: 'noopener' }, icon('link', 12), x.title))));
        if (m.card?.type === 'plan' && i === lastPlanIdx && plan) nodes.push(PlanCard(plan));
      }
    });
    chat.replaceChildren(...nodes);
    scrollDown(!first);
    first = false;
  }
  let first = true;
  function scrollDown(smooth = true) {
    requestAnimationFrame(() => { scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); nearBottom = true; });
  }
  // Photos load after layout; keep the newest message in view as they do.
  chat.addEventListener('load', () => { if (nearBottom) scrollDown(false); }, true);

  await draw();
  fit();
  const off = repo.onChange(({ store }) => { if (store === 'coach' && !busy) draw(); });
  return () => { off(); stopRec(); stopSpeaking(); vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); document.body.classList.remove('chat-open'); };
}
