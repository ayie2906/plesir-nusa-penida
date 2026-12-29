import { $, $$, api, clearPlan, esc, footer, hours, idr, isSample, loadPlan, photo, savePlan, steppers } from './common.js?v=my82a5rx';
import { dayMinutes, quote } from './pricing.js?v=my82a5rx';
import { drawMap } from './map.js?v=my82a5rx';

const form = $('#plan');
const plan = loadPlan();
const cat = await api('/api/catalog').catch((e) => { form.innerHTML = `<p class="err">${esc(e.message)}</p>`; throw e; });
let busy = { fullCars: [], busyDrivers: [] };
let busyFor = '';

form.date.min = cat.earliest;
for (const k of ['date', 'adults', 'children', 'name', 'email', 'phone', 'pickup_time', 'pickup_place', 'notes']) if (plan[k] !== undefined && plan[k] !== '') form[k].value = plan[k];
if (form.date.value && form.date.value < cat.earliest) form.date.value = '';

const has = (list, id) => list.some((x) => x.id === id);
const chosen = new Set(plan.stops.filter((id) => has(cat.destinations, id)));
const extra = new Set(plan.extras.filter((id) => has(cat.extras, id)));
const per = (x) => (x.price_adult ? `<small>per adult</small>` : x.price_group ? '<small>per booking</small>' : '');

$('#stops').innerHTML = cat.destinations.map((d) => `<label class="opt"><input type="checkbox" name="stop" value="${d.id}" ${chosen.has(d.id) ? 'checked' : ''}><img src="${esc(photo(d.image, 260, 210))}" alt="" loading="lazy">
  <span><h3>${esc(d.name)}</h3><p>${esc(d.region)} side, about ${d.duration_min} minutes there.</p>${d.tip ? `<p class="tip">${esc(d.tip)}</p>` : ''}</span><span class="price"><span>${d.price_adult ? idr(d.price_adult) : 'Free'}${per(d)}</span><span class="mark"></span></span></label>`).join('');
$('#cars').innerHTML = cat.cars.map((c) => `<label class="opt"><input type="radio" name="car" value="${c.id}" ${plan.car === c.id ? 'checked' : ''}><img src="${esc(photo(c.image, 260, 210))}" alt="" loading="lazy">
  <span><h3>${esc(c.name)}</h3><p>${esc(c.type)}, up to ${c.seats} people. ${esc(c.description)}</p><p class="why"></p></span><span class="price"><span>${idr(c.price)}<small>per day</small></span><span class="mark"></span></span></label>`).join('');
$('#drivers').innerHTML = `<label class="opt person"><input type="radio" name="driver" value="" checked><span class="face" aria-hidden="true">?</span><span><h3>Any driver</h3><p>We choose whoever is free on your date.</p></span><span class="price"><span>Included</span><span class="mark"></span></span></label>` + cat.drivers.map((d) => `<label class="opt person"><input type="radio" name="driver" value="${d.id}" ${plan.driver === d.id ? 'checked' : ''}>${d.image ? `<img class="face" style="width:60px;height:60px;border-radius:50%" src="${esc(photo(d.image, 160, 160, true))}" alt="">` : `<span class="face" aria-hidden="true">${esc(d.name[0])}</span>`}
  <span><h3>${esc(d.name)}</h3><p>${esc(d.bio)} Speaks ${esc(d.languages)}.${isSample(d.image) ? ' Sample photo.' : ''}</p><p class="why"></p></span><span class="price"><span>${d.fee ? `+ ${idr(d.fee)}` : 'Included'}</span><span class="mark"></span></span></label>`).join('');
$('#extras').innerHTML = cat.extras.map((x) => `<label class="opt noimg"><input type="checkbox" name="extra" value="${x.id}" ${extra.has(x.id) ? 'checked' : ''}><span><h3>${esc(x.name)}</h3><p>${esc(x.description)}</p></span><span class="price"><span>${idr(x.price_adult || x.price_group)}${per(x)}</span><span class="mark"></span></span></label>`).join('');
$('#s-extras').hidden = !cat.extras.length;

function toggle(id) { const b = $(`[name=stop][value="${id}"]`); b.checked = !b.checked; update(); }

function read() {
  const ids = (n) => $$(`[name=${n}]:checked`).map((i) => +i.value);
  return {
    date: form.date.value, adults: +form.adults.value, children: +form.children.value, stops: ids('stop'), extras: ids('extra'),
    car: +$('[name=car]:checked')?.value || null, driver: +$('[name=driver]:checked')?.value || null,
    name: form.name.value, email: form.email.value, phone: form.phone.value, pickup_time: form.pickup_time.value, pickup_place: form.pickup_place.value, notes: form.notes.value,
  };
}

