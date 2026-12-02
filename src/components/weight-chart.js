/**
 * Weight progress chart: daily weigh-ins (dots), smoothed trend (line),
 * the goal's healthy pace (shaded lane) and where you're heading (dashed).
 * x is real calendar time, so gaps between weigh-ins show as gaps.
 */
import { svg } from './dom.js';

const DAY = 864e5;
const t = (d) => Date.parse(`${d}T12:00:00`);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * @param {{wp: object, today: string, conv: (kg:number)=>number, unit: string, height?: number, weeksBack?: number, weeksAhead?: number, color?: string, compact?: boolean}} p
 */
export function WeightChart({ wp, today, conv, unit, height = 150, weeksBack = 8, weeksAhead = 4, color = '#30d158', compact = false }) {
  const W = 320, H = height, top = compact ? 6 : 14, bottom = compact ? 6 : 20, left = 2, right = compact ? 2 : 34;
  const t1 = t(today) + weeksAhead * 7 * DAY;
  const first = t(wp.series[0].date);
  const t0 = Math.max(first, t(today) - weeksBack * 7 * DAY);
  const pts = wp.series.filter((p) => t(p.date) >= t0);
  const anchor = pts[0] ?? wp.series.at(-1);
  const aT = t(anchor.date);
  // Goal lane starts where the trend was at the left edge and widens by the goal's pace.
  const lane = (time, rate) => conv(anchor.trend + rate * ((time - aT) / (7 * DAY)));
  const proj = (time) => conv(wp.trend + (wp.rateKg ?? (wp.pace.loKg + wp.pace.hiKg) / 2) * ((time - t(today)) / (7 * DAY)));
  // Compact: scale to the trend only so the slope reads at a glance.
  const vals = compact ? [...pts.map((p) => conv(p.trend)), proj(t1)] : [...pts.map((p) => conv(p.kg)), ...pts.map((p) => conv(p.trend)), lane(t1, wp.pace.loKg), lane(t1, wp.pace.hiKg), proj(t1), lane(aT, 0)];
  let min = Math.min(...vals), max = Math.max(...vals);
  const span = Math.max(max - min, conv(compact ? 0.6 : 1.5));
  const mid = (min + max) / 2; const k = compact ? 0.55 : 0.6; min = mid - span * k; max = mid + span * k;
  const X = (time) => left + ((time - t0) / Math.max(1, t1 - t0)) * (W - left - right);
  const Y = (v) => top + (1 - (v - min) / (max - min)) * (H - top - bottom);
  const tNow = t(today);
  let o = '';
  // lane
  o += `<path d="M${X(aT)} ${Y(lane(aT, wp.pace.hiKg))} L${X(t1)} ${Y(lane(t1, wp.pace.hiKg))} L${X(t1)} ${Y(lane(t1, wp.pace.loKg))} L${X(aT)} ${Y(lane(aT, wp.pace.loKg))} Z" fill="${color}" fill-opacity=".14"/>`;
  o += `<path d="M${X(aT)} ${Y(lane(aT, wp.pace.hiKg))} L${X(t1)} ${Y(lane(t1, wp.pace.hiKg))} M${X(aT)} ${Y(lane(aT, wp.pace.loKg))} L${X(t1)} ${Y(lane(t1, wp.pace.loKg))}" stroke="${color}" stroke-opacity=".45" stroke-width="1" stroke-dasharray="2 3" fill="none"/>`;
  // today marker
  o += `<line x1="${X(tNow)}" x2="${X(tNow)}" y1="${top}" y2="${H - bottom}" stroke="var(--c-separator)" stroke-width="1"/>`;
  // raw readings
  if (!compact) for (const p of pts) o += `<circle cx="${X(t(p.date)).toFixed(1)}" cy="${Y(conv(p.kg)).toFixed(1)}" r="2.2" fill="var(--c-text-3)"/>`;
  // trend
  if (pts.length > 1) o += `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${X(t(p.date)).toFixed(1)} ${Y(conv(p.trend)).toFixed(1)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="${compact ? 2 : 2.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
  // projection
  const lastT = t(wp.latestDate);
  o += `<path d="M${X(lastT)} ${Y(conv(wp.trend))} L${X(t1)} ${Y(proj(t1))}" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-dasharray="4 4" fill="none"/>`;
  o += `<circle cx="${X(lastT)}" cy="${Y(conv(wp.trend))}" r="${compact ? 3.5 : 4.5}" fill="#fff" stroke="var(--c-bg)" stroke-width="2"/>`;
  if (!compact) {
    const f = (v) => (Math.round(v * 10) / 10).toString();
    o += `<text class="chart__label" x="${W}" y="${Y(proj(t1)) + 4}" text-anchor="end">${esc(f(proj(t1)))}</text>`;
    o += `<text class="chart__label" x="${X(t0)}" y="${H - 4}" text-anchor="start">${esc(new Date(t0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</text>`;
    o += `<text class="chart__label chart__label--today" x="${X(tNow)}" y="${H - 4}" text-anchor="middle">Today</text>`;
    o += `<text class="chart__label" x="${X(t1) - 2}" y="${H - 4}" text-anchor="end">+${weeksAhead} wk</text>`;
  }
  return svg(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend in ${esc(unit)} with goal pace">${o}</svg>`);
}
