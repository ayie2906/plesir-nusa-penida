import { $, $$, api, esc, footer, hours, idr, isSample, loadPlan, photo, savePlan, steppers } from './common.js?v=my82carb';
import { dayMinutes, quote, routeOrder } from './pricing.js?v=my82carb';
import { drawMap } from './map.js?v=my82carb';

const plan = loadPlan();
const f = $('#start');
if (plan.date) f.date.value = plan.date;
$('#adults').value = plan.adults; $('#children').value = plan.children;
const keep = () => { Object.assign(plan, { date: f.date.value, adults: +$('#adults').value, children: +$('#children').value }); savePlan(plan); };
steppers(f, keep);
f.addEventListener('change', keep);
f.addEventListener('submit', (e) => { e.preventDefault(); keep(); location.href = '/plesir-nusa-penida/plan'; });

const cat = await api('/api/catalog').catch((e) => { $('.places').innerHTML = `<p class="err">${esc(e.message)}</p>`; throw e; });
f.date.min = cat.earliest;
const byId = (id) => cat.destinations.find((d) => d.id === id);
plan.stops = plan.stops.filter(byId);

function dock() {
  const n = plan.stops.length;
  $('.dock').hidden = !n;
  document.body.style.paddingBottom = n ? '84px' : '';
  if (!n) return;
  $('.dock b').textContent = `${n} destination${n === 1 ? '' : 's'} chosen`;
  $('.dock small').textContent = `About ${hours(dayMinutes(plan.stops.map(byId)))} with driving`;
}
const buttons = () => $$('.add').forEach((b) => { const on = plan.stops.includes(+b.dataset.id); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Added' : 'Add'; });

$('#triplist').innerHTML = cat.trips.map((t) => {
  const stops = routeOrder(t.destination_ids.map(byId));
  const { total } = quote({ stops, extras: [], adults: 1, children: 0 });
  return `<article class="trip"><ol class="strip" style="--n:${stops.length}">${stops.map((s) => `<li><img src="${esc(photo(s.image, 560, 760))}" alt="" loading="lazy"><span>${esc(s.name)}</span></li>`).join('')}</ol>
    <div class="about"><svg class="map" data-t="${t.id}"></svg><div class="txt"><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p></div>
    <dl><div><dt>Whole day</dt><dd>About ${hours(dayMinutes(stops))}</dd></div><div><dt>Entrance fees</dt><dd>${idr(total)} per adult</dd></div></dl><button class="btn" data-trip="${t.id}">Use this route</button></div></article>`;
}).join('');
cat.trips.forEach((t) => drawMap($(`svg[data-t="${t.id}"]`), { stops: cat.destinations, chosen: t.destination_ids, title: `Route map, ${t.name}` }));
$('#trips').hidden = !cat.trips.length;
$('#triplist').addEventListener('click', (e) => {
  const id = +e.target.dataset?.trip; if (!id) return;
  plan.stops = cat.trips.find((t) => t.id === id).destination_ids; keep(); location.href = '/plesir-nusa-penida/plan';
});

const regions = ['All', ...new Set(cat.destinations.map((d) => d.region))];
$('.tabs').innerHTML = regions.map((r, i) => `<button type="button" aria-pressed="${!i}" data-r="${esc(r)}">${esc(r)}</button>`).join('');
$('.tabs').addEventListener('click', (e) => {
  const r = e.target.dataset.r; if (!r) return;
  $$('.tabs button').forEach((b) => b.setAttribute('aria-pressed', b === e.target));
  places(r);
});
function places(r) {
  $('.places').innerHTML = cat.destinations.filter((d) => r === 'All' || d.region === r).map((d) => `<article class="place"><img src="${esc(photo(d.image, 900, 720))}" alt="${esc(d.name)}" loading="lazy">
  <div class="cap"><h3>${esc(d.name)}</h3><p>${esc(d.description)}</p><div class="foot"><div><b>${d.price_adult ? idr(d.price_adult) : 'Free'}</b><small>per adult${d.price_child !== d.price_adult ? `, ${idr(d.price_child)} per child` : ''}</small></div><button type="button" class="add" data-id="${d.id}" aria-label="Add ${esc(d.name)}"></button></div></div></article>`).join('');
  buttons();
}
places('All');
$('.places').addEventListener('click', (e) => {
  const id = +e.target.dataset?.id; if (!id) return;
  plan.stops = plan.stops.includes(id) ? plan.stops.filter((x) => x !== id) : [...plan.stops, id];
  keep(); buttons(); dock();
});

$('.cars').innerHTML = cat.cars.map((c) => `<article class="car"><div class="pic"><img src="${esc(photo(c.image, 480, 480))}" alt="" loading="lazy"></div><h3>${esc(c.name)}</h3><p>${esc(c.type)}, up to ${c.seats} people. ${esc(c.description)}</p><b>${idr(c.price)}</b></article>`).join('');
$('.crew ul').innerHTML = cat.drivers.map((d) => `<li><div class="pic">${d.image ? `<img src="${esc(photo(d.image, 480, 560, true))}" alt="${esc(d.name)}" loading="lazy">${isSample(d.image) ? '<span class="sample">Sample photo</span>' : ''}` : `<span class="initial" aria-hidden="true">${esc(d.name[0])}</span>`}</div><h3>${esc(d.name)}</h3><p>${esc(d.bio)}</p><p class="lang">${esc(d.languages)}</p><b>${d.fee ? `+ ${idr(d.fee)} per day` : 'Included in the car price'}</b></li>`).join('');

const car = cat.cars[0]; const trip = cat.trips[0];
if (car && trip) {
  const q = quote({ car, stops: trip.destination_ids.map(byId), extras: [], adults: 2, children: 0 });
  $('#exintro').textContent = `An example: two adults, ${trip.name.replace(/^The /, 'the ')}, in a ${car.name}.`;
  $('#example').innerHTML = `${q.lines.map((l) => `<tr><td>${esc(l.label)}<small>${esc(l.detail)}</small></td><td>${l.amount ? idr(l.amount) : 'Included'}</td></tr>`).join('')}<tr class="sum"><td>Total for two</td><td>${idr(q.total)}</td></tr>`;
}
const s = cat.settings;
$('#faq').innerHTML = [
  ['Do I pay online?', 'No. You send a booking request, we check the car and driver, and you get a confirmation by email.'],
  ['How long is a day?', `The car price covers up to ${esc(s.day_hours)} hours. The planner estimates your day, so you can see if your list fits.`],
  ['Can I see the east and the west in one day?', 'Yes, with two or three stops. The roads are slow, so most people enjoy one side per day more.'],
  ['Why do some places share a ticket?', 'Diamond Beach and Atuh Beach use the same entrance. If you choose both, you pay once.'],
  ['What do the entrance fees go to?', 'Since 2026 the regency collects a levy at each main site on the island. Other places are run by local villages, which set their own fee.'],
  ['How do I get to the island?', 'Fast boats leave from Sanur and take about 45 minutes. You can add return tickets as an extra.'],
].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');

footer(cat); buttons(); dock();
if (location.hash) $(location.hash)?.scrollIntoView();