function limits() {
  const n = +form.adults.value + +form.children.value;
  for (const c of cat.cars) {
    const i = $(`[name=car][value="${c.id}"]`);
    const why = busy.fullCars.includes(c.id) ? 'Fully booked on your date.' : n > c.seats ? `Too small for ${n} people.` : '';
    i.disabled = !!why; if (why) i.checked = false;
    $('.why', i.parentElement).textContent = why;
  }
  for (const d of cat.drivers) {
    const i = $(`[name=driver][value="${d.id}"]`);
    const why = busy.busyDrivers.includes(d.id) ? 'Not free on your date.' : '';
    i.disabled = !!why;
    if (why && i.checked) $('[name=driver][value=""]').checked = true;
    $('.why', i.parentElement).textContent = why;
  }
}

function update() {
  limits();
  const p = read();
  savePlan(p);
  const pick = (list, ids) => list.filter((x) => ids.includes(x.id));
  const stops = pick(cat.destinations, p.stops); const extras = pick(cat.extras, p.extras);
  const car = cat.cars.find((c) => c.id === p.car); const driver = cat.drivers.find((d) => d.id === p.driver);
  const q = quote({ car, driver, stops, extras, adults: p.adults, children: p.children });
  for (const id of ['#map', '#map-m']) drawMap($(id), { stops: cat.destinations, chosen: p.stops, onToggle: toggle, title: 'Map of Nusa Penida. Tap a pin to add or remove a stop' });
  const min = dayMinutes(stops, extras);
  const max = +cat.settings.day_hours;
  $('.day').textContent = stops.length ? `About ${hours(min)} from and back to the harbour, with driving` : 'Tap the pins or the list to build your route.';
  $('.warn').hidden = min <= max * 60;
  $('.warn').textContent = `This is longer than the ${max} hours included. Remove a stop, or tell us in the notes and we will suggest a plan.`;
  $('.panel .bill').innerHTML = (q.lines.length ? '' : '<tr><td>Nothing chosen yet</td><td></td></tr>') + q.lines.map((l) => `<tr><td>${esc(l.label)}<small>${esc(l.detail)}</small></td><td>${l.amount ? idr(l.amount) : 'Included'}</td></tr>`).join('') + (car || !q.lines.length ? '' : '<tr><td>Car and driver<small>Choose a car to see the full price</small></td><td></td></tr>') + `<tr class="sum"><td>Total</td><td>${idr(q.total)}</td></tr>`;
  $('#mdock').hidden = !q.lines.length || wide.matches || summarySeen;
  $('#mdock b').textContent = idr(q.total);
  $('#mdock small').textContent = `${stops.length} stop${stops.length === 1 ? '' : 's'}${car ? `, ${car.name}` : ', no car yet'}`;
}

const wide = matchMedia('(min-width: 1001px)');
let summarySeen = false;
new IntersectionObserver(([e]) => { summarySeen = e.isIntersecting; update(); }).observe($('#summary'));
wide.addEventListener('change', update);

async function checkDate() {
  const d = form.date.value;
  if (d === busyFor) return;
  busyFor = d;
  if (!d || d < cat.earliest) busy = { fullCars: [], busyDrivers: [] };
  else { try { const got = await api(`/api/availability?date=${d}`); if (busyFor === d) busy = got; } catch { /* the server checks again on submit */ } }
  update();
}

const mark = (field) => {
  $$('[aria-invalid]', form).forEach((i) => i.removeAttribute('aria-invalid'));
  if (!field) return;
  const el = form[field] instanceof Element ? form[field] : null;
  if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } else $(`#s-${field}`)?.scrollIntoView({ block: 'start' });
};
const show = (msg) => { $('.err', form).hidden = !msg; $('.err', form).textContent = msg || ''; };

steppers(form, update);
form.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); update(); });
form.date.addEventListener('change', checkDate);
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = read();
  const b = $('button.wide', form);
  b.disabled = true; b.textContent = 'Sending request'; show(''); mark();
  try {
    const { token } = await api('/api/reservations', { ...p, destinations: p.stops, website: form.website.value });
    clearPlan();
    location.href = `/plesir-nusa-penida/booking/?${token}`;
  } catch (err) {
    show(err.message); mark(err.field);
    b.disabled = false; b.textContent = 'Send booking request';
    if (err.status === 409) { busyFor = ''; checkDate(); }
  }
});

footer(cat); update(); checkDate();
