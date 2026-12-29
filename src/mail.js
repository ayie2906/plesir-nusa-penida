import nodemailer from 'nodemailer';
import { getSettings } from './db.js';

export const baseUrl = () => (process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
export const mailMode = () => (process.env.BREVO_API_KEY ? 'brevo' : process.env.SMTP_HOST ? 'smtp' : 'off');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const idr = (n) => `IDR ${Math.round(n).toLocaleString('en-US')}`;
const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function sender() {
  const raw = process.env.MAIL_FROM || process.env.SMTP_USER || '';
  const m = raw.match(/^(.*?)\s*<(.+)>$/);
  return m ? { name: m[1].replace(/"/g, ''), email: m[2] } : { name: 'Plesir Nusa Penida', email: raw };
}

async function deliver({ to, subject, html, text, replyTo }) {
  const from = sender();
  if (!from.email) throw new Error('MAIL_FROM is not set.');
  if (mailMode() === 'brevo') {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject, htmlContent: html, textContent: text, ...(replyTo && { replyTo: { email: replyTo } }) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`Brevo: ${(await r.text()).slice(0, 300)}`);
    return;
  }
  const port = Number(process.env.SMTP_PORT || 465);
  await nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  }).sendMail({ from: { name: from.name, address: from.email }, to, subject, html, text, replyTo });
}

// Never throws: a mail problem must not lose a booking. The result is logged for the admin.
async function send(db, { reservationId = null, kind, to, subject, html, text, replyTo }) {
  let status = 'sent';
  let error = '';
  if (mailMode() === 'off') { status = 'not sent'; error = 'Email is not set up on the server yet.'; }
  else {
    try { await deliver({ to, subject, html, text, replyTo }); } catch (e) { status = 'failed'; error = String(e.message || e).slice(0, 400); }
  }
  await db.run('INSERT INTO emails (reservation_id, kind, recipient, subject, status, error, created_at) VALUES (?,?,?,?,?,?,?)',
    [reservationId, kind, to, subject, status, error, new Date().toISOString()]);
  return { status, error };
}

function layout(s, heading, body) {
  return `<!doctype html><html><body style="margin:0;background:#e9f3f4;font-family:Arial,Helvetica,sans-serif;color:#0b3442">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff">
<tr><td style="background:#06384a;padding:22px 28px"><img src="${baseUrl()}/img/logo-email.png" width="152" height="56" alt="${esc(s.business_name)}" style="display:block;border:0;color:#ffffff;font-size:20px;font-weight:bold"></td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font-size:25px;line-height:1.2">${esc(heading)}</h1>${body}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #d5e5e8;font-size:13px;color:#44636e">${esc([s.business_name, s.address].filter(Boolean).join(', '))}${s.whatsapp ? `<br>WhatsApp +${esc(s.whatsapp.replace(/\D/g, ''))}` : ''}${s.contact_email ? `<br>${esc(s.contact_email)}` : ''}</td></tr>
</table></td></tr></table></body></html>`;
}
const p = (t) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55">${t}</p>`;
const button = (href, label) => `<p style="margin:24px 0 0"><a href="${href}" style="display:inline-block;background:#ffc42e;color:#06384a;font-weight:bold;font-size:16px;padding:13px 22px;text-decoration:none;border-radius:6px">${label}</a></p>`;

