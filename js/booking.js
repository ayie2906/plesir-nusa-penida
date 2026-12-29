import { $, api, esc, footer, idr, longDate } from './common.js?v=my82carb';
import { drawMap } from './map.js?v=my82carb';

const cat = await api('/api/catalog').catch(() => null);
if (cat) footer(cat);
try {
  const r = await api(`/api/bookings/${encodeURIComponent(location.search.slice(1).split('&')[0])}`);
  const [h, t] = {
    pending: ['We received your request', 'We are checking the car and driver for your date. You will get an email when your trip is confirmed. This page updates too, so you can keep the link.'],
    confirmed: ['Your trip is confirmed', 'Everything is set. Show this page or your email to the driver.'],
    completed: ['Thanks for travelling with us', 'This trip is complete.'],
    cancelled: ['This booking is cancelled', 'If this is a surprise, contact us and quote your booking code.'],
  }[r.status];
  const people = `${r.adults} adult${r.adults === 1 ? '' : 's'}${r.children ? `, ${r.children} child${r.children === 1 ? '' : 'ren'}` : ''}`;
  const facts = [['Booking code', r.code], ['Date', longDate(r.date)], ['Pickup', `${r.pickup_time}, ${r.pickup_place}`], ['People', people], ['Car', r.car_name || 'To be arranged'], ['Driver', r.driver_name ? [r.driver_name, r.driver_phone].filter(Boolean).join(', ') : 'We will tell you before the trip']];
  const lines = [...r.lines, ...(r.adjustment ? [{ label: r.adjustment_note || 'Adjustment', detail: '', amount: r.adjustment }] : [])];
  $('#ticket').innerHTML = `<h1>${h}</h1><p class="lead">${t}</p><dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    <table class="bill">${lines.map((l) => `<tr><td>${esc(l.label)}<small>${esc(l.detail)}</small></td><td>${l.amount ? idr(l.amount) : 'Included'}</td></tr>`).join('')}<tr class="sum"><td>Total</td><td>${idr(r.total)}</td></tr></table><svg class="map noprint"></svg>
    <p class="noprint" style="margin-top:26px"><button class="btn line" id="print">Print this page</button></p>`;
  $('#print').addEventListener('click', () => print());
  if (cat) drawMap($('#ticket .map'), { stops: cat.destinations, chosen: r.stop_ids, title: 'Your route' });
} catch (e) {
  $('#ticket').innerHTML = `<h1>Booking not found</h1><p class="lead">${esc(e.message)}</p><p style="margin-top:24px"><a class="btn" href="/plesir-nusa-penida/plan">Plan your day</a></p>`;
}
