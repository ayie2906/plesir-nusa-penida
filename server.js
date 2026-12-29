import { existsSync } from 'node:fs';
import { openDb } from './src/db.js';
import { ensureAdmin, usesTestPassword } from './src/auth.js';
import { createApp } from './src/app.js';
import { mailMode } from './src/mail.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const db = await openDb();
await ensureAdmin(db);
const port = process.env.PORT || 3000;
const testLogin = await usesTestPassword(db);
createApp(db).listen(port, testLogin ? '127.0.0.1' : undefined, () => {
  console.log(`Plesir Nusa Penida is running on port ${port}`);
  if (testLogin) console.log(`Test login for http://localhost:${port}/admin is admin / 123456 (this computer only). Set ADMIN_EMAIL and ADMIN_PASSWORD before going live.`);
  if (mailMode() === 'off') console.log('Email is off. Set BREVO_API_KEY or SMTP_HOST to send booking emails.');
});
