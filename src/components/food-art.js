/**
 * Food & drink pictures: the REAL photo of the product or food (see
 * services/food-photos.js) in a rounded glass tile. While a photo loads, or
 * offline, a small drawing on a tinted tile stands in.
 */
import { h, scrub } from './dom.js';
import { knownPhoto, photoFor } from '../services/food-photos.js';

const NS = 'http://www.w3.org/2000/svg';
// Each art: hue (tile tint) and SVG body drawn in a 32×32 box. `a` = main color, `b` = light, `c` = dark.
const ART = {
  burger: ['#ff9f0a', '<path d="M5 14c0-5 5-8 11-8s11 3 11 8z" fill="a"/><circle cx="12" cy="10" r=".8" fill="b"/><circle cx="17" cy="9" r=".8" fill="b"/><circle cx="21" cy="11" r=".8" fill="b"/><rect x="4" y="15" width="24" height="3" rx="1.5" fill="#30d158"/><rect x="5" y="18" width="22" height="4" rx="2" fill="c"/><path d="M5 23h22c0 2-2 3-4 3H9c-2 0-4-1-4-3z" fill="a"/>'],
  fries: ['#ffd60a', '<path d="M10 6l2 10M14 4l1 12M18 5l-1 11M22 7l-2 9M12 5l1 11M20 6l-1 10" stroke="a" stroke-width="2.4" stroke-linecap="round"/><path d="M8 14h16l-2 14H10z" fill="#ff453a"/><path d="M12 18h8" stroke="b" stroke-width="1.5" stroke-linecap="round" opacity=".6"/>'],
  shake: ['#ff6ab4', '<path d="M18 3l-2 7" stroke="#ff453a" stroke-width="2" stroke-linecap="round"/><path d="M9 11c0-3 3-4 7-4s7 1 7 4z" fill="b"/><rect x="8" y="11" width="16" height="3" rx="1.5" fill="a"/><path d="M9 14h14l-2 14H11z" fill="a"/><path d="M11 18h10" stroke="b" stroke-width="1.5" opacity=".5"/>'],
  pizza: ['#ff9f0a', '<path d="M16 28L5 8c7-4 15-4 22 0z" fill="#ffd60a"/><path d="M5 8c7-4 15-4 22 0l-1.5 3c-6-3-13-3-19 0z" fill="c"/><circle cx="14" cy="13" r="2" fill="#ff453a"/><circle cx="19" cy="16" r="2" fill="#ff453a"/><circle cx="16" cy="21" r="1.6" fill="#ff453a"/>'],
  chips: ['#ffd60a', '<path d="M7 5h18l-2 4 2 4-2 4 2 4-2 4 2 2H7l2-2-2-4 2-4-2-4 2-4-2-4z" fill="#ff453a"/><ellipse cx="16" cy="15" rx="5" ry="4" fill="a"/><path d="M13 15c2-1 4-1 6 0" stroke="c" stroke-width="1" fill="none"/>'],
  popcorn: ['#ffd60a', '<circle cx="11" cy="9" r="3.5" fill="b"/><circle cx="16" cy="7" r="3.5" fill="b"/><circle cx="21" cy="9" r="3.5" fill="b"/><circle cx="13" cy="12" r="3" fill="a"/><circle cx="19" cy="12" r="3" fill="a"/><path d="M8 12h16l-2 16H10z" fill="#ff453a"/><path d="M13 12l.5 16M19 12l-.5 16" stroke="b" stroke-width="2"/>'],
  cookie: ['#c08552', '<circle cx="16" cy="16" r="11" fill="a"/><circle cx="12" cy="12" r="1.6" fill="c"/><circle cx="19" cy="11" r="1.4" fill="c"/><circle cx="20" cy="18" r="1.7" fill="c"/><circle cx="13" cy="20" r="1.4" fill="c"/><circle cx="16" cy="15.5" r="1" fill="c"/>'],
  donut: ['#ff6ab4', '<circle cx="16" cy="16" r="11" fill="#e0a060"/><path d="M5.5 15c1-6 5.5-9 10.5-9s9.5 3 10.5 9c-1 1-2 0-3 1s-2 2-3 1-2-1-3 0-3 1-4 0-2-1-3 0-2 1-3 0-2-2-2-2z" fill="a"/><circle cx="16" cy="16" r="3.5" fill="none" stroke="#e0a060" stroke-width="0"/><circle cx="16" cy="16" r="3.2" fill="#1c1c1e"/><path d="M11 10l1.5 1M19 9l1 1.5M22 13l1.5-.5M10 14l-1 1" stroke="b" stroke-width="1.2" stroke-linecap="round"/>'],
  icecream: ['#ff6ab4', '<path d="M10 16l6 13 6-13z" fill="#e0a060"/><path d="M12 18l6 5M14 16l5 4M11 20l4 3" stroke="c" stroke-width=".8" opacity=".5"/><circle cx="16" cy="11" r="6" fill="a"/><circle cx="12" cy="14" r="3.5" fill="a"/><circle cx="20" cy="14" r="3.5" fill="a"/><circle cx="14" cy="9" r="1.4" fill="b" opacity=".7"/>'],
  candy: ['#bf5af2', '<rect x="4" y="11" width="24" height="10" rx="2.5" fill="#8b4513"/><rect x="9" y="11" width="14" height="10" fill="a"/><path d="M11 16h10" stroke="b" stroke-width="1.6" stroke-linecap="round"/>'],
  nuts: ['#c08552', '<ellipse cx="11" cy="17" rx="5" ry="7" transform="rotate(-25 11 17)" fill="a"/><ellipse cx="20" cy="15" rx="5" ry="7" transform="rotate(20 20 15)" fill="#e0a060"/><path d="M19 10c1 3 1 7 0 10M10 12c0 3 0 6 1 9" stroke="c" stroke-width="1" fill="none"/>'],
  banana: ['#ffd60a', '<path d="M6 10c2 9 9 15 19 13 1 0 2-1 1-2-9 1-15-4-17-12-.3-1-3-1-3 1z" fill="a"/><path d="M6 10l-1-3 2-.5.8 3" fill="c"/><path d="M9 13c3 5 8 8 14 8" stroke="b" stroke-width="1.2" fill="none" opacity=".6"/>'],
  apple: ['#ff453a', '<path d="M16 10c-3-3-10-2-10 5 0 6 4 12 7 12 1.5 0 2-1 3-1s1.5 1 3 1c3 0 7-6 7-12 0-7-7-8-10-5z" fill="a"/><path d="M16 10c0-3 1-5 3-6" stroke="#8b4513" stroke-width="1.6" stroke-linecap="round" fill="none"/><path d="M17 7c2-2 5-2 6 0-2 1-4 1-6 0z" fill="#30d158"/><ellipse cx="11" cy="15" rx="1.5" ry="3" fill="b" opacity=".4"/>'],
  berry: ['#ff453a', '<path d="M16 28c-6-4-10-9-10-14 0-3 3-5 6-5h8c3 0 6 2 6 5 0 5-4 10-10 14z" fill="a"/><path d="M10 9l6-4 6 4-6 2z" fill="#30d158"/><g fill="#ffd60a"><circle cx="12" cy="14" r=".7"/><circle cx="16" cy="13" r=".7"/><circle cx="20" cy="14" r=".7"/><circle cx="14" cy="18" r=".7"/><circle cx="18" cy="18" r=".7"/><circle cx="16" cy="22" r=".7"/></g>'],
  avocado: ['#30d158', '<path d="M16 4c-5 0-9 8-9 15a9 9 0 0018 0c0-7-4-15-9-15z" fill="#1e7a3a"/><path d="M16 6.5c-4 0-7 7-7 12.5a7 7 0 0014 0c0-5.5-3-12.5-7-12.5z" fill="#c8e68c"/><circle cx="16" cy="20" r="4" fill="#8b4513"/>'],
  egg: ['#ffd60a', '<path d="M16 4c-5 0-9 8-9 14a9 9 0 0018 0c0-6-4-14-9-14z" fill="#f2f2f7"/><circle cx="16" cy="19" r="4.5" fill="a"/>'],
  chicken: ['#ff9f0a', '<path d="M19 5c5 0 8 4 7 9-1 4-5 6-9 6l-4 4" fill="none"/><path d="M20 4c5 1 8 5 6 10-2 5-7 7-11 6-3-1-4-6-2-10 1-4 4-7 7-6z" fill="a"/><path d="M14 19l-5 5" stroke="#f2f2f7" stroke-width="3" stroke-linecap="round"/><circle cx="8" cy="25" r="2" fill="#f2f2f7"/><circle cx="6.5" cy="23" r="1.6" fill="#f2f2f7"/>'],
  fish: ['#64d2ff', '<path d="M4 16c4-6 12-8 18-4l5-4v16l-5-4c-6 4-14 2-18-4z" fill="#ff8a65"/><circle cx="9" cy="15" r="1.2" fill="#1c1c1e"/><path d="M13 12c1 2 1 6 0 8M17 12c1 2 1 6 0 8" stroke="b" stroke-width="1" opacity=".6"/>'],
  meat: ['#ff453a', '<path d="M6 13c0-5 6-8 12-7s9 5 8 10-6 9-12 8-8-6-8-11z" fill="#c0392b"/><path d="M9 14c0-3 4-5 8-5" stroke="b" stroke-width="1.6" fill="none" opacity=".7"/><circle cx="18" cy="17" r="3" fill="#f2d0c0"/>'],
  milk: ['#64d2ff', '<path d="M11 4h10v4l3 4v16H8V12l3-4z" fill="#f2f2f7"/><path d="M8 16h16v6H8z" fill="a"/><path d="M11 4h10v3H11z" fill="a"/>'],
  bottle: ['#64d2ff', '<rect x="13" y="3" width="6" height="3" rx="1" fill="c"/><path d="M13 6h6v3l2 3v15a2 2 0 01-2 2h-6a2 2 0 01-2-2V12l2-3z" fill="a" opacity=".85"/><rect x="11" y="15" width="10" height="6" fill="b"/>'],
  can: ['#30d158', '<rect x="10" y="4" width="12" height="24" rx="3" fill="a"/><rect x="10" y="4" width="12" height="3" rx="1.5" fill="c"/><rect x="10" y="25" width="12" height="3" rx="1.5" fill="c"/><path d="M13 12l3 6 3-6" stroke="b" stroke-width="2" fill="none" stroke-linejoin="round"/>'],
  coffee: ['#c08552', '<path d="M7 11h15v10a6 6 0 01-6 6h-3a6 6 0 01-6-6z" fill="#f2f2f7"/><path d="M22 13h2a3 3 0 010 6h-2" stroke="#f2f2f7" stroke-width="2" fill="none"/><ellipse cx="14.5" cy="11" rx="7.5" ry="2" fill="a"/><path d="M12 4c-1 2 1 3 0 5M17 4c-1 2 1 3 0 5" stroke="b" stroke-width="1.2" fill="none" opacity=".6"/>'],
  juice: ['#ff9f0a', '<path d="M9 7h14l-2 21H11z" fill="a" opacity=".9"/><path d="M9 7h14l-.4 4H9.4z" fill="b"/><circle cx="22" cy="7" r="4" fill="#ffd60a"/><path d="M22 3v8M18 7h8" stroke="#ff9f0a" stroke-width=".8"/>'],
  bread: ['#e0a060', '<path d="M6 13c0-5 4-7 10-7s10 2 10 7c0 2-2 2-2 3v10H8V16c0-1-2-1-2-3z" fill="a"/><path d="M9 14v11h14V14" fill="#f5deb3"/>'],
  sandwich: ['#e0a060', '<path d="M4 22L16 6l12 16z" fill="a"/><path d="M6 21h20" stroke="#bf5af2" stroke-width="2.4"/><path d="M7 19h18" stroke="#c08552" stroke-width="2.4"/><path d="M7 23h18v3H7z" fill="a"/>'],
  bowl: ['#f2f2f7', '<ellipse cx="16" cy="14" rx="11" ry="4" fill="b"/><circle cx="12" cy="13" r="1.5" fill="a"/><circle cx="17" cy="12" r="1.5" fill="a"/><circle cx="20" cy="14" r="1.2" fill="a"/><path d="M5 14h22c0 7-5 12-11 12S5 21 5 14z" fill="#5e5ce6"/>'],
  carrot: ['#ff9f0a', '<path d="M21 9L7 26c-1 1 0 2 1 1L25 13z" fill="a"/><path d="M21 9c-2-2-1-5 1-6 0 2 1 3 2 3 1-2 4-2 5 0-2 0-3 1-3 2 2 0 3 2 2 3-1-1-4-1-5 0z" fill="#30d158"/><path d="M13 18l2 1M10 22l2 1M17 14l2 1" stroke="c" stroke-width="1"/>'],
  broccoli: ['#30d158', '<path d="M14 18h4l1 9h-6z" fill="#8bc34a"/><circle cx="11" cy="13" r="5" fill="a"/><circle cx="21" cy="13" r="5" fill="a"/><circle cx="16" cy="9" r="5.5" fill="#28b14c"/><circle cx="16" cy="15" r="4" fill="#28b14c"/>'],
  cheese: ['#ffd60a', '<path d="M4 22l20-12 4 4v12H4z" fill="a"/><path d="M4 22l20-12 4 4H4z" fill="b"/><circle cx="12" cy="21" r="1.8" fill="c"/><circle cx="20" cy="22" r="1.4" fill="c"/><circle cx="24" cy="18" r="1.2" fill="c"/>'],
  bar: ['#c08552', '<rect x="4" y="11" width="24" height="10" rx="3" fill="a"/><g fill="b" opacity=".7"><circle cx="9" cy="14" r="1.2"/><circle cx="14" cy="17" r="1.4"/><circle cx="19" cy="14" r="1"/><circle cx="23" cy="18" r="1.3"/><circle cx="11" cy="18.5" r="1"/></g>'],
  burrito: ['#e0a060', '<rect x="5" y="10" width="22" height="12" rx="6" transform="rotate(-20 16 16)" fill="#f5deb3"/><path d="M22 8a6 6 0 016 8l-4 1z" fill="#30d158"/><path d="M23 10l3 5" stroke="#ff453a" stroke-width="2"/><path d="M8 20l14-5" stroke="a" stroke-width="1.2" opacity=".6"/>'],
  jar: ['#c08552', '<rect x="9" y="5" width="14" height="5" rx="1.5" fill="#ff453a"/><rect x="8" y="10" width="16" height="18" rx="3" fill="a"/><rect x="10" y="15" width="12" height="7" rx="1" fill="#f2f2f7"/>'],
  honey: ['#ffd60a', '<path d="M10 9h12v3c3 2 4 6 3 10-1 4-5 6-9 6s-8-2-9-6c-1-4 0-8 3-10z" fill="a"/><rect x="10" y="5" width="12" height="4" rx="1" fill="#c08552"/><path d="M8 18h16" stroke="b" stroke-width="2"/>'],
  potato: ['#c08552', '<ellipse cx="16" cy="17" rx="11" ry="8" fill="a"/><g fill="c"><circle cx="11" cy="15" r=".9"/><circle cx="18" cy="13" r=".9"/><circle cx="21" cy="19" r=".9"/><circle cx="14" cy="20" r=".9"/></g>'],
  beans: ['#ff453a', '<g fill="#8b2020"><ellipse cx="11" cy="13" rx="4" ry="2.6" transform="rotate(-20 11 13)"/><ellipse cx="20" cy="12" rx="4" ry="2.6" transform="rotate(15 20 12)"/><ellipse cx="15" cy="19" rx="4" ry="2.6"/><ellipse cx="22" cy="20" rx="4" ry="2.6" transform="rotate(-30 22 20)"/><ellipse cx="9" cy="21" rx="4" ry="2.6" transform="rotate(30 9 21)"/></g>'],
  yogurt: ['#64d2ff', '<path d="M7 11h18l-2 15a2 2 0 01-2 2H11a2 2 0 01-2-2z" fill="#f2f2f7"/><ellipse cx="16" cy="11" rx="9" ry="2.5" fill="a"/><path d="M10 17h12" stroke="a" stroke-width="2"/><circle cx="13" cy="10.5" r="1.2" fill="#5e5ce6"/><circle cx="17" cy="10" r="1.2" fill="#5e5ce6"/>'],
  plate: ['#5e5ce6', '<circle cx="16" cy="17" r="11" fill="#3a3a3c"/><circle cx="16" cy="17" r="8" fill="#48484a"/><path d="M6 4v8M8 4v8M10 4v8M6 12h4v14" stroke="b" stroke-width="1.4" stroke-linecap="round" fill="none"/><path d="M25 4c-2 2-2 6 0 8v14" stroke="b" stroke-width="1.6" stroke-linecap="round" fill="none"/>'],
};

