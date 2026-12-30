/**
 * Update visibility: after an update installs, the Dynamic Island announces
 * the new version and "What's New" lists the changes. Settings → About shows
 * the running version and lets you check for updates.
 */
import { h } from '../../components/dom.js';
import { island } from '../../components/island.js';
import { openSheet } from '../../components/overlays.js';
import { Button } from '../../components/primitives.js';
import * as repo from '../storage/repository.js';
import { APP_VERSION } from '../../app/version.js';

export const CHANGELOG = [
  { version: '0.13.0', items: [
    'Snap it: take a picture of your plate and Hercules finds the food: fried chicken, greens, mac and cheese, catfish, grits and 550+ more dishes. Tap the camera on Nutrition, Add Food or in “What did you eat?”',
    'It runs on your phone: your photo never leaves it, it’s free with no limits, and it works offline after a one-time 68 MB download (best on Wi-Fi)',
    'Guessed wrong? Tap the name for its next best guesses. Other foods it spots show up as one-tap “Also on the plate?” chips',
    '450,000+ more foods: every packaged and store brand in USDA’s label database (Kroger, Great Value, Meijer, Little Debbie, Andy Capp’s…), verified and searchable right in Add Food',
    'Barcodes find more products, now from USDA’s label data first, with the real package photo',
  ] },
  { version: '0.12.6', items: [
    'See how your bulk is going: your weight trend (smoothed, so one salty dinner doesn’t scare you), how fast you’re gaining each week, the healthy lane for your goal, and where you’ll be in 4 weeks',
    'Too slow or too fast? Hercules tells you, and about how many calories a day to add or cut. Cratos knows it too, so just ask “how’s my bulk going?”',
    'Weigh in from Home in one tap: it starts at your last weight, so it’s usually just + or −',
    'Ask Cratos looks and works like Messages: solid background, the input bar stays on the bottom (and above the keyboard), and it opens on your newest message',
  ] },
  { version: '0.12.5', items: [
    'Home cooking: 65 soul food & Southern dishes by the names you use: fried potatoes & onions, greens, fried catfish and whiting, smothered chicken, mac and cheese, candied yams, cornbread, black-eyed peas, neck bones, chitlins, oxtails, grits, biscuits and gravy, sweet potato pie, banana pudding, sweet tea, Kool-Aid, plus Indiana’s pork tenderloin sandwich and sugar cream pie',
    'Tell Hercules what you cook at home and your dishes show up one tap away for each meal, with real photos and real portions (1 thigh, 1 fillet, 1 cup of greens)',
    'Say it the way you’d say it: “fried catfish, greens and cornbread with a sweet tea” logs all four',
  ] },
  { version: '0.12.4', items: [
    '5,000+ more foods and dishes from USDA’s survey of what people actually eat: pupusas, pasteles, tamales, biryani, pho, fufu, jambalaya, curries, dumplings, plantains and many more, with real portions like “1 pupusa”',
    'Search understands what you call it: tostones, mofongo, arroz con pollo, rice and beans, fried rice, lumpia, shawarma, and Spanish words like pollo, pernil or habichuelas',
  ] },
  { version: '0.12.3', items: [
    'Barcode scanning works on iPhone now: the camera opens right away and reads barcodes and QR codes by itself. Not in the database? Add it once from the label and it scans instantly after',
    'Brand search is back and faster (it was timing out): chips, drinks, snacks, every flavor and size',
    'Drinks by flavor: Calypso (each flavor with its own label), Gatorade, Powerade, Prime and Celsius. Search any drink or flavor, plus every brand right under it',
    'Build a Sandwich: pick bread, meats, cheese, veggies and spreads, see calories live, save it for one tap',
    'Saying or typing what you ate understands way more: brands, flavors, fast food and messy sentences',
  ] },
  { version: '0.12.2', items: [
    'Swipe the week bar on Cratos to scroll through the next 12 weeks, like Calendar. Tap any session in any week to move it there, or a rest day to add one',
    'Fixed: tapping a day that already passed used to quietly change next week instead. Now past days just tell you, and on Sundays Cratos opens on next week',
  ] },
  { version: '0.12.1', items: [
    'Plan up to 12 weeks ahead: flip through weeks on Cratos, then move, skip or add sessions in any of them. Reminders and Add to Calendar follow every change',
    'Tell Cratos “skip legs in 3 weeks” or “move upper to Dec 18 at 7pm”',
    'Security: names and text can’t carry code, links can’t run scripts, a strict content policy blocks injected code, the server tables are locked down, and Cratos never reveals its setup or anything that looks like a key',
  ] },
  { version: '0.12.0', items: [
    'Scheduling fixed: move a workout and it stays moved. Pick this week, next week or every week, get suggested times that fit your day, Put It Back, Skip, or add a session on a rest day. Reminders follow exactly',
    'Tell Cratos “move upper to Saturday at 10” or “push legs to 7pm” and it’s done',
    'Cratos is a real AI now: ask it anything and get a genuine answer that knows your plan, food and progress, with live facts from the web. Free, no account',
    'Progress photos: snap your arms, chest, legs and ask Cratos how to bring them up. Photos stay on your phone',
    'Goals: Bulk, Dirty Bulk, Recomp and Cut. Dirty Bulk Ideas like a drive-thru run, bananas & chips, or a bulk shake',
    'Snacks with real nutrition facts: chips, popcorn, nuts, cookies, ice cream, candy bars, jerky and more',
    'Real photos of foods and drinks so you can tell products apart at a glance',
    'Fuel nudges: if you’re behind on calories or protein, Cratos checks in with a food idea sized to the gap, more often if you miss a lot, and cheers when you hit it',
    'Voice: the mic now starts the moment you tap and sends when you stop talking. Cratos reads replies out loud on iPhone',
  ] },
  { version: '0.11.0', items: [
    'Drinks: Gatorade, Powerade, BODYARMOR, Prime, Liquid I.V., LMNT, Pedialyte, Electrolit, Celsius, Core Power, Premier, smoothies, coffee, soda and more, logged by the whole bottle in one tap',
    'Every drink shows its electrolytes (sodium, potassium, magnesium), caffeine and vitamins, and its fluid counts toward your water',
    'Add Your Own Drink straight from its label, and it’s one tap next time. Search finds drinks from Add Food too',
    'Progress: buttons now always do something you can see. No workouts yet? It tells you how to light up the map. Nothing in this range? One tap jumps to your last workout',
  ] },
  { version: '0.10.0', items: [
    'For You: food ideas sized to your body weight and what’s left today: your go-to foods, protein, easy calories (PB&J!), quick sugar before a workout. Tap any food for its full nutrition facts',
    'Water keeps the time of every drink. See today’s timeline, delete mistakes, or log one you forgot at the time you drank it',
    'Tapped twice by accident? Hercules asks before logging the same water again',
    'Sleep: “Fell asleep” and “Woke up” are filled in for you, from Apple Health if you set up the Hercules Sleep shortcut, otherwise estimated from your schedule and when you last used the app',
    'Notifications drop to the top of the screen while a sheet is open, so they never cover buttons',
  ] },
  { version: '0.9.0', items: [
    'Rest timers and reminders now reach you with the app closed or your phone locked (turn on with one tap when asked)',
    '376 exercises, up from 110: kettlebell, landmine, rings and TRX, sliders, plyometrics, Olympic lifts, strongman, boxing and mobility',
    'Smarter Cratos plans: uses your focus areas, adds power work for Athletic and finishers for Lean, and never repeats an exercise in the same week',
    'Main lifts stay put for 4 weeks so you can progress; accessories rotate every week',
    'New Workouts page: 12 ready-made workouts built from your gear, any length from 20 to 75 minutes, with Shuffle',
  ] },
  { version: '0.8.3', items: [
    'Swipe between tabs like iOS: the next page slides in with your finger, already loaded',
    'Tapping a tab is instant; page transitions are faster',
    'New Apple-style notifications: quick confirmations pop up in the middle, anything with Undo sits just above the tab bar',
    'Removed the glass lensing effect that slowed pages down',
  ] },
  { version: '0.8.1', items: [
    'Liquid Glass press: buttons swell into a glass lens, bend light at the rim, and a highlight follows your finger',
    'Move any workout: pick a new day and time, this week or every week. Moving onto a booked day swaps the two',
    'Skip a session this week, with Undo. Cratos keeps your moves when he re-plans',
    'Warns (never blocks) if a new time overlaps work or school',
  ] },
  { version: '0.8.0', items: [
    'Real Liquid Glass: clear glass with light catching the edges and corners (true refraction where the browser supports it); the touch bubble is gone',
    'Smooth iOS page transitions, and swipe left/right to move between tabs',
    'Diet-only mode: bulk, cut or maintain with meal times, no workouts required',
    'Equipment is just your equipment; every exercise now shows the equipment it needs',
    'Settings reorganized: Schedule & Alarms (schedule, phone alarms, calendar), Notifications, Personalization, Widgets',
    'Water goal moved into Nutrition Targets',
  ] },
  { version: '0.7.0', items: [
    'Say what you ate: tap the mic, say “two eggs and a banana”, log it all in one tap',
    'One-tap “same as yesterday”, your usual foods, and suggestions to fill your remaining protein',
    'Daily water goal now calculated from your body weight (more on training days)',
    'Talk to Cratos by voice; he answers out loud in a deep voice (or male/female in Personalization)',
    'Real iPhone alarms via Shortcuts, and Home + Lock Screen widgets via Scriptable',
    '187 pieces of equipment, smart home gyms (Tonal, Bowflex…), and add your own',
    'iOS-style notification banners, swipe from the left edge to go back',
    'Coach renamed Cratos (Latin spelling); header overlap fixed',
  ] },
  { version: '0.6.0', items: [
    'Nutrition: 7,283 USDA-verified foods, brand search (Open Food Facts), barcode lookup, meals, macros and personalized targets',
    'Saved meals, custom foods, recent & frequent foods, weekly summaries',
    'Cratos is buttons-first: guided setup, weekly plan, start workouts in one tap',
    'Full gear catalog (78 items) and 110 exercises',
    'Recovery check-ins: sleep, soreness, energy, readiness',
    'Week-over-week comparisons in Progress',
    'Liquid Glass touch effects on iPhone, Material design on Android',
    'Cratos setup now asks your goal and body stats, so calorie and protein targets work right away',
    'Every screen redesigned to fit on one screen, Apple-style',
  ] },
  { version: '0.5.0', items: ['Real human anatomy model from BodyParts3D scan data'] },
  { version: '0.4.1', items: ['Fixed taps being ignored on iPhone', 'Updates now load cleanly'] },
];

