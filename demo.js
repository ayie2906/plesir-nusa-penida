// Preview only: stands in for the server. Everything is kept in this browser, nothing is sent anywhere.
(() => {
  const BASE = '/plesir-nusa-penida';
  const KEY = 'plesir-preview';
  const real = window.fetch.bind(window);
  const libs = Promise.all([import(`${BASE}/js/schema.js`), import(`${BASE}/js/pricing.js`), real(`${BASE}/seed.json`).then((r) => r.json())]);
  let mem = null;
  const load = (seed) => { try { mem = JSON.parse(localStorage.getItem(KEY)) || mem; } catch { /* storage blocked */ } return mem || (mem = structuredClone(seed)); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* full or blocked: keep in memory */ } };
  const today = (n = 0) => new Date(Date.now() + 8 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const stop = (error, status = 400, field) => { throw { status, body: { error, field } }; };
  const NOTE = 'this is a preview, no email leaves your phone or computer.';

  async function handle(path, method, body) {
    const [{ LISTS, SETTINGS, publicRow }, { quote }, seed] = await libs;
    const s = load(seed);
    const L = s.lists;
    const find = (t, id) => L[t].find((x) => x.id === Number(id));
    const next = (rows) => Math.max(0, ...rows.map((x) => x.id)) + 1;
    const full = (r) => { const c = find('cars', r.car_id); const d = find('drivers', r.driver_id); return { ...r, car_name: c?.name || null, driver_name: d?.name || null, driver_phone: d?.phone || null }; };
    const avail = (date, except) => {
      const t = s.reservations.filter((r) => r.date === date && r.id !== except && ['pending', 'confirmed'].includes(r.status));
      return { fullCars: L.cars.filter((c) => t.filter((r) => r.car_id === c.id).length >= c.units).map((c) => c.id), busyDrivers: L.drivers.filter((d) => t.some((r) => r.driver_id === d.id) || String(d.days_off || '').split(/\s+/).includes(date)).map((d) => d.id) };
    };
    const mail = (r, kind) => {
      const subject = { received: 'We received your request', confirmed: 'Confirmed: your Nusa Penida trip', cancelled: 'Cancelled: your trip' }[kind];
      s.emails.unshift({ id: next(s.emails), reservation_id: r.id, code: r.code, recipient: r.email, subject: `${subject} (${r.code})`, status: 'preview', error: '', created_at: new Date().toISOString() });
      return { kind, status: 'preview', error: NOTE };
    };
    const [p, qs] = path.split('?');

    if (p === '/api/catalog') {
      const out = {};
      for (const t of Object.keys(LISTS)) out[t] = L[t].filter((x) => x.active).sort((a, b) => a.sort - b.sort || a.id - b.id).map(publicRow);
      out.trips = out.trips.map((t) => ({ ...t, destination_ids: t.destination_ids.filter((id) => out.destinations.some((d) => d.id === id)) })).filter((t) => t.destination_ids.length);
      out.settings = Object.fromEntries(Object.entries(SETTINGS).filter(([, d]) => d.public).map(([k]) => [k, s.settings[k]]));
      out.earliest = today(Number(s.settings.lead_days));
      return out;
    }
    if (p === '/api/availability') return avail(new URLSearchParams(qs).get('date'));
    if (p === '/api/reservations') {
      const b = body;
      if (!b.date || b.date < today(Number(s.settings.lead_days))) stop('Choose a date.', 400, 'date');
      if (!b.name?.trim()) stop('Enter your name.', 400, 'name');
      if (!/^\S+@\S+\.\S{2,}$/.test(b.email || '')) stop('Enter an email address we can reply to.', 400, 'email');
      if (String(b.phone).replace(/\D/g, '').length < 7) stop('Enter a phone or WhatsApp number with country code.', 400, 'phone');
      if (!b.pickup_time) stop('Choose a pickup time.', 400, 'pickup_time');
      if (!b.pickup_place?.trim()) stop('Tell us where to pick you up.', 400, 'pickup_place');
      if (!b.destinations?.length) stop('Choose at least one destination.', 400, 'destinations');
      const car = find('cars', b.car) || stop('Choose a car.', 400, 'car');
      if (b.adults + b.children > car.seats) stop(`${car.name} has ${car.seats} passenger seats. Choose a larger car.`, 400, 'car');
      const a = avail(b.date);
      if (a.fullCars.includes(car.id)) stop(`${car.name} is fully booked on this date. Choose another car or date.`, 409, 'car');
      const driver = b.driver ? find('drivers', b.driver) : null;
      if (driver && a.busyDrivers.includes(driver.id)) stop(`${driver.name} is not free on this date. Choose another driver or date.`, 409, 'driver');
      const { lines, total } = quote({ car, driver, stops: L.destinations.filter((d) => b.destinations.includes(d.id)), extras: L.extras.filter((x) => b.extras.includes(x.id)), adults: b.adults, children: b.children });
      const rnd = () => Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
      const now = new Date().toISOString();
      const r = { id: next(s.reservations), code: `PNP-${rnd()}`, token: rnd() + rnd(), status: s.settings.auto_confirm === '1' ? 'confirmed' : 'pending', date: b.date, pickup_time: b.pickup_time, pickup_place: b.pickup_place, adults: b.adults, children: b.children, name: b.name, email: b.email, phone: b.phone, notes: b.notes || '', car_id: car.id, driver_id: driver?.id ?? null, lines, total, adjustment: 0, adjustment_note: '', admin_notes: '', created_at: now, updated_at: now };
      s.reservations.push(r); mail(r, r.status === 'confirmed' ? 'confirmed' : 'received');
      return { token: r.token, code: r.code };
    }
    let m = p.match(/^\/api\/bookings\/(.+)$/);
    if (m) {
      const r = s.reservations.find((x) => x.token === m[1]) || stop('We could not find this booking. In the preview, a booking only opens in the browser that made it.', 404);
      return { ...full(r), driver_phone: r.status === 'confirmed' ? full(r).driver_phone : '', stop_ids: r.lines.filter((l) => l.kind === 'stop').map((l) => l.ref) };
    }

    if (p === '/admin/api/login') {
      if (String(body.email).trim().toLowerCase() !== 'admin' || body.password !== '123456') stop('Username or password is not right.', 401);
      s.in = true; return { email: 'admin' };
    }
    if (!s.in) stop('Log in to continue.', 401);
    if (p === '/admin/api/logout') { s.in = false; return {}; }
    if (p === '/admin/api/password') stop('The password cannot be changed in the preview.');
    if (p === '/admin/api/test-email') return { status: 'preview', error: NOTE };
    if (p === '/admin/api/emails') return s.emails;
    if (p === '/admin/api/state') {
      return { schema: LISTS, settingsSchema: SETTINGS, settings: s.settings, lists: Object.fromEntries(Object.entries(L).map(([k, v]) => [k, [...v].sort((a, b) => a.sort - b.sort || a.id - b.id)])), reservations: s.reservations.map(full).sort((a, b) => (b.date + b.pickup_time).localeCompare(a.date + a.pickup_time)), mail: 'preview', today: today(), admin: 'admin' };
    }
    if (p === '/admin/api/images') return { url: await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(body); }) };
    if (p === '/admin/api/settings') {
      for (const [k, d] of Object.entries(SETTINGS)) if (k in body) s.settings[k] = d.type === 'bool' ? (body[k] ? '1' : '0') : k === 'whatsapp' ? String(body[k]).replace(/\D/g, '') : String(body[k]);
      return { settings: s.settings };
    }
    m = p.match(/^\/admin\/api\/lists\/(\w+)(?:\/(\d+))?$/);
    if (m) {
      const [, t, id] = m;
      if (method === 'DELETE') { L[t] = L[t].filter((x) => x.id !== Number(id)); return {}; }
      const item = {};
      for (const f of LISTS[t].fields) {
        const v = body[f.name];
        if (f.required && !v) stop(`${f.label} is needed.`, 400, f.name);
        if (['money', 'int'].includes(f.type)) { const n = Number(v || 0); if (!Number.isSafeInteger(n) || n < 0) stop(`${f.label} must be a whole number, 0 or more.`, 400, f.name); item[f.name] = n; } else if (f.type === 'real') item[f.name] = v === '' || v == null ? null : Number(v);
        else if (f.type === 'bool') item[f.name] = v ? 1 : 0; else item[f.name] = v ?? '';
      }
      if (id) Object.assign(find(t, id), item); else L[t].push({ id: next(L[t]), ...item });
      return {};
    }
    m = p.match(/^\/admin\/api\/reservations\/(\d+)(\/email)?$/);
    if (m) {
      const r = s.reservations.find((x) => x.id === Number(m[1])) || stop('This reservation no longer exists.', 404);
      const kinds = { pending: 'received', confirmed: 'confirmed', cancelled: 'cancelled' };
      if (m[2]) return { mail: mail(r, kinds[r.status]) };
      if (method === 'GET') return { ...full(r), emails: s.emails.filter((e) => e.reservation_id === r.id), ...avail(r.date, r.id) };
      if (method === 'DELETE') { s.reservations = s.reservations.filter((x) => x !== r); s.emails = s.emails.filter((e) => e.reservation_id !== r.id); return {}; }
      const n = { ...r, ...body, car_id: Number(body.car_id || r.car_id), driver_id: 'driver_id' in body ? Number(body.driver_id) || null : r.driver_id, adjustment: Number(body.adjustment || 0) };
      const car = find('cars', n.car_id); const driver = find('drivers', n.driver_id);
      const a = avail(n.date, r.id);
      if (['pending', 'confirmed'].includes(n.status)) {
        if (a.fullCars.includes(n.car_id)) stop('That car is fully booked on this date.', 409, 'car_id');
        if (a.busyDrivers.includes(n.driver_id)) stop('That driver is booked or off on this date.', 409, 'driver_id');
      }
      if (n.car_id !== r.car_id || n.driver_id !== r.driver_id) {
        const q = quote({ car, driver, stops: [], extras: [], adults: 0, children: 0 }).lines;
        n.lines = [...q, ...r.lines.filter((l) => !['car', 'driver'].includes(l.kind))];
      }
      n.total = n.lines.reduce((x, l) => x + l.amount, 0) + n.adjustment;
      if (n.total < 0) stop('The price change makes the total negative.', 400, 'adjustment');
      const changed = n.status !== r.status && ['confirmed', 'cancelled'].includes(n.status);
      Object.assign(r, n);
      return { reservation: full(r), mail: changed ? mail(r, n.status) : null };
    }
    return stop('Not found.', 404);
  }

  window.fetch = async (url, o = {}) => {
    if (typeof url !== 'string' || !/^\/(admin\/)?api\//.test(url)) return real(url, o);
    let status = 200; let out;
    try { out = await handle(url, o.method || 'GET', typeof o.body === 'string' ? JSON.parse(o.body) : o.body); save(); } catch (e) { if (!e.status) throw e; status = e.status; out = e.body; }
    return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
  };

  addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('p');
    d.textContent = 'Preview for testing. Bookings stay in this browser and are not real.';
    d.style.cssText = 'margin:0;padding:8px 14px;background:#ffc42e;color:#06384a;font:600 14px/1.35 Arial,sans-serif;text-align:center;position:relative;z-index:6';
    document.body.prepend(d);
    const top = document.querySelector('.top:not(.solid)');
    if (top) top.style.top = `${d.offsetHeight}px`;
  });
})();
