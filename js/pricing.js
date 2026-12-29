// Shared by the server (which has the final say) and the browser (live estimate).
export const HARBOUR = { lat: -8.6745, lng: 115.5085 };

function km(a, b) {
  const x = (a.lng - b.lng) * 110;
  const y = (a.lat - b.lat) * 110.6;
  return Math.hypot(x, y);
}
// Island roads are narrow and winding: about 4 minutes per straight-line km.
const driveMin = (a, b) => (km(a, b) < 0.6 ? 10 : Math.round(km(a, b) * 4.2 + 5));

// Shortest sensible loop from the harbour: nearest neighbour, then 2-opt.
export function routeOrder(stops) {
  const placed = stops.filter((s) => s.lat && s.lng);
  const rest = [...placed];
  const out = [];
  let at = HARBOUR;
  while (rest.length) {
    rest.sort((a, b) => km(at, a) - km(at, b));
    at = rest.shift();
    out.push(at);
  }
  const len = (r) => {
    let d = 0;
    let p = HARBOUR;
    for (const s of r) { d += km(p, s); p = s; }
    return d + km(p, HARBOUR);
  };
  let best = out;
  for (let improved = true; improved;) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const t = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        if (len(t) < len(best) - 1e-6) { best = t; improved = true; }
      }
    }
  }
  return [...best, ...stops.filter((s) => !s.lat || !s.lng)];
}

export function dayMinutes(stops, extras = []) {
  const extraMin = extras.reduce((n, e) => n + (e.duration_min || 0), 0);
  if (!stops.length) return extraMin;
  let at = HARBOUR;
  let min = 0;
  for (const s of routeOrder(stops)) {
    min += (s.lat && s.lng ? driveMin(at, s) : 30) + (s.duration_min || 0);
    if (s.lat && s.lng) at = s;
  }
  return min + driveMin(at, HARBOUR) + extraMin;
}

const people = (a, c) => `${a} adult${a === 1 ? '' : 's'}${c ? `, ${c} child${c === 1 ? '' : 'ren'}` : ''}`;

export function quote({ car, driver, stops, extras, adults, children }) {
  const lines = [];
  if (car) lines.push({ kind: 'car', ref: car.id, label: car.name, detail: 'Private car with driver and fuel, per day', amount: car.price });
  if (driver && driver.fee) lines.push({ kind: 'driver', ref: driver.id, label: `Driver ${driver.name}`, detail: 'Driver fee, per day', amount: driver.fee });

  // Stops that share one entrance ticket are charged once, at the highest price in the group.
  const amountOf = (s) => s.price_adult * adults + s.price_child * children + s.price_group;
  const payer = new Map();
  for (const s of stops) {
    if (!s.ticket_group) continue;
    const now = payer.get(s.ticket_group);
    if (!now || amountOf(s) > amountOf(now)) payer.set(s.ticket_group, s);
  }
  for (const s of routeOrder(stops)) {
    const p = s.ticket_group ? payer.get(s.ticket_group) : s;
    const free = p !== s;
    lines.push({
      kind: 'stop', ref: s.id, label: s.name,
      detail: free ? `Same ticket as ${p.name}` : people(adults, children),
      amount: free ? 0 : amountOf(s),
    });
  }
  for (const e of extras) {
    lines.push({
      kind: 'extra', ref: e.id, label: e.name,
      detail: e.price_group && !e.price_adult ? 'Per booking' : people(adults, children),
      amount: e.price_adult * adults + e.price_child * children + e.price_group,
    });
  }
  return { lines, total: lines.reduce((n, l) => n + l.amount, 0) };
}
