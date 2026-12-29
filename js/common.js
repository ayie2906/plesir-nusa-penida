export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const idr = (n) => `IDR ${Math.round(n).toLocaleString('en-US')}`;
export const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const hours = (min) => { const h = Math.round(min / 30) / 2; return `${h} hour${h === 1 ? '' : 's'}`; };
// Stock photos of drivers are marked as samples until the admin uploads the real ones.
export const isSample = (url) => String(url).startsWith('https://images.unsplash.com/');
export function photo(url, w, h, faces) {
  if (!url) return '/plesir-nusa-penida/img/no-photo.svg';
  return url.startsWith('https://images.unsplash.com/') && !url.includes('?') ? `${url}?auto=format&fit=crop&q=70&w=${w}${h ? `&h=${h}` : ''}${faces ? '&crop=faces' : ''}` : url;
}
export async function api(path, body, method = body ? 'POST' : 'GET') {
  let r;
  try {
    r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something broke. Try again.'), { field: data.field, status: r.status });
  return data;
}

// The visitor's choices survive page changes and reloads in this tab.
const KEY = 'plesir-plan';
export const loadPlan = () => { try { return { adults: 2, children: 0, stops: [], extras: [], ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch { return { adults: 2, children: 0, stops: [], extras: [] }; } };
export const savePlan = (p) => { try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };
export const clearPlan = () => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

export function steppers(root, onChange = () => {}) {
  $$('.stepper', root).forEach((s) => {
    const i = $('input', s);
    const set = (v) => { i.value = Math.min(+i.max, Math.max(+i.min, Math.round(v) || 0)); onChange(); };
    $$('button', s).forEach((b, k) => b.addEventListener('click', () => set(+i.value + (k ? 1 : -1))));
    i.addEventListener('change', () => set(+i.value));
  });
}

export function footer(cat) {
  const s = cat.settings;
  const links = [];
  if (s.whatsapp) links.push(`<li><a href="https://wa.me/${esc(s.whatsapp)}">WhatsApp</a></li>`);
  if (s.contact_email) links.push(`<li><a href="mailto:${esc(s.contact_email)}">${esc(s.contact_email)}</a></li>`);
  if (s.address) links.push(`<li>${esc(s.address)}</li>`);
  const credits = [...new Set(['Nattu Adnan / Unsplash', ...[...cat.destinations, ...cat.cars, ...cat.drivers].map((x) => x.image_credit).filter(Boolean)])];
  $('.bottom .wrap').innerHTML = `<img src="/plesir-nusa-penida/img/logo-on-dark.svg" alt="${esc(s.business_name)}" width="212" height="78"><ul>${links.join('')}<li><a href="/plesir-nusa-penida/plan">Plan your day</a></li></ul><p class="credits">Some photos are illustrative and may not show the exact place or car.${cat.drivers.some((d) => isSample(d.image)) ? ' Driver photos are samples, not our drivers.' : ''} Photos: ${esc(credits.join(', '))}.</p>`;
}
