import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { LISTS, SETTINGS, publicRow } from './schema.js';
import { getSettings, setSetting } from './db.js';
import { authRoutes, limiter } from './auth.js';
import { mailAdmin, mailCustomer, mailMode, mailTest } from './mail.js';
import { availability, byId, byToken, createReservation, isDate, listAll, today, updateReservation, UserError } from './reservations.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));

function cleanItem(def, body) {
  const out = {};
  for (const f of def.fields) {
    if (!(f.name in body)) continue;
    const v = body[f.name];
    const bad = (msg) => { throw new UserError(msg, 400, f.name); };
    if (f.type === 'money' || f.type === 'int') {
      const n = Number(v || 0);
      if (!Number.isSafeInteger(n) || n < 0) bad(`${f.label} must be a whole number, 0 or more.`);
      out[f.name] = n;
    } else if (f.type === 'real') {
      const n = v === '' || v === null ? null : Number(v);
      if (n !== null && (!Number.isFinite(n) || Math.abs(n) > 180)) bad(`${f.label} must be a number.`);
      out[f.name] = n;
    } else if (f.type === 'bool') out[f.name] = v ? 1 : 0;
    else if (f.type === 'destinations') out[f.name] = JSON.stringify((Array.isArray(v) ? v : []).map(Number).filter(Number.isInteger));
    else if (f.type === 'dates') {
      const d = String(v || '').split(/[\s,]+/).filter(Boolean);
      const wrong = d.find((x) => !isDate(x));
      if (wrong) bad(`"${wrong}" is not a date. Write dates like 2027-01-15.`);
      out[f.name] = d.sort().join('\n');
    } else if (f.type === 'image') {
      const s = String(v || '').trim();
      if (s && !/^(https:\/\/\S+|\/(media|img)\/[\w.-]+)$/.test(s)) bad('A photo link must start with https://');
      out[f.name] = s;
    } else if (f.type === 'select') { if (!f.options.includes(v)) bad(`Choose a ${f.label.toLowerCase()}.`); out[f.name] = v; }
    else out[f.name] = String(v ?? '').trim().slice(0, 4000);
    if (f.required && !out[f.name]) bad(`${f.label} is needed.`);
  }
  return out;
}

