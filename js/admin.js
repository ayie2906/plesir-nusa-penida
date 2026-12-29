import { $, $$, esc, idr, longDate, photo } from './common.js';

let S; // everything the admin shows
let filter = 'upcoming'; let query = '';
const main = $('main'); const dlg = $('#edit');
const TABS = ['reservations', 'trips', 'destinations', 'cars', 'drivers', 'extras', 'emails', 'settings'];
const STATUS = { pending: 'Waiting', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };
const shortDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

async function api(path, { method = 'GET', body, raw, type } = {}) {
  let r;
  try { r = await fetch(`/admin/api/${path}`, { method, headers: raw ? { 'Content-Type': type } : body ? { 'Content-Type': 'application/json' } : {}, body: raw || (body && JSON.stringify(body)) }); } catch { throw new Error('No connection. Nothing was saved.'); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== 'login') { if (dlg.open) dlg.close(); showLogin(); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something broke. Try again.'), { field: data.field });
  return data;
}
let timer;
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = `on${bad ? ' bad' : ''}`; if (dlg.open) dlg.append(t); else document.body.append(t); clearTimeout(timer); timer = setTimeout(() => { t.className = bad ? 'bad' : ''; }, bad ? 7000 : 3500); }
const mailMsg = (m) => (m.status === 'sent' ? ['email sent'] : [`email not sent: ${m.error}`, true]);

function showLogin() { $('#login').hidden = false; $('#app').hidden = true; }
$('#login form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; $('.err', f).textContent = '';
  try { await api('login', { method: 'POST', body: { email: f.email.value, password: f.password.value } }); f.reset(); await start(); } catch (err) { $('.err', f).textContent = err.message; }
});

async function start() { S = await api('state'); $('#login').hidden = true; $('#app').hidden = false; route(); }
async function reload() { S = await api('state'); render(); }
const tab = () => { const t = location.hash.slice(1).split('/')[0]; return TABS.includes(t) ? t : 'reservations'; };
function route() { render(); const [, id] = location.hash.slice(1).split('/'); if (id && tab() === 'reservations' && !dlg.open) openReservation(+id); }
addEventListener('hashchange', () => S && route());

function render() {
  const t = tab();
  const waiting = S.reservations.filter((r) => r.status === 'pending').length;
  const names = { reservations: 'Reservations', emails: 'Sent emails', settings: 'Settings', ...Object.fromEntries(Object.entries(S.schema).map(([k, d]) => [k, d.title])) };
  $('nav').innerHTML = `${TABS.map((k) => `<button data-tab="${k}" ${k === t ? 'aria-current="page"' : ''}>${names[k]}${k === 'reservations' && waiting ? `<span class="n" title="Waiting for you">${waiting}</span>` : ''}</button>`).join('')}<button data-logout>Log out</button>`;
  const off = S.mail === 'off' ? '<p class="note">Emails are not being sent yet. Add the email settings on your server (see README, "Turn on emails"). Bookings are still saved.</p>' : '';
  if (t === 'reservations') main.innerHTML = off + reservations();
  else if (t === 'emails') emails(off);
  else if (t === 'settings') settings(off);
  else list(t);
}
$('nav').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if ('logout' in b.dataset) { await api('logout', { method: 'POST', body: {} }).catch(() => {}); return showLogin(); }
  location.hash = b.dataset.tab; scrollTo(0, 0);
});

