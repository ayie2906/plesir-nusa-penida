import { randomBytes, randomInt } from 'node:crypto';
import { quote } from '../public/js/pricing.js';
import { getSettings } from './db.js';

export class UserError extends Error { constructor(msg, status = 400, field) { super(msg); this.status = status; this.field = field; } }
const fail = (msg, field, status = 400) => { throw new UserError(msg, status, field); };

// Bali time, whatever the server clock is set to.
export const today = (plusDays = 0) => new Date(Date.now() + 8 * 3600e3 + plusDays * 864e5).toISOString().slice(0, 10);
export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
}
const LIVE = "status IN ('pending','confirmed')";

export async function availability(q, date, exceptId = 0) {
  const taken = await q.all(`SELECT car_id, driver_id FROM reservations WHERE date=? AND ${LIVE} AND id<>?`, [date, exceptId]);
  const cars = await q.all('SELECT id, units FROM cars');
  const drivers = await q.all('SELECT id, days_off FROM drivers');
  return {
    fullCars: cars.filter((c) => taken.filter((t) => t.car_id === c.id).length >= c.units).map((c) => c.id),
    busyDrivers: drivers.filter((d) => taken.some((t) => t.driver_id === d.id) || d.days_off.split(/\s+/).includes(date)).map((d) => d.id),
  };
}

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const count = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(Number.isInteger))].slice(0, 40);

