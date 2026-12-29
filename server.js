import { existsSync } from 'node:fs';
import { openDb } from './src/db.js';
import { ensureAdmin } from './src/auth.js';
import { createApp } from './src/app.js';
import { mailMode } from './src/mail.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const db = await openDb();
await ensureAdmin(db);
const port = process.env.PORT || 3000;
createApp(db).listen(port, () => {
  console.log(`Plesir Nusa Penida is running on port ${port}`);
  if (mailMode() === 'off') console.log('Email is off. Set BREVO_API_KEY or SMTP_HOST to send booking emails.');
});
