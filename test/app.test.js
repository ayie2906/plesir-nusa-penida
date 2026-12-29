import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'plesir-'));
const mails = [];
let base; let server; let smtp; let cookie; let db; let cat;

// A tiny mail server that keeps what it receives.
function fakeSmtp() {
  return net.createServer((s) => {
    s.write('220 test\r\n'); let data = null; let buf = '';
    s.on('error', () => {});
    s.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data !== null) { if (l === '.') { mails.push(data); data = null; s.write('250 ok\r\n'); } else data += `${l}\n`; continue; }
        if (/^DATA/i.test(l)) { data = ''; s.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) { s.end('221 bye\r\n'); } else s.write('250 ok\r\n');
      }
    });
  });
}
const call = async (path, { method, body, auth, headers = {} } = {}) => {
  const r = await fetch(base + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(body && { 'content-type': 'application/json' }), ...(auth && { cookie }), ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => null) };
};
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const waitMails = async (n) => { for (let i = 0; i < 100 && mails.length < n; i++) await new Promise((r) => { setTimeout(r, 30); }); };
const booking = (o = {}) => ({ date: day(20), adults: 2, children: 1, destinations: [1, 8, 9], car: 1, driver: 1, extras: [], name: 'Test <b>Guest</b>', email: 'guest@example.com', phone: '+61 400 000 000', pickup_time: '08:00', pickup_place: 'Harbour', ...o });

before(async () => {
  smtp = fakeSmtp(); await new Promise((r) => { smtp.listen(0, '127.0.0.1', r); });
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), MAIL_FROM: 'Plesir <a@example.com>', ADMIN_EMAIL: 'boss@example.com', ADMIN_PASSWORD: 'long-enough-password' });
  const { openDb } = await import('../src/db.js');
  const { ensureAdmin } = await import('../src/auth.js');
  const { createApp } = await import('../src/app.js');
  db = await openDb(`file:${join(dir, 't.db')}`); await ensureAdmin(db);
  await new Promise((r) => { server = createApp(db).listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  cat = (await call('/api/catalog')).data;
});
after(() => { server.close(); smtp.close(); db.client.close(); rmSync(dir, { recursive: true, force: true }); });

test('public catalog hides private fields', () => {
  assert.equal(cat.destinations.length, 12);
  assert.ok(!JSON.stringify(cat).includes('price_note'));
  assert.ok(!('phone' in cat.drivers[0]) && !('days_off' in cat.drivers[0]) && !('notify_email' in cat.settings));
});