// Name/category → art. First match wins (specific before general).
const RULES = [
  [/drive-?thru|burger|cheeseburger|whopper|big mac/, 'burger'], [/fries|french fried|hash brown/, 'fries'],
  [/shake|mcflurry|frosty|milkshake|blizzard/, 'shake'], [/pizza/, 'pizza'], [/burrito|taco|quesadilla|wrap/, 'burrito'],
  [/popcorn/, 'popcorn'], [/chip|crisps|doritos|cheetos|pringles|pretzel/, 'chips'], [/cookie|oreo|brownie/, 'cookie'],
  [/doughnut|donut|toaster pastr|pop-?tart|muffin|cake/, 'donut'], [/ice cream|frozen yogurt|gelato/, 'icecream'],
  [/snickers|reese|candy|candies|chocolate bar|gumm|jelly bean|fruit snack|m&m|skittles/, 'candy'],
  [/protein bar|granola bar|\bbar\b|bars,/, 'bar'], [/nut|almond|cashew|peanuts|trail mix|pistachio|walnut/, 'nuts'],
  [/peanut butter|nutella|jam|jelly|spread/, 'jar'], [/honey|syrup/, 'honey'], [/banana/, 'banana'],
  [/apple(?!sauce)|pear|peach/, 'apple'], [/strawberr|berr|cherr|grape/, 'berry'], [/avocado|guacamole/, 'avocado'],
  [/egg/, 'egg'], [/chicken|turkey|tender|wing|nugget/, 'chicken'], [/salmon|tuna|fish|shrimp|cod|tilapia/, 'fish'],
  [/beef|steak|pork|jerky|bacon|sausage|ham|lamb/, 'meat'], [/yogurt|cottage|skyr/, 'yogurt'], [/cheese|mozzarella|cheddar|cracker/, 'cheese'],
  [/coffee|espresso|latte|cappuccino|tea\b/, 'coffee'], [/energy|monster|red bull|bang|celsius|soda|cola|sprite|\bcans?\b/, 'can'],
  [/juice|lemonade|orange/, 'juice'], [/milk|whey|protein shake|protein powder|isolate/, 'milk'],
  [/water|gatorade|powerade|electrolyte|sports drink|smoothie|kombucha|drink|beverage|bottle/, 'bottle'],
  [/pb&j|sandwich|sub\b|toast/, 'sandwich'], [/bread|bagel|tortilla|bun|waffle|pancake/, 'bread'],
  [/rice|pasta|oat|cereal|quinoa|noodle|soup|bowl|lentil|chili|applesauce/, 'bowl'], [/bean|edamame|tofu/, 'beans'],
  [/carrot|hummus/, 'carrot'], [/broccoli|salad|spinach|lettuce|kale|vegetable|green/, 'broccoli'], [/potato/, 'potato'],
];