/* Reservations */
const FILTERS = { upcoming: ['Upcoming', (r) => r.date >= S.today && r.status !== 'cancelled'], pending: ['Waiting', (r) => r.status === 'pending'], confirmed: ['Confirmed', (r) => r.status === 'confirmed'], completed: ['Completed', (r) => r.status === 'completed'], cancelled: ['Cancelled', (r) => r.status === 'cancelled'], all: ['All', () => true] };
function found() {
  const q = query.toLowerCase();
  const rows = S.reservations.filter(FILTERS[filter][1]).filter((r) => !q || [r.code, r.name, r.email, r.phone, r.driver_name, r.car_name, r.pickup_place].join(' ').toLowerCase().includes(q));
  return filter === 'upcoming' ? rows.reverse() : rows;
}
function rowsHtml() {
  const rows = found();
  if (!rows.length) return `<p class="empty">${query ? 'No reservation matches your search.' : 'No reservations here. New bookings from the website appear in this list.'}</p>`;
  return `<table class="list"><thead><tr><th>Date</th><th>Customer</th><th>Car and driver</th><th>Stops</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${rows.map((r) => `<tr data-id="${r.id}"><td><button class="linkish">${shortDate(r.date)}</button><small>${esc(r.pickup_time)}, ${esc(r.code)}</small></td><td><b>${esc(r.name)}</b><small>${r.adults + r.children} people, ${esc(r.phone)}</small></td><td class="hide">${esc(r.car_name || 'No car')}<small>${esc(r.driver_name || 'No driver yet')}</small></td><td class="hide">${r.lines.filter((l) => l.kind === 'stop').length}</td><td class="num">${idr(r.total)}</td><td><span class="st ${r.status}">${STATUS[r.status]}</span></td></tr>`).join('')}</tbody></table>`;
}
function reservations() {
  return `<div class="head"><h1>Reservations</h1><div><button class="btn quiet" data-csv>Download as CSV</button></div></div>
  <div class="bar">${Object.entries(FILTERS).map(([k, [n, f]]) => `<button class="chip" data-f="${k}" aria-pressed="${k === filter}">${n} ${S.reservations.filter(f).length}</button>`).join('')}<input type="search" aria-label="Search reservations" placeholder="Search name, code, phone" value="${esc(query)}"></div><div id="rows">${rowsHtml()}</div>`;
}
function csv() {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+$/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const head = ['Code', 'Status', 'Date', 'Pickup time', 'Pickup place', 'Name', 'Email', 'Phone', 'Adults', 'Children', 'Car', 'Driver', 'Destinations', 'Total IDR', 'Customer notes', 'Admin notes', 'Booked at'];
  const rows = found().map((r) => [r.code, STATUS[r.status], r.date, r.pickup_time, r.pickup_place, r.name, r.email, r.phone, r.adults, r.children, r.car_name, r.driver_name, r.lines.filter((l) => l.kind === 'stop').map((l) => l.label).join('; '), r.total, r.notes, r.admin_notes, r.created_at]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `reservations-${S.today}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function openReservation(id) {
  let r;
  try { r = await api(`reservations/${id}`); } catch (e) { return toast(e.message, true); }
  const opt = (rows, cur, bad, none) => `${none ? `<option value="">${none}</option>` : ''}${rows.map((x) => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''} ${bad.includes(x.id) && x.id !== cur ? 'disabled' : ''}>${esc(x.name)}${x.seats ? ` (${x.seats} seats)` : ''}${bad.includes(x.id) && x.id !== cur ? ', not free' : ''}</option>`).join('')}`;
  const wa = r.phone.replace(/\D/g, '');
  const lines = [...r.lines, ...(r.adjustment ? [{ label: r.adjustment_note || 'Adjustment', detail: '', amount: r.adjustment }] : [])];
  dlg.innerHTML = `<form><div class="top"><div><h2>${esc(r.name)}</h2><span class="help">${esc(r.code)}, booked ${new Date(r.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></div><button type="button" class="btn quiet" data-close>Close</button></div><div class="body">
    <div class="actions"><span class="st ${r.status}">${STATUS[r.status]}</span>${r.status === 'pending' ? '<button type="button" class="btn" data-status="confirmed">Confirm and email customer</button>' : ''}${r.status === 'confirmed' ? '<button type="button" class="btn quiet" data-status="completed">Mark as completed</button>' : ''}${['pending', 'confirmed'].includes(r.status) ? '<button type="button" class="btn bad" data-status="cancelled">Cancel booking</button>' : '<button type="button" class="btn quiet" data-status="pending">Reopen</button>'}${r.status !== 'completed' ? '<button type="button" class="btn quiet" data-resend>Send email again</button>' : ''}</div>
    <dl class="facts"><div><dt>Phone</dt><dd>${esc(r.phone)} <a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a></dd></div><div><dt>Email</dt><dd><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></dd></div><div><dt>People</dt><dd>${r.adults} adults, ${r.children} children</dd></div><div><dt>Customer page</dt><dd><a href="/plesir-nusa-penida/booking/?${esc(r.token)}" target="_blank" rel="noopener">Open</a></dd></div>${r.notes ? `<div style="grid-column:1/-1"><dt>Customer notes</dt><dd style="white-space:pre-wrap">${esc(r.notes)}</dd></div>` : ''}</dl>
    <div class="grid"><label>Date<input type="date" name="date" value="${r.date}"></label><label>Pickup time<input type="time" name="pickup_time" value="${esc(r.pickup_time)}"></label><label class="full">Pickup place<input name="pickup_place" value="${esc(r.pickup_place)}"></label>
    <label>Car<select name="car_id">${opt(S.lists.cars, r.car_id, r.fullCars, r.car_id && r.car_name ? '' : 'Choose a car')}</select></label><label>Driver<select name="driver_id">${opt(S.lists.drivers, r.driver_id, r.busyDrivers, 'Not assigned')}</select></label>
    <label>Price change (IDR)<input name="adjustment" type="number" step="1" value="${r.adjustment}"><small>Use a minus for a discount</small></label><label>Reason shown to customer<input name="adjustment_note" value="${esc(r.adjustment_note)}"></label>
    <label class="full">Private notes<textarea name="admin_notes">${esc(r.admin_notes)}</textarea></label></div>
    <div class="sec"><h2>Price</h2><table>${lines.map((l) => `<tr><td>${esc(l.label)}<small>${esc(l.detail)}</small></td><td class="num">${l.amount ? idr(l.amount) : 'Included'}</td></tr>`).join('')}<tr class="sum"><td>Total</td><td class="num">${idr(r.total)}</td></tr></table></div>
    <div class="sec"><h2>Emails</h2>${r.emails.length ? `<table>${r.emails.map((m) => `<tr><td>${esc(m.subject)}<small>${esc(m.recipient)}, ${new Date(m.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small>${m.error ? `<small class="err">${esc(m.error)}</small>` : ''}</td><td class="num">${esc(m.status)}</td></tr>`).join('')}</table>` : '<p class="help">No emails yet.</p>'}</div>
    <p class="err" role="alert" style="margin-top:16px"></p></div><div class="end"><button class="btn">Save changes</button><button type="button" class="btn bad" data-del>Delete</button></div></form>`;
  if (!dlg.open) dlg.showModal();
  const f = $('form', dlg);
  const values = () => { const b = Object.fromEntries(new FormData(f)); if (!b.car_id) delete b.car_id; return b; };
  // Saves the form too, so a driver picked just before confirming is in the email.
  const save = async (status) => {
    $('.err[role]', f).textContent = '';
    try {
      const { mail } = await api(`reservations/${id}`, { method: 'PUT', body: { ...values(), ...(status && { status }) } });
      await reload(); await openReservation(id);
      const [m, bad] = mail ? mailMsg(mail) : [''];
      toast(status ? `Booking is now ${STATUS[status].toLowerCase()}${m ? `, ${m}` : ''}` : r.status === 'confirmed' ? 'Changes saved. Use "Send email again" to send the customer the new details' : 'Changes saved', bad);
    } catch (e) { $('.err[role]', f).textContent = e.message; $('.err[role]', f).scrollIntoView({ block: 'center' }); }
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  f.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('close' in b.dataset) dlg.close();
    if (b.dataset.status) {
      if (b.dataset.status === 'cancelled' && !await ask(b, 'Cancel and email customer?')) return;
      if (b.dataset.status === 'confirmed' && !f.driver_id.value && !await ask(b, 'No driver chosen. Confirm anyway?')) return;
      b.disabled = true; await save(b.dataset.status); b.disabled = false;
    }
    if ('resend' in b.dataset) { b.disabled = true; try { const { mail } = await api(`reservations/${id}/email`, { method: 'POST', body: {} }); await openReservation(id); const [m, bad] = mailMsg(mail); toast(m[0].toUpperCase() + m.slice(1), bad); } catch (err) { toast(err.message, true); } b.disabled = false; }
    if ('del' in b.dataset && await ask(b, 'Delete for good?')) { try { await api(`reservations/${id}`, { method: 'DELETE' }); dlg.close(); await reload(); toast('Reservation deleted'); } catch (err) { toast(err.message, true); } }
  });
}
// First click changes the button into the question, second click does it.
function ask(b, q) {
  if (b.dataset.sure) return Promise.resolve(true);
  const old = b.textContent; b.dataset.sure = 1; b.textContent = q;
  setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = old; } }, 4000);
  return Promise.resolve(false);
}
dlg.addEventListener('close', () => { document.body.append($('#toast')); dlg.innerHTML = ''; if (location.hash.includes('/')) history.replaceState(null, '', `#${tab()}`); });