export async function createReservation(db, body) {
  const s = await getSettings(db);
  const adults = count(body.adults, 1, 40) ?? fail('Enter how many adults are coming.', 'adults');
  const children = count(body.children ?? 0, 0, 40) ?? fail('Enter how many children are coming.', 'children');
  const date = String(body.date || '');
  if (!isDate(date)) fail('Choose a date.', 'date');
  if (date < today(Number(s.lead_days))) fail(`The earliest date you can book is ${today(Number(s.lead_days))}.`, 'date');
  if (date > today(540)) fail('That date is too far ahead.', 'date');
  const time = String(body.pickup_time || '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail('Choose a pickup time.', 'pickup_time');
  const name = text(body.name, 100) || fail('Enter your name.', 'name');
  const email = text(body.email, 150);
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(email)) fail('Enter an email address we can reply to.', 'email');
  const phone = text(body.phone, 40);
  if (phone.replace(/\D/g, '').length < 7) fail('Enter a phone or WhatsApp number with country code.', 'phone');
  const place = text(body.pickup_place, 200) || fail('Tell us where to pick you up.', 'pickup_place');
  const stopIds = ids(body.destinations);
  if (!stopIds.length) fail('Choose at least one destination.', 'destinations');

  return db.write(async (q) => {
    const pick = async (table, list) => (list.length ? q.all(`SELECT * FROM ${table} WHERE active=1 AND id IN (${list.map(() => '?').join(',')})`, list) : []);
    const stops = await pick('destinations', stopIds);
    if (stops.length !== stopIds.length) fail('A destination you chose is no longer available. Refresh the page and choose again.', 'destinations', 409);
    const extraIds = ids(body.extras);
    const extras = await pick('extras', extraIds);
    if (extras.length !== extraIds.length) fail('An extra you chose is no longer available. Refresh the page and choose again.', 'extras', 409);
    const [car] = await pick('cars', ids([body.car]));
    if (!car) fail('Choose a car.', 'car');
    if (adults + children > car.seats) fail(`${car.name} has ${car.seats} passenger seats. Choose a larger car.`, 'car');
    const [driver] = body.driver ? await pick('drivers', ids([body.driver])) : [];
    if (body.driver && !driver) fail('That driver is no longer available. Choose another one.', 'driver', 409);

    const { fullCars, busyDrivers } = await availability(q, date);
    if (fullCars.includes(car.id)) fail(`${car.name} is fully booked on this date. Choose another car or date.`, 'car', 409);
    if (driver && busyDrivers.includes(driver.id)) fail(`${driver.name} is not free on this date. Choose another driver or date.`, 'driver', 409);

    const { lines, total } = quote({ car, driver, stops, extras, adults, children });
    const now = new Date().toISOString();
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const code = `PNP-${Array.from({ length: 6 }, () => letters[randomInt(letters.length)]).join('')}`;
    const token = randomBytes(18).toString('base64url');
    const status = s.auto_confirm === '1' ? 'confirmed' : 'pending';
    await q.run(`INSERT INTO reservations (code, token, status, date, pickup_time, pickup_place, adults, children, name, email, phone, notes, car_id, driver_id, lines, total, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [code, token, status, date, time, place, adults, children, name, email, phone, text(body.notes, 1000), car.id, driver?.id ?? null, JSON.stringify(lines), total, now, now]);
    return token;
  });
}

const JOINED = 'SELECT r.*, c.name AS car_name, d.name AS driver_name, d.phone AS driver_phone FROM reservations r LEFT JOIN cars c ON c.id=r.car_id LEFT JOIN drivers d ON d.id=r.driver_id';
const parse = (r) => r && { ...r, lines: JSON.parse(r.lines) };
export const byToken = async (db, t) => parse(await db.get(`${JOINED} WHERE r.token=?`, [t]));
export const byId = async (db, id) => parse(await db.get(`${JOINED} WHERE r.id=?`, [id]));
export const listAll = async (db) => (await db.all(`${JOINED} ORDER BY r.date DESC, r.pickup_time DESC LIMIT 5000`)).map(parse);

export const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

export async function updateReservation(db, id, b) {
  await db.write(async (q) => {
    const old = parse(await q.get('SELECT * FROM reservations WHERE id=?', [id]));
    if (!old) fail('This reservation no longer exists.', undefined, 404);
    const r = { ...old };
    if ('status' in b) { if (!STATUSES.includes(b.status)) fail('Unknown status.'); r.status = b.status; }
    if ('date' in b) { if (!isDate(String(b.date))) fail('Choose a valid date.', 'date'); r.date = b.date; }
    if ('pickup_time' in b) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.pickup_time)) fail('Choose a valid time.', 'pickup_time'); r.pickup_time = b.pickup_time; }
    if ('pickup_place' in b) r.pickup_place = text(b.pickup_place, 200) || fail('Enter a pickup place.', 'pickup_place');
    if ('admin_notes' in b) r.admin_notes = text(b.admin_notes, 4000);
    if ('adjustment' in b) { const n = Number(b.adjustment || 0); if (!Number.isSafeInteger(n)) fail('Enter the price change as a whole number.', 'adjustment'); r.adjustment = n; }
    if ('adjustment_note' in b) r.adjustment_note = text(b.adjustment_note, 120);
    if ('car_id' in b) r.car_id = Number(b.car_id) || null;
    if ('driver_id' in b) r.driver_id = Number(b.driver_id) || null;

    // Changing the car or driver swaps that price line and keeps the agreed prices for everything else.
    const swap = (kind, line) => {
      const rest = r.lines.filter((l) => l.kind !== kind);
      const at = kind === 'car' ? 0 : rest.filter((l) => l.kind === 'car').length;
      r.lines = line ? [...rest.slice(0, at), line, ...rest.slice(at)] : rest;
    };
    if (r.car_id !== old.car_id) {
      const car = await q.get('SELECT * FROM cars WHERE id=?', [r.car_id]) || fail('Choose a car.', 'car_id');
      if (r.adults + r.children > car.seats) fail(`${car.name} has ${car.seats} seats, this booking has ${r.adults + r.children} people.`, 'car_id');
      swap('car', quote({ car, stops: [], extras: [], adults: 0, children: 0 }).lines[0]);
    }
    if (r.driver_id !== old.driver_id) {
      const driver = r.driver_id ? await q.get('SELECT * FROM drivers WHERE id=?', [r.driver_id]) || fail('Choose a driver.', 'driver_id') : null;
      swap('driver', quote({ driver, stops: [], extras: [], adults: 0, children: 0 }).lines[0]);
    }
    const live = (x) => ['pending', 'confirmed'].includes(x.status);
    const moved = r.date !== old.date || (live(r) && !live(old));
    if (live(r) && (moved || r.car_id !== old.car_id || r.driver_id !== old.driver_id)) {
      const { fullCars, busyDrivers } = await availability(q, r.date, id);
      if (fullCars.includes(r.car_id) && (moved || r.car_id !== old.car_id)) fail('That car is fully booked on this date.', 'car_id', 409);
      if (busyDrivers.includes(r.driver_id) && (moved || r.driver_id !== old.driver_id)) fail('That driver is booked or off on this date.', 'driver_id', 409);
    }
    r.total = r.lines.reduce((n, l) => n + l.amount, 0) + r.adjustment;
    if (r.total < 0) fail('The price change makes the total negative.', 'adjustment');
    await q.run(`UPDATE reservations SET status=?, date=?, pickup_time=?, pickup_place=?, admin_notes=?, adjustment=?, adjustment_note=?, car_id=?, driver_id=?, lines=?, total=?, updated_at=? WHERE id=?`,
      [r.status, r.date, r.pickup_time, r.pickup_place, r.admin_notes, r.adjustment, r.adjustment_note, r.car_id, r.driver_id, JSON.stringify(r.lines), r.total, new Date().toISOString(), id]);
  });
  return byId(db, id);
}