export function openWhatsNew() {
  const entry = CHANGELOG.find((c) => c.version === APP_VERSION) ?? CHANGELOG[0];
  const sheet = openSheet({
    title: `What’s New in ${entry.version}`,
    content: h('div', { class: 'stack' },
      h('div', { class: 'list' }, entry.items.map((t) => h('div', { class: 'list-row' }, h('div', { class: 'list-row__main t-subhead' }, t)))),
      Button({ label: 'Continue', variant: 'primary', block: true, onClick: () => sheet.close() })),
  });
}

export async function announceUpdate() {
  const s = await repo.getSettings();
  if (s.lastSeenVersion === APP_VERSION) return;
  const firstRun = !s.lastSeenVersion && !(await repo.list('hydrationLogs')).length && !(await repo.list('workouts')).length;
  await repo.updateSettings({ lastSeenVersion: APP_VERSION });
  if (firstRun) return;
  island.flash({ icon: 'download', title: `Updated to ${APP_VERSION}`, subtitle: 'Tap to see what’s new', actionLabel: 'View', onAction: openWhatsNew, duration: 7000 });
}

/** Live "updating" indicator while a new version downloads. */
export function watchForUpdates(reg) {
  reg.addEventListener('updatefound', () => {
    if (!navigator.serviceWorker.controller) return;
    island.flash({ icon: 'download', title: 'Downloading update', subtitle: 'Hercules will refresh in a moment', duration: 5000 });
  });
}
