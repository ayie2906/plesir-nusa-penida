import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { setSetting } from './db.js';

const DAYS = 14;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pw, salt, 64).toString('hex')}`;
}
export function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(pw, salt, 64), Buffer.from(hash, 'hex'));
}
const DUMMY = hashPassword(randomBytes(12).toString('hex'));

// Login for trying the site on your own computer. It is public knowledge (this code is on GitHub),
// so it is never created on a live server, and server.js only accepts visitors from this computer while it is in use.
const TEST_PASSWORD = '123456';
export async function usesTestPassword(db) {
  return (await db.all('SELECT hash FROM admins')).some((a) => checkPassword(TEST_PASSWORD, a.hash));
}
const onOwnComputer = (env) => !env.RENDER && env.NODE_ENV !== 'production' && (!env.DATABASE_URL || env.DATABASE_URL.startsWith('file:'));

// Creates the first admin, and resets the password when ADMIN_PASSWORD changes.
export async function ensureAdmin(db, env = process.env) {
  const local = onOwnComputer(env);
  const email = (env.ADMIN_EMAIL || (local ? 'admin' : 'admin@localhost')).trim().toLowerCase();
  const admin = await db.get('SELECT * FROM admins ORDER BY id LIMIT 1');
  const applied = await db.get("SELECT value FROM settings WHERE key='env_password'");
  if (env.ADMIN_PASSWORD) {
    if (env.ADMIN_PASSWORD.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters.');
    if (admin && applied && checkPassword(env.ADMIN_PASSWORD, applied.value) && admin.email === email) return;
    const hash = hashPassword(env.ADMIN_PASSWORD);
    if (admin) await db.run('UPDATE admins SET email=?, hash=? WHERE id=?', [email, hash, admin.id]);
    else await db.run('INSERT INTO admins (email, hash) VALUES (?, ?)', [email, hash]);
    await db.run('DELETE FROM sessions');
    await setSetting(db, 'env_password', hashPassword(env.ADMIN_PASSWORD));
  } else if (local && (!admin || admin.email === 'admin@localhost')) {
    if (admin) await db.run('UPDATE admins SET email=?, hash=? WHERE id=?', [email, hashPassword(TEST_PASSWORD), admin.id]);
    else await db.run('INSERT INTO admins (email, hash) VALUES (?, ?)', [email, hashPassword(TEST_PASSWORD)]);
  } else if (!admin) {
    const pw = randomBytes(9).toString('base64url');
    await db.run('INSERT INTO admins (email, hash) VALUES (?, ?)', [email, hashPassword(pw)]);
    console.log(`\nAdmin account created. Log in at /admin\n  Email:    ${email}\n  Password: ${pw}\nThis is shown once. Change it under Settings.\n`);
  }
}

// Small in-memory limiter: enough for one server.
export function limiter(max, minutes) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    let h = hits.get(req.ip);
    if (!h || h.until < now) hits.set(req.ip, h = { n: 0, until: now + minutes * 60000 });
    if (++h.n > max) return res.status(429).json({ error: `Too many tries. Wait ${minutes} minutes and try again.` });
    next();
  };
}

const cookieOf = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith('sid='))?.slice(4);
const cookie = (v, age, secure) => `sid=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;

export function authRoutes(app, db) {
  app.post('/admin/api/login', limiter(10, 15), async (req, res) => {
    const { email = '', password = '' } = req.body;
    const admin = await db.get('SELECT * FROM admins WHERE email=?', [String(email).trim().toLowerCase()]);
    const ok = checkPassword(String(password), admin?.hash || DUMMY);
    if (!admin || !ok) return res.status(401).json({ error: 'Username or password is not right.' });
    const id = randomBytes(32).toString('base64url');
    await db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]);
    await db.run('INSERT INTO sessions VALUES (?, ?, ?)', [sha(id), admin.id, Date.now() + DAYS * 864e5]);
    res.setHeader('Set-Cookie', cookie(id, DAYS * 86400, req.secure));
    res.json({ email: admin.email });
  });

  app.use('/admin/api', async (req, res, next) => {
    const sid = cookieOf(req);
    const s = sid && await db.get('SELECT a.id, a.email, a.hash FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id=? AND s.expires>?', [sha(sid), Date.now()]);
    if (!s) return res.status(401).json({ error: 'Log in to continue.' });
    req.admin = s;
    next();
  });

  app.post('/admin/api/logout', async (req, res) => {
    await db.run('DELETE FROM sessions WHERE id=?', [sha(cookieOf(req))]);
    res.setHeader('Set-Cookie', cookie('', 0, req.secure));
    res.json({ ok: true });
  });

  app.post('/admin/api/password', async (req, res) => {
    const { current = '', next: pw = '' } = req.body;
    if (!checkPassword(String(current), req.admin.hash)) return res.status(400).json({ error: 'Current password is not right.' });
    if (String(pw).length < 10) return res.status(400).json({ error: 'Use at least 10 characters.' });
    await db.run('UPDATE admins SET hash=? WHERE id=?', [hashPassword(String(pw)), req.admin.id]);
    await db.run('DELETE FROM sessions WHERE admin_id=? AND id<>?', [req.admin.id, sha(cookieOf(req))]);
    res.json({ ok: true });
  });
}