export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : process.env.RENDER ? 1 : false);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    if (/^\/(admin|api|booking)/.test(req.path)) res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  // JSON-only writes plus a SameSite=Strict cookie keep other sites from acting as the admin.
  app.use((req, res, next) => {
    if (['GET', 'HEAD'].includes(req.method) || req.path === '/admin/api/images' || req.is('json') || req.method === 'DELETE') { req.body ??= {}; return next(); }
    res.status(415).json({ error: 'Send JSON.' });
  });

  // Public
  app.get('/healthz', (req, res) => res.send('ok'));
  app.get('/api/catalog', async (req, res) => {
    const out = {};
    for (const t of Object.keys(LISTS)) out[t] = (await db.all(`SELECT * FROM ${t} WHERE active=1 ORDER BY sort, id`)).map(publicRow);
    out.trips = out.trips.map((t) => ({ ...t, destination_ids: JSON.parse(t.destination_ids || '[]').filter((id) => out.destinations.some((d) => d.id === id)) })).filter((t) => t.destination_ids.length);
    const s = await getSettings(db);
    out.settings = Object.fromEntries(Object.entries(SETTINGS).filter(([, d]) => d.public).map(([k]) => [k, s[k]]));
    out.earliest = today(Number(s.lead_days));
    res.json(out);
  });
  app.get('/api/availability', async (req, res) => {
    if (!isDate(String(req.query.date))) throw new UserError('Choose a date.');
    res.json(await availability(db, req.query.date));
  });
  app.post('/api/reservations', limiter(30, 60), async (req, res) => {
    if (req.body.website) return res.json({ token: 'ok' }); // hidden field that only bots fill in
    const token = await createReservation(db, req.body);
    const r = await byToken(db, token);
    res.status(201).json({ token, code: r.code });
    mailCustomer(db, r.status === 'confirmed' ? 'confirmed' : 'received', r).then(() => mailAdmin(db, r)).catch((e) => console.error('mail', e));
  });
  app.get('/api/bookings/:token', async (req, res) => {
    const r = await byToken(db, req.params.token);
    if (!r) throw new UserError('We could not find this booking. Check the link in your email.', 404);
    const { code, status, date, pickup_time, pickup_place, adults, children, name, lines, adjustment, adjustment_note, total, car_name, driver_name } = r;
    const stopIds = lines.filter((l) => l.kind === 'stop').map((l) => l.ref);
    res.json({ code, status, date, pickup_time, pickup_place, adults, children, name, lines, adjustment, adjustment_note, total, car_name, driver_name, driver_phone: status === 'confirmed' ? r.driver_phone : '', stop_ids: stopIds });
  });
  app.get('/media/:id', async (req, res) => {
    const img = await db.get('SELECT mime, data FROM images WHERE id=?', [req.params.id]);
    if (!img) return res.status(404).end();
    res.set({ 'Content-Type': img.mime, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(Buffer.from(img.data));
  });

  // Admin
  authRoutes(app, db);
  app.get('/admin/api/state', async (req, res) => {
    const lists = {};
    for (const t of Object.keys(LISTS)) {
      lists[t] = await db.all(`SELECT * FROM ${t} ORDER BY sort, id`);
      if (t === 'trips') lists[t].forEach((r) => { r.destination_ids = JSON.parse(r.destination_ids || '[]'); });
    }
    res.json({ schema: LISTS, settingsSchema: SETTINGS, settings: await getSettings(db), lists, reservations: await listAll(db), mail: mailMode(), today: today(), admin: req.admin.email });
  });
  app.post('/admin/api/images', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '4mb' }), async (req, res) => {
    const b = req.body;
    if (!Buffer.isBuffer(b) || !b.length) throw new UserError('Upload a JPG, PNG or WebP photo.');
    const mime = b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg' : b.subarray(1, 4).toString() === 'PNG' ? 'image/png' : b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
    if (!mime) throw new UserError('Upload a JPG, PNG or WebP photo.');
    const id = randomBytes(12).toString('hex');
    await db.run('INSERT INTO images VALUES (?, ?, ?)', [id, mime, b]);
    res.status(201).json({ url: `/media/${id}` });
  });
  app.param('list', (req, res, next, name) => { if (!Object.hasOwn(LISTS, name)) return res.status(404).json({ error: 'Not found.' }); next(); });
  app.post('/admin/api/lists/:list', async (req, res) => {
    const def = LISTS[req.params.list];
    const defaults = Object.fromEntries(def.fields.map((f) => [f.name, f.def ?? (f.type === 'destinations' ? [] : '')]));
    const item = cleanItem(def, { ...defaults, ...req.body });
    const cols = Object.keys(item);
    const r = await db.run(`INSERT INTO ${req.params.list} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, Object.values(item));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });
  app.put('/admin/api/lists/:list/:id', async (req, res) => {
    const item = cleanItem(LISTS[req.params.list], req.body);
    const cols = Object.keys(item);
    if (!cols.length) throw new UserError('Nothing to save.');
    const r = await db.run(`UPDATE ${req.params.list} SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, [...Object.values(item), req.params.id]);
    if (!r.rowsAffected) throw new UserError('This item no longer exists.', 404);
    res.json({ ok: true });
  });
  app.delete('/admin/api/lists/:list/:id', async (req, res) => {
    const col = { cars: 'car_id', drivers: 'driver_id' }[req.params.list];
    if (col) {
      const n = (await db.get(`SELECT COUNT(*) AS n FROM reservations WHERE ${col}=? AND status IN ('pending','confirmed') AND date>=?`, [req.params.id, today()])).n;
      if (n) throw new UserError(`${n} upcoming booking${n === 1 ? ' uses' : 's use'} this. Move those bookings first, or turn off "Show on website".`, 409);
    }
    await db.run(`DELETE FROM ${req.params.list} WHERE id=?`, [req.params.id]);
    res.json({ ok: true });
  });
  app.get('/admin/api/reservations/:id', async (req, res) => {
    const r = await byId(db, req.params.id);
    if (!r) throw new UserError('This reservation no longer exists.', 404);
    res.json({ ...r, emails: await db.all('SELECT * FROM emails WHERE reservation_id=? ORDER BY id DESC', [r.id]), ...(await availability(db, r.date, r.id)) });
  });
  app.put('/admin/api/reservations/:id', async (req, res) => {
    const before = await byId(db, req.params.id);
    const r = await updateReservation(db, Number(req.params.id), req.body);
    const kind = r.status !== before.status && ['confirmed', 'cancelled'].includes(r.status) ? r.status : null;
    res.json({ reservation: r, mail: kind ? { kind, ...(await mailCustomer(db, kind, r)) } : null });
  });
  app.post('/admin/api/reservations/:id/email', async (req, res) => {
    const r = await byId(db, req.params.id);
    if (!r) throw new UserError('This reservation no longer exists.', 404);
    const kind = { pending: 'received', confirmed: 'confirmed', cancelled: 'cancelled' }[r.status];
    if (!kind) throw new UserError('There is no email for a completed trip.');
    res.json({ mail: { kind, ...(await mailCustomer(db, kind, r)) } });
  });
  app.delete('/admin/api/reservations/:id', async (req, res) => {
    await db.run('DELETE FROM emails WHERE reservation_id=?', [req.params.id]);
    await db.run('DELETE FROM reservations WHERE id=?', [req.params.id]);
    res.json({ ok: true });
  });
  app.get('/admin/api/emails', async (req, res) => res.json(await db.all('SELECT e.*, r.code FROM emails e LEFT JOIN reservations r ON r.id=e.reservation_id ORDER BY e.id DESC LIMIT 200')));
  app.post('/admin/api/test-email', async (req, res) => {
    const to = req.admin.email.includes('@') ? req.admin.email : (await getSettings(db)).notify_email;
    if (!to) throw new UserError('Fill in "Send new booking alerts to" first, then save.');
    res.json(await mailTest(db, to));
  });
  app.put('/admin/api/settings', async (req, res) => {
    for (const [k, d] of Object.entries(SETTINGS)) {
      if (!(k in req.body)) continue;
      let v = String(req.body[k] ?? '').trim().slice(0, 2000);
      if (d.type === 'bool') v = req.body[k] && req.body[k] !== '0' ? '1' : '0';
      if (d.type === 'int' && !/^\d{1,3}$/.test(v)) throw new UserError(`${d.label} must be a whole number.`, 400, k);
      if (k === 'whatsapp') v = v.replace(/\D/g, '');
      await setSetting(db, k, v);
    }
    res.json({ settings: await getSettings(db) });
  });

  // Pages
  for (const [path, file] of [['/', 'index'], ['/plan', 'plan'], ['/booking/:token', 'booking'], ['/admin', 'admin']]) {
    app.get(path, (req, res) => res.sendFile(`${file}.html`, { root: PUBLIC }));
  }
  app.use(express.static(PUBLIC, { index: false, maxAge: '1h' }));
  app.use((req, res) => (/api\//.test(req.path) ? res.status(404).json({ error: 'Not found.' }) : res.status(404).sendFile('404.html', { root: PUBLIC })));
  app.use((err, req, res, next) => {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message, field: err.field });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large.' });
    if (err.status === 400) return res.status(400).json({ error: 'The request could not be read.' });
    console.error(err);
    res.status(500).json({ error: 'Something broke on our side. Try again in a minute.' });
  });
  return app;
}