function facts(r) {
  return [
    ['Booking code', r.code], ['Date', longDate(r.date)], ['Pickup', `${r.pickup_time}, ${r.pickup_place}`],
    ['People', `${r.adults} adult${r.adults === 1 ? '' : 's'}${r.children ? `, ${r.children} child${r.children === 1 ? '' : 'ren'}` : ''}`],
    ['Car', r.car_name || 'To be arranged'],
    ['Driver', r.driver_name ? `${r.driver_name}${r.status === 'confirmed' && r.driver_phone ? `, ${r.driver_phone}` : ''}` : 'We will tell you before the trip'],
  ];
}
function priceLines(r) {
  const out = r.lines.map((l) => [l.label, l.detail, l.amount]);
  if (r.adjustment) out.push([r.adjustment_note || 'Adjustment', '', r.adjustment]);
  return out;
}
function details(r) {
  const row = ([a, b]) => `<tr><td style="padding:7px 12px 7px 0;font-size:15px;color:#44636e;vertical-align:top;width:110px">${a}</td><td style="padding:7px 0;font-size:15px;font-weight:bold">${esc(b)}</td></tr>`;
  const line = ([a, b, n]) => `<tr><td style="padding:9px 0;border-top:1px solid #d5e5e8;font-size:15px">${esc(a)}${b ? `<br><span style="font-size:13px;color:#44636e">${esc(b)}</span>` : ''}</td><td align="right" style="padding:9px 0;border-top:1px solid #d5e5e8;font-size:15px;white-space:nowrap;vertical-align:top">${n ? idr(n) : 'Included'}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px">${facts(r).map(row).join('')}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${priceLines(r).map(line).join('')}
<tr><td style="padding:12px 0;border-top:2px solid #06384a;font-size:17px;font-weight:bold">Total</td><td align="right" style="padding:12px 0;border-top:2px solid #06384a;font-size:17px;font-weight:bold;white-space:nowrap">${idr(r.total)}</td></tr></table>`;
}
const plainText = (heading, intro, r, link) => [heading, '', intro, '', ...facts(r).map(([a, b]) => `${a}: ${b}`), '',
  ...priceLines(r).map(([a, , n]) => `${a}: ${n ? idr(n) : 'included'}`), `Total: ${idr(r.total)}`, '', link].join('\n');

const COPY = {
  received: (r) => ({
    subject: `We received your request (${r.code})`, heading: 'We received your request',
    intro: `Hi ${r.name}, thank you. We are checking the car and driver for your date. You will get another email when the trip is confirmed. Nothing to pay yet.`,
  }),
  confirmed: (r) => ({
    subject: `Confirmed: Nusa Penida on ${longDate(r.date)} (${r.code})`, heading: 'Your trip is confirmed',
    intro: `Hi ${r.name}, everything is set for ${longDate(r.date)}. Keep this email, it has all the details for the day.`,
  }),
  cancelled: (r) => ({
    subject: `Cancelled: your trip on ${longDate(r.date)} (${r.code})`, heading: 'Your booking is cancelled',
    intro: `Hi ${r.name}, your trip on ${longDate(r.date)} is cancelled. If this is a surprise, or you would like another date, reply to this email.`,
  }),
};

export async function mailCustomer(db, kind, r) {
  const s = await getSettings(db);
  const c = COPY[kind](r);
  const link = `${baseUrl()}/booking/${r.token}`;
  const note = kind === 'confirmed' && s.confirm_note ? `<div style="margin-top:20px">${p(esc(s.confirm_note).replace(/\n/g, '<br>'))}</div>` : '';
  const body = p(esc(c.intro)) + (kind === 'cancelled' ? '' : details(r) + note) + button(kind === 'cancelled' ? `${baseUrl()}/plan` : link, kind === 'cancelled' ? 'Plan another day' : 'View your booking');
  const text = plainText(c.heading, c.intro + (note ? `\n\n${s.confirm_note}` : ''), r, link);
  return send(db, { reservationId: r.id, kind, to: r.email, subject: c.subject, html: layout(s, c.heading, body), text, replyTo: s.contact_email });
}

export async function mailAdmin(db, r) {
  const s = await getSettings(db);
  const to = s.notify_email || (await db.get('SELECT email FROM admins ORDER BY id LIMIT 1'))?.email;
  if (!to || !to.includes('.')) return;
  const heading = `New booking from ${r.name}`;
  const intro = `${r.phone}, ${r.email}${r.notes ? `. Note: ${r.notes}` : ''}`;
  const link = `${baseUrl()}/admin#reservations/${r.id}`;
  return send(db, { reservationId: r.id, kind: 'new booking alert', to, subject: `New booking: ${longDate(r.date)}, ${r.name} (${r.code})`, html: layout(s, heading, p(esc(intro)) + details(r) + button(link, 'Open in admin')), text: plainText(heading, intro, r, link), replyTo: r.email });
}

export async function mailTest(db, to) {
  const s = await getSettings(db);
  return send(db, { kind: 'test', to, subject: `Test email from ${s.business_name}`, html: layout(s, 'Email is working', p('Booking emails will be sent from this address.')), text: 'Email is working. Booking emails will be sent from this address.' });
}
