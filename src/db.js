import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { LISTS, SETTINGS } from './schema.js';
import { seed } from './seed.js';

const SQL = { text: "TEXT NOT NULL DEFAULT ''", int: 'INTEGER NOT NULL DEFAULT 0', real: 'REAL' };
const colType = (t) => (['money', 'int', 'bool'].includes(t) ? SQL.int : t === 'real' ? SQL.real : SQL.text);

export async function openDb(url = process.env.DATABASE_URL, authToken = process.env.DATABASE_AUTH_TOKEN) {
  if (!url) {
    mkdirSync('data', { recursive: true });
    url = 'file:data/plesir.db';
  }
  const client = createClient({ url, authToken: authToken || undefined, intMode: 'number' });
  const plain = (r) => r.rows.map((row) => Object.fromEntries(r.columns.map((c) => [c, row[c]])));
  const db = {
    client,
    all: async (sql, args = []) => plain(await client.execute({ sql, args })),
    get: async (sql, args = []) => plain(await client.execute({ sql, args }))[0],
    run: async (sql, args = []) => client.execute({ sql, args }),
    // Runs fn inside one write transaction, so two customers cannot take the same driver.
    write: async (fn) => {
      const tx = await client.transaction('write');
      try {
        const out = await fn({
          all: async (sql, args = []) => plain(await tx.execute({ sql, args })),
          get: async (sql, args = []) => plain(await tx.execute({ sql, args }))[0],
          run: async (sql, args = []) => tx.execute({ sql, args }),
        });
        await tx.commit();
        return out;
      } finally { tx.close(); }
    },
  };

  for (const [table, def] of Object.entries(LISTS)) {
    await db.run(`CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${def.fields.map((f) => `${f.name} ${colType(f.type)}`).join(', ')})`);
  }
  await client.batch([
    `CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, token TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', date TEXT NOT NULL, pickup_time TEXT NOT NULL, pickup_place TEXT NOT NULL,
      adults INTEGER NOT NULL, children INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '', car_id INTEGER, driver_id INTEGER, lines TEXT NOT NULL,
      adjustment INTEGER NOT NULL DEFAULT 0, adjustment_note TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL,
      admin_notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS res_date ON reservations(date, status)',
    'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, expires INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL)',
    `CREATE TABLE IF NOT EXISTS emails (id INTEGER PRIMARY KEY AUTOINCREMENT, reservation_id INTEGER, kind TEXT NOT NULL,
      recipient TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL, error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  ], 'write');

  if (!(await db.get("SELECT 1 AS x FROM settings WHERE key='seeded'"))) {
    await seed(db);
    await db.run("INSERT INTO settings (key, value) VALUES ('seeded', '1')");
  }
  return db;
}

export async function getSettings(db) {
  const saved = Object.fromEntries((await db.all('SELECT key, value FROM settings')).map((r) => [r.key, r.value]));
  return Object.fromEntries(Object.entries(SETTINGS).map(([k, d]) => [k, saved[k] ?? d.def]));
}
export const setSetting = (db, key, value) =>
  db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, String(value)]);