// Flavor color dot (so flavors of the same product look different at a glance).
const FLAVOR_COLORS = [
  [/ocean blue|cool blue|blue raspberry|blue|arctic|glacier freeze|ice pop/, '#2f80ff'], [/black cherry|cherry/, '#b0172f'],
  [/strawberry|fruit punch|punch|red|watermelon/, '#ff375f'], [/peach|orange|mango|tango|sunset/, '#ff9f0a'],
  [/grape|berry|meta moon/, '#8e44ff'], [/lemon[- ]?lime|lime|kiwi|cucumber|green|apple/, '#30d158'],
  [/original|lemon|light/, '#ffd60a'], [/guava|tropical|paradise/, '#ff6ab4'],
];
export function flavorColor(flavor) {
  const f = String(flavor ?? '').toLowerCase();
  return f ? FLAVOR_COLORS.find(([re]) => re.test(f))?.[1] ?? '#8e8e93' : null;
}

export function artFor(food) {
  const s = `${food?.name ?? ''} ${food?.usdaName ?? ''}`.toLowerCase();
  for (const [re, k] of RULES) if (re.test(s)) return k;
  if (food?.cat || food?.kind === 'drink') return 'bottle';
  return 'plate';
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
  return `rgb(${c.join(',')})`;
}

/** A tile with the food's picture. size in px (tile); the drawing fills ~70%. */
export function FoodArt(food, { size = 52, art, photo = true } = {}) {
  const key = art ?? artFor(food);
  const [hue, body] = ART[key] ?? ART.plate;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = body.replace(/="a"/g, `="${hue}"`).replace(/="b"/g, `="${shade(hue, 0.55)}"`).replace(/="c"/g, `="${shade(hue, -0.45)}"`);
  scrub(svg);
  const tile = h('span', { class: 'food-art', style: { '--art': hue, width: `${size}px`, height: `${size}px` } }, svg);
  const fc = flavorColor(food?.flavor);
  if (fc) tile.append(h('span', { class: 'food-art__flavor', style: { background: fc }, 'aria-hidden': 'true' }));
  if (photo === false || !food) return tile;
  const show = (url) => {
    if (!url) return;
    const img = h('img', { class: 'food-art__photo', alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('load', () => { tile.classList.add('food-art--photo'); svg.remove(); }, { once: true });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = url;
    tile.append(img);
  };
  const known = knownPhoto(food);
  if (known) show(known);
  else {
    // Look it up when the tile scrolls into view.
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); photoFor(food).then(show).catch(() => {}); }
    }, { rootMargin: '200px' }) : null;
    if (io) requestAnimationFrame(() => io.observe(tile)); else photoFor(food).then(show).catch(() => {});
  }
  return tile;
}