test('admin API needs a login', async () => {
  assert.equal((await call('/admin/api/state')).status, 401);
  assert.equal((await call('/admin/api/login', { body: { email: 'boss@example.com', password: 'wrong' } })).status, 401);
  const r = await call('/admin/api/login', { body: { email: 'boss@example.com', password: 'long-enough-password' } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/admin/api/state', { auth: true })).status, 200);
  assert.equal((await call('/admin/api/settings', { method: 'PUT', auth: true, headers: { 'content-type': 'text/plain' } })).status, 415);
});

let first;
test('booking is priced by the server, shared ticket charged once, emails go out', async () => {
  const r = await call('/api/reservations', { body: { ...booking(), total: 1 } });
  assert.equal(r.status, 201);
  first = (await call(`/api/bookings/${r.data.token}`)).data;
  // car 600,000 + Kelingking 2x25,000+15,000 + one Diamond/Atuh ticket 3x45,000
  assert.equal(first.total, 600000 + 65000 + 135000);
  assert.equal(first.status, 'pending'); assert.equal(first.driver_phone, '');
  await waitMails(2);
  assert.equal(mails.length, 2);
  const html = mails[0].slice(mails[0].indexOf('Content-Type: text/html'));
  assert.ok(html.includes('&#60;b&#62;') && !html.includes('<b>Guest'));
});

test('bad bookings are refused', async () => {
  for (const [o, status] of [[{ date: day(-2) }, 400], [{ date: '2027-02-31' }, 400], [{ email: 'x' }, 400], [{ destinations: [] }, 400], [{ destinations: [999] }, 409], [{ adults: 9, driver: 2 }, 400], [{ adults: 1.5 }, 400], [{}, 409]]) {
    assert.equal((await call('/api/reservations', { body: booking(o) })).status, status, JSON.stringify(o));
  }
});

test('confirming emails the customer once with the driver, and cars run out', async () => {
  const s = (await call('/admin/api/state', { auth: true })).data;
  const id = s.reservations[0].id; const n = mails.length;
  await call('/admin/api/lists/drivers/1', { method: 'PUT', auth: true, body: { phone: '+62 811 1111' } });
  const r = await call(`/admin/api/reservations/${id}`, { method: 'PUT', auth: true, body: { status: 'confirmed', adjustment: -50000, adjustment_note: 'Discount' } });
  assert.equal(r.data.mail.status, 'sent'); assert.equal(r.data.reservation.total, first.total - 50000);
  assert.equal(mails.length, n + 1); assert.match(mails.at(-1), /Subject: Confirmed/); assert.match(mails.at(-1), /811 1111/);
  await call(`/admin/api/reservations/${id}`, { method: 'PUT', auth: true, body: { admin_notes: 'x' } });
  assert.equal(mails.length, n + 1);
  assert.equal((await call('/api/reservations', { body: booking({ driver: 2 }) })).status, 201); // second Avanza
  assert.equal((await call('/api/reservations', { body: booking({ driver: 3 }) })).status, 409); // only two
  assert.deepEqual((await call(`/api/availability?date=${day(20)}`)).data, { fullCars: [1], busyDrivers: [1, 2] });
  assert.equal((await call('/admin/api/lists/drivers/1', { method: 'DELETE', auth: true })).status, 409);
});

test('two people cannot take the same driver at the same moment', async () => {
  const rs = await Promise.all([1, 2, 3, 4].map((car) => call('/api/reservations', { body: booking({ date: day(30), car, driver: 4 }) })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409, 409]);
});

test('admin can add, edit and delete list items', async () => {
  const a = await call('/admin/api/lists/destinations', { auth: true, body: { name: 'New place', price_adult: 20000 } });
  assert.equal(a.status, 201);
  assert.equal((await call(`/admin/api/lists/destinations/${a.data.id}`, { method: 'PUT', auth: true, body: { price_adult: -5 } })).status, 400);
  assert.equal((await call(`/admin/api/lists/destinations/${a.data.id}`, { method: 'PUT', auth: true, body: { image: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await call(`/admin/api/lists/destinations/${a.data.id}`, { method: 'PUT', auth: true, body: { active: false } })).status, 200);
  assert.ok(!(await call('/api/catalog')).data.destinations.some((d) => d.id === a.data.id));
  assert.equal((await call(`/admin/api/lists/destinations/${a.data.id}`, { method: 'DELETE', auth: true })).status, 200);
  assert.equal((await call('/admin/api/lists/admins', { auth: true, body: { name: 'x' } })).status, 404);
});

test('photo upload checks the file', async () => {
  const up = (body) => fetch(`${base}/admin/api/images`, { method: 'POST', headers: { cookie, 'content-type': 'image/png' }, body });
  assert.equal((await up('<svg onload=alert(1)>')).status, 400);
  const ok = await up(Buffer.from('89504e470d0a1a0a00000000', 'hex')); assert.equal(ok.status, 201);
  assert.equal((await fetch(base + (await ok.json()).url)).headers.get('content-type'), 'image/png');
});

test('automatic confirmation sends the confirmed email straight away', async () => {
  await call('/admin/api/settings', { method: 'PUT', auth: true, body: { auto_confirm: true } });
  const n = mails.length;
  const r = await call('/api/reservations', { body: booking({ date: day(40) }) });
  assert.equal((await call(`/api/bookings/${r.data.token}`)).data.status, 'confirmed');
  const sent = () => mails.slice(n).some((m) => /Subject: Confirmed/.test(m) && /To: guest@example.com/.test(m));
  for (let i = 0; i < 100 && !sent(); i++) await new Promise((r) => { setTimeout(r, 30); });
  assert.ok(sent());
  await new Promise((r) => { setTimeout(r, 300); }); // let the alert email finish
});

test('the 123456 test login exists only on your own computer', async () => {
  const { openDb } = await import('../src/db.js');
  const { ensureAdmin, usesTestPassword } = await import('../src/auth.js');
  for (const [i, env, expected] of [[1, {}, true], [2, { RENDER: 'true' }, false], [3, { NODE_ENV: 'production' }, false], [4, { DATABASE_URL: 'libsql://x' }, false], [5, { ADMIN_PASSWORD: 'long-enough-password' }, false]]) {
    const d = await openDb(`file:${join(dir, `l${i}.db`)}`);
    await ensureAdmin(d, env);
    assert.equal(await usesTestPassword(d), expected, JSON.stringify(env));
    if (expected) { await ensureAdmin(d, { ADMIN_EMAIL: 'me@x.co', ADMIN_PASSWORD: 'long-enough-password' }); assert.equal(await usesTestPassword(d), false); }
    d.client.close();
  }
});