/* Lists */
const priceOf = (t, x) => (t === 'cars' ? idr(x.price) : t === 'drivers' ? (x.fee ? `+ ${idr(x.fee)}` : 'Included') : t === 'trips' ? '' : idr(x.price_adult || x.price_group));
const about = (t, x) => ({ destinations: () => x.region, cars: () => `${x.type}, ${x.seats} seats, ${x.units} available`, drivers: () => x.languages, extras: () => x.description, trips: () => x.destination_ids.map((id) => S.lists.destinations.find((d) => d.id === id)?.name).filter(Boolean).join(', ') })[t]();
function list(t) {
  const d = S.schema[t]; const pics = d.fields.some((f) => f.name === 'image');
  main.innerHTML = `<div class="head"><h1>${d.title}</h1><div><button class="btn" data-new>Add ${d.one}</button></div></div>${S.lists[t].length ? `<table class="list ${pics ? 'pics' : ''}"><thead><tr>${pics ? '<th>Photo</th>' : ''}<th>Name</th><th class="num">${t === 'trips' ? '' : t === 'cars' ? 'Per day' : t === 'drivers' ? 'Extra fee' : 'Per adult'}</th><th class="hide">On website</th></tr></thead><tbody>${S.lists[t].map((x) => `<tr data-id="${x.id}">${pics ? `<td><img class="thumb" src="${esc(photo(x.image, 160, 120))}" alt="" loading="lazy"></td>` : ''}<td><button class="linkish">${esc(x.name)}</button><small>${esc(about(t, x))}${x.active ? '' : ' (hidden)'}</small></td><td class="num">${priceOf(t, x)}</td><td class="hide">${x.active ? 'Yes' : 'Hidden'}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">Nothing here yet. Add your first ${d.one}.</p>`}`;
}
function field(f, v) {
  const help = f.help ? `<small>${esc(f.help)}</small>` : '';
  const n = `name="${f.name}"`;
  switch (f.type) {
    case 'bool': return `<label class="check"><input type="checkbox" ${n} ${v && v !== '0' ? 'checked' : ''}><span>${f.label}${help}</span></label>`;
    case 'textarea': case 'dates': return `<label class="full">${f.label}<textarea ${n}>${esc(v)}</textarea>${help}</label>`;
    case 'select': return `<label>${f.label}<select ${n}>${f.options.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>${help}</label>`;
    case 'money': return `<label>${f.label} (IDR)<input ${n} type="number" min="0" step="1" inputmode="numeric" value="${v ?? 0}">${help}</label>`;
    case 'int': return `<label>${f.label}<input ${n} type="number" min="0" step="1" inputmode="numeric" value="${v ?? 0}">${help}</label>`;
    case 'real': return `<label>${f.label}<input ${n} inputmode="text" value="${v ?? ''}">${help}</label>`;
    case 'destinations': return `<div class="full"><span style="font-weight:600;font-size:15px">${f.label}</span><div class="checks">${S.lists.destinations.map((d) => `<label class="check"><input type="checkbox" ${n} value="${d.id}" ${(v || []).includes(d.id) ? 'checked' : ''}><span>${esc(d.name)}</span></label>`).join('')}</div></div>`;
    case 'image': return `<div class="full"><span style="font-weight:600;font-size:15px">${f.label}</span><div class="photo"><img src="${esc(photo(v, 300, 216))}" alt=""><div><label>Upload from your device<input type="file" accept="image/jpeg,image/png,image/webp" data-upload></label><label style="margin-top:12px">Or paste a photo link<input ${n} value="${esc(v)}" placeholder="https://"></label></div></div></div>`;
    default: return `<label>${f.label}<input ${n} value="${esc(v)}" ${f.required ? 'required' : ''}>${help}</label>`;
  }
}
function collect(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'destinations') out[f.name] = $$(`[name="${f.name}"]:checked`, form).map((i) => +i.value);
    else { const i = $(`[name="${f.name}"]`, form); out[f.name] = f.type === 'bool' ? i.checked : i.value.trim(); }
  }
  return out;
}
function openItem(t, id) {
  const d = S.schema[t]; const x = S.lists[t].find((r) => r.id === id);
  dlg.innerHTML = `<form><div class="top"><h2>${x ? esc(x.name) : `Add ${d.one}`}</h2><button type="button" class="btn quiet" data-close>Close</button></div><div class="body"><div class="grid">${d.fields.map((f) => field(f, x ? x[f.name] : f.name === 'sort' ? S.lists[t].length + 1 : f.def ?? '')).join('')}</div><p class="err" role="alert" style="margin-top:16px"></p></div><div class="end"><button class="btn">${x ? 'Save changes' : `Add ${d.one}`}</button>${x ? '<button type="button" class="btn bad" data-del>Delete</button>' : ''}</div></form>`;
  dlg.showModal();
  const f = $('form', dlg); const err = $('.err', f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const b = $('.end .btn', f); b.disabled = true;
    try { await api(`lists/${t}${x ? `/${id}` : ''}`, { method: x ? 'PUT' : 'POST', body: collect(f, d.fields) }); dlg.close(); await reload(); toast(x ? 'Changes saved' : `${d.one[0].toUpperCase()}${d.one.slice(1)} added`); } catch (ex) { err.textContent = ex.message; $(`[name="${ex.field}"]`, f)?.focus(); }
    b.disabled = false;
  });
  f.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('close' in b.dataset) dlg.close();
    if ('del' in b.dataset && await ask(b, 'Delete for good?')) { try { await api(`lists/${t}/${id}`, { method: 'DELETE' }); dlg.close(); await reload(); toast('Deleted'); } catch (ex) { err.textContent = ex.message; } }
  });
  $('[data-upload]', f)?.addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    err.textContent = '';
    try {
      const blob = await shrink(file);
      const { url } = await api('images', { method: 'POST', raw: blob, type: blob.type });
      f.image.value = url; $('.photo img', f).src = url; toast('Photo uploaded. Save to use it');
    } catch (ex) { err.textContent = ex.message; }
  });
  f.image?.addEventListener('change', () => { $('.photo img', f).src = photo(f.image.value, 300, 216); });
}
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This photo cannot be read. Use a JPG, PNG or WebP file.'); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => { c.toBlob(ok, 'image/jpeg', 0.84); });
}

/* Emails and settings */
async function emails(off) {
  main.innerHTML = `${off}<div class="head"><h1>Sent emails</h1></div>`;
  const rows = await api('emails').catch(() => []);
  if (tab() !== 'emails') return;
  main.insertAdjacentHTML('beforeend', rows.length ? `<table class="list"><thead><tr><th>Subject</th><th class="hide">To</th><th class="hide">When</th><th>Result</th></tr></thead><tbody>${rows.map((m) => `<tr><td>${esc(m.subject)}${m.error ? `<small class="err">${esc(m.error)}</small>` : ''}</td><td class="hide">${esc(m.recipient)}</td><td class="hide">${new Date(m.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>${esc(m.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No emails yet.</p>');
}
function settings(off) {
  const fields = Object.entries(S.settingsSchema).map(([name, d]) => ({ name, ...d }));
  main.innerHTML = `${off}<div class="head"><h1>Settings</h1></div><form class="settings" id="set">${fields.map((f) => field(f, S.settings[f.name])).join('')}<p class="err" role="alert"></p><div><button class="btn">Save settings</button></div></form>
  <div class="settings"><h2>Email check</h2><p>Sends a test email to ${esc(S.admin.includes('@') ? S.admin : S.settings.notify_email || 'the address in "Send new booking alerts to"')}.</p><div><button class="btn quiet" data-test>Send test email</button></div></div>
  <form class="settings" id="pw"><h2>Change password</h2><label>Current password<input type="password" name="current" autocomplete="current-password" required></label><label>New password<input type="password" name="next" autocomplete="new-password" minlength="10" required><small>At least 10 characters</small></label><p class="err" role="alert"></p><div><button class="btn quiet">Change password</button></div></form>`;
  $('#set').addEventListener('submit', async (e) => { e.preventDefault(); const er = $('.err', e.target); er.textContent = ''; try { S.settings = (await api('settings', { method: 'PUT', body: collect(e.target, fields) })).settings; toast('Settings saved'); } catch (ex) { er.textContent = ex.message; } });
  $('#pw').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; $('.err', f).textContent = ''; try { await api('password', { method: 'POST', body: { current: f.current.value, next: f.next.value } }); f.reset(); toast('Password changed'); } catch (ex) { $('.err', f).textContent = ex.message; } });
}

main.addEventListener('click', async (e) => {
  const b = e.target.closest('button, tr'); if (!b) return;
  if (b.dataset.f) { filter = b.dataset.f; render(); return; }
  if ('csv' in b.dataset) return csv();
  if ('new' in b.dataset) return openItem(tab());
  if ('test' in b.dataset) { b.disabled = true; const m = await api('test-email', { method: 'POST', body: {} }).catch((x) => ({ error: x.message })); b.disabled = false; const [t, bad] = mailMsg(m); return toast(t[0].toUpperCase() + t.slice(1), bad); }
  const id = +e.target.closest('tr')?.dataset.id;
  if (id) (tab() === 'reservations' ? openReservation(id) : openItem(tab(), id));
});
main.addEventListener('input', (e) => { if (e.target.type === 'search') { query = e.target.value; $('#rows').innerHTML = rowsHtml(); } });
start().catch(showLogin);
