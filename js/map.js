// A drawn map of Nusa Penida. Pins use real coordinates; the coastline is simplified.
import { HARBOUR, routeOrder } from './pricing.js?v=my82a5rx';
import { esc } from './common.js?v=my82a5rx';

const COAST = [[115.4835, -8.6815], [115.5055, -8.6745], [115.5165, -8.6705], [115.5341, -8.6732], [115.5486, -8.667], [115.5737, -8.672], [115.5882, -8.6956], [115.599, -8.7193], [115.617, -8.7395], [115.6215, -8.757], [115.6262, -8.7725], [115.6195, -8.782], [115.6062, -8.7885], [115.5882, -8.8068], [115.5702, -8.8045], [115.5555, -8.799], [115.537, -8.7905], [115.5195, -8.7835], [115.507, -8.778], [115.4948, -8.7738], [115.4855, -8.763], [115.476, -8.7565], [115.4705, -8.7515], [115.4655, -8.746], [115.456, -8.7405], [115.4475, -8.7355], [115.4482, -8.727], [115.4555, -8.7185], [115.459, -8.707], [115.468, -8.694]];
const W = 440; const H = 372;
const X = (lng) => 26 + (lng - 115.4475) * 2170;
const Y = (lat) => 28 + (-8.667 - lat) * 2230;

const land = (() => {
  const p = COAST.map(([a, b]) => [X(a), Y(b)]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const f = (q) => q.map((n) => n.toFixed(1)).join(' ');
  let d = `M${f(mid(p.at(-1), p[0]))}`;
  p.forEach((q, i) => { d += `Q${f(q)} ${f(mid(q, p[(i + 1) % p.length]))}`; });
  return `${d}Z`;
})();

// Push pins apart so neighbours like Diamond Beach and Atuh Beach can both be tapped.
function place(stops, gap) {
  const pts = stops.filter((s) => s.lat && s.lng).map((s) => ({ s, x: X(s.lng), y: Y(s.lat) }));
  const home = { x: X(HARBOUR.lng), y: Y(HARBOUR.lat), fixed: true };
  const all = [...pts, home];
  for (let n = 0; n < 80; n++) {
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i]; const b = all[j];
        const dx = b.x - a.x || 0.1; const dy = b.y - a.y || 0.1;
        const d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        const k = (gap - d) / d / 2;
        if (!a.fixed) { a.x -= dx * k; a.y -= dy * k; }
        if (!b.fixed) { b.x += dx * k; b.y += dy * k; }
      }
    }
    pts.forEach((p) => { p.x = Math.min(W - 16, Math.max(16, p.x)); p.y = Math.min(H - 16, Math.max(16, p.y)); });
  }
  return { pts, home };
}

export function drawMap(svg, { stops, chosen = [], onToggle, title = 'Map of Nusa Penida' }) {
  const { pts, home } = place(stops, onToggle ? 31 : 27);
  const order = routeOrder(stops.filter((s) => chosen.includes(s.id))).filter((s) => s.lat && s.lng);
  const at = (id) => pts.find((p) => p.s.id === id);
  const path = [home, ...order.map((s) => at(s.id)), home];
  let d = '';
  if (order.length) {
    d = `M${home.x} ${home.y}`;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]; const b = path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const bend = Math.min(26, len * 0.16);
      const mx = (a.x + b.x) / 2 - ((b.y - a.y) / (len || 1)) * bend;
      const my = (a.y + b.y) / 2 + ((b.x - a.x) / (len || 1)) * bend;
      d += `Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
  }
  const focused = document.activeElement?.closest?.('[data-id]')?.dataset.id;
  const hadFocus = svg.contains(document.activeElement);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', onToggle ? 'group' : 'img');
  svg.setAttribute('aria-label', order.length ? `${title}. Route: harbour, ${order.map((s) => s.name).join(', ')}` : title);
  svg.innerHTML = `<path class="land" d="${land}"/><path class="route" d="${d}"/>
    <circle class="harbour" cx="${home.x}" cy="${home.y}" r="8"/>
    <text x="${home.x}" y="${home.y - 14}" ${onToggle ? '' : 'style="display:none"'}>Harbour</text>${pts.map((p) => {
    const n = order.findIndex((s) => s.id === p.s.id) + 1;
    if (!n && !onToggle) return '';
    return `<g class="${n ? 'on' : ''}" data-id="${p.s.id}" ${onToggle ? `role="button" tabindex="0" aria-pressed="${!!n}" aria-label="${esc(p.s.name)}"` : ''}>${onToggle ? `<circle cx="${p.x}" cy="${p.y}" r="17" fill="transparent"/>` : ''}<circle class="dot" cx="${p.x}" cy="${p.y}" r="${n ? 12 : 7}"/>${n ? `<text x="${p.x}" y="${p.y + 4.6}">${n}</text>` : ''}</g>`;
  }).join('')}<g class="tip" pointer-events="none"></g>`;
  if (!onToggle) return;
  const tip = svg.querySelector('.tip');
  const show = (id) => {
    const p = at(+id); if (!p) return;
    const w = p.s.name.length * 7.4 + 20;
    const x = Math.min(W - w - 4, Math.max(4, p.x - w / 2)); const y = p.y > 60 ? p.y - 45 : p.y + 20;
    tip.innerHTML = `<rect class="tag" x="${x}" y="${y}" width="${w}" height="26" rx="6"/><text class="tagt" x="${x + w / 2}" y="${y + 17.5}">${esc(p.s.name)}</text>`;
  };
  svg.querySelectorAll('[role=button]').forEach((g) => {
    g.addEventListener('mouseenter', () => show(g.dataset.id));
    g.addEventListener('focus', () => show(g.dataset.id));
    g.addEventListener('mouseleave', () => { tip.innerHTML = ''; });
    g.addEventListener('blur', () => { tip.innerHTML = ''; });
    g.addEventListener('click', () => onToggle(+g.dataset.id));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(+g.dataset.id); } });
  });
  if (hadFocus && focused) svg.querySelector(`[data-id="${focused}"]`)?.focus();
}
