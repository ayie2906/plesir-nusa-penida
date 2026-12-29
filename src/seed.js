// Starting content. Prices were checked online on 29 December 2026; sources are in docs/PRICE-RESEARCH.md.
// Drivers are samples. Everything here can be edited in the admin.
const u = (id) => `https://images.unsplash.com/${id}`;
const levy = 'Official levy since Aug/Sep 2026 (One Gate One Destination): 25,000 adult, 15,000 child.';

const destinations = [
  ['Kelingking Beach', 'West', 'The T-Rex headland, seen from the clifftop path. The beach below is a long, steep climb down and back.', 'The viewpoint is easy. The climb down takes most people over an hour return.', 25000, 15000, '', 75, -8.7508, 115.4742, 'photo-1758914312131-1b2719fd1d75', 'Giri Shankar', levy],
  ['Broken Beach', 'West', 'A round cove with a natural rock arch that lets the sea in. You walk the full circle around the rim.', 'Flat walk with little shade. No swimming.', 25000, 15000, '', 40, -8.7330, 115.4512, 'photo-1604500693431-647f9e76dafc', 'Polina Kuzovkova', levy],
  ["Angel's Billabong", 'West', 'A clear rock pool at the edge of the cliff, a few minutes on foot from Broken Beach.', 'Best at low tide. Stay out of the pool when waves come over the edge.', 25000, 15000, '', 30, -8.7345, 115.4494, 'photo-1675821422127-1c5a50371def', 'Rustam Effendy', levy],
  ['Crystal Bay', 'West', 'A palm-lined beach close to the harbour, good for a swim and for sunset.', 'Currents can be strong further out.', 25000, 15000, '', 60, -8.7153, 115.4580, 'photo-1646715589840-8d33f1e421e7', 'Michael Tri Wijaya', levy],
  ['Paluang Cliff', 'West', 'The side view of Kelingking, with wooden platforms and a temple with car-shaped shrines nearby.', 'Quieter than the main Kelingking viewpoint.', 30000, 30000, '', 30, -8.7462, 115.4683, 'photo-1564092566747-4dd00afb59c8', 'Nate Johnston', 'Photo spot fee of 30,000 per person listed on a tour page. No child price found.'],
  ['Tembeling Beach and Forest', 'South', 'A forest path to two spring-fed pools, then a small beach under a rock arch.', 'The road down is very steep. A local motorbike taxi costs about 75,000 to 100,000 per person return, paid there.', 10000, 10000, '', 90, -8.7707, 115.4948, 'photo-1645385242655-c9c8a8efde12', 'Alawadhi', '10,000 entrance plus 5,000 parking in two guides.'],
  ['Peguyangan Waterfall', 'South', 'Blue steel stairs down the cliff to a holy spring and natural pools above the sea.', 'Steep, exposed stairs. A sarong is required.', 15000, 15000, '', 90, -8.7813, 115.5195, 'photo-1634337255380-71607bf6aac4', 'We Do Creative Films', '15,000 including sarong rental (2026 guide). No child price found.'],
  ['Diamond Beach', 'East', 'White stairs cut into the cliff, pointed rocks in the water and a line of palms on the sand.', 'The last part of the stairs has a rope. The beach can disappear at high tide.', 45000, 45000, 'diamond-atuh', 75, -8.7712, 115.6200, 'photo-1577949269674-517f978815cf', 'Sebastien Vantroyen', 'Guides list 35,000, 45,000 and 50,000. Seeded at 45,000 (2026 guide). Ticket covers Atuh too.'],
  ['Atuh Beach', 'East', 'A sheltered bay with rock arches offshore, next to Diamond Beach.', 'Swim at high tide. Low tide exposes the reef.', 45000, 45000, 'diamond-atuh', 60, -8.7738, 115.6222, 'photo-1634337385991-9c28ad464e88', 'We Do Creative Films', 'Same entrance and ticket as Diamond Beach.'],
  ['Thousand Islands Viewpoint', 'East', 'Small green islands in deep blue water, and the well-known Molenteng tree house.', 'Photos inside the tree house cost about 75,000 extra, paid there.', 25000, 15000, '', 45, -8.7795, 115.6150, 'photo-1583022725197-4dc56058caaf', 'Tom Bixler', levy + ' Tree house photo fee is separate.'],
  ['Teletubbies Hill', 'East', 'Rows of small round hills in the middle of the island. Greenest from January to April.', 'A short photo stop on the way east.', 25000, 15000, '', 25, -8.7640, 115.5870, 'photo-1641737144621-8c62605b4353', 'Karloman Mahardika', levy],
  ['Goa Giri Putri', 'North', 'A large cave temple. You enter through a gap in the rock, then the cave opens up.', 'About 100 steps up. This is an active temple, so wear a sarong and cover your shoulders.', 50000, 50000, '', 60, -8.7090, 115.5860, 'photo-1655289112263-edd3bf75bbdd', 'Reena Yadav', 'Fixed 50,000 per person per nusapenida.org. Older guides mention a donation of 10,000 to 20,000.'],
];

const cars = [
  ['Toyota Avanza', 'Compact MPV', 5, 600000, 2, 'The standard car on the island. Fits couples, small families and narrow roads.', 'photo-1753805122914-6366c65a4877', 'Zoshua Colah', 'infonusapenidatour.com charges 600,000 per car, max 8 hours, with driver, fuel and parking. Wider market: 550,000 to 900,000.'],
  ['Toyota Innova', 'Family MPV', 6, 900000, 1, 'More legroom and a smoother ride for longer days.', 'photo-1627927141576-0256f4c21ab1', 'Jay Kasana', 'Estimate between the Avanza and the premium SUV price.'],
  ['Toyota Fortuner', 'SUV', 5, 1050000, 1, 'High ground clearance for the rough roads in the south.', 'photo-1664783856972-ac9922d7b2d3', 'Devan Mnn', 'Klook premium car (Innova, Fortuner, Pajero) from about US$65.'],
  ['Toyota Hiace', 'Minibus', 12, 1400000, 1, 'One vehicle for groups, with space for bags.', 'photo-1650807486050-a142ea418b19', 'Visual Karsa', 'Estimate. Bali mainland price is about 1,300,000; no Nusa Penida price found.'],
];

const drivers = [
  ['Wayan', 'English, Indonesian', 'Knows the west coast well and starts early to stay ahead of the day-trip crowds.', 0, 'photo-1667722341972-3cd923cb3260', 'George Dagerotip'],
  ['Made', 'English, Indonesian', 'Calm driver, good with children and older guests.', 0, 'photo-1710563849800-73af5bfc9f36', 'Polina Kuzovkova'],
  ['Nyoman', 'English, Indonesian', 'Prefers the east and the quiet inland roads.', 0, 'photo-1516011362164-3095a82b0af9', 'Gede Adhiputra'],
  ['Ketut', 'English, Indonesian', 'Joins you at each stop and takes your photos.', 100000, 'photo-1709211053237-a677db15b48f', 'Abidin Zammi'],
];

const extras = [
  ['Return fast boat, Sanur to Nusa Penida', 'Public fast boat, about 45 minutes each way.', 350000, 350000, 0, 0, 'One way is listed at 150,000 to 300,000.'],
  ['Shared snorkelling trip', 'Three or four spots, usually Manta Bay, Crystal Bay, Gamat Bay and Wall Point. Gear included. Mantas are common but never guaranteed.', 500000, 500000, 0, 180, 'Listings start around US$31 to US$55. A marine area fee of 100,000 per person may apply on top.'],
  ['Lunch at a local restaurant', 'A main dish and a drink on your route.', 100000, 75000, 0, 60, 'Cafes list 80,000 to 150,000 per dish.'],
  ['Island entry fee', 'For visitors from outside Indonesia. Skip it if your boat ticket already includes it.', 25000, 15000, 0, 0, '25,000 adult, 15,000 child.'],
];

export async function seed(db) {
  let n = 0;
  for (const [name, region, description, tip, pa, pc, group, dur, lat, lng, img, credit, note] of destinations) {
    await db.run('INSERT INTO destinations (name, region, description, tip, price_adult, price_child, ticket_group, duration_min, lat, lng, image, image_credit, price_note, sort, active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)',
      [name, region, description, tip, pa, pc, group, dur, lat, lng, u(img), `${credit} / Unsplash`, note, ++n]);
  }
  const ids = Object.fromEntries((await db.all('SELECT id, name FROM destinations')).map((d) => [d.name, d.id]));
  const trips = [
    ['The west coast', 'The famous one. Four stops close together, with time for a swim at Crystal Bay.', ['Kelingking Beach', 'Broken Beach', "Angel's Billabong", 'Crystal Bay']],
    ['The east coast', 'White stairs, two beaches and the tree house, on the quieter side of the island.', ['Diamond Beach', 'Atuh Beach', 'Thousand Islands Viewpoint', 'Teletubbies Hill']],
    ['East and west highlights', 'The two best-known views in one long day. Expect more time in the car.', ['Diamond Beach', 'Thousand Islands Viewpoint', 'Kelingking Beach']],
  ];
  n = 0;
  for (const [name, description, stops] of trips) {
    await db.run('INSERT INTO trips (name, description, destination_ids, sort, active) VALUES (?,?,?,?,1)', [name, description, JSON.stringify(stops.map((s) => ids[s])), ++n]);
  }
  n = 0;
  for (const [name, type, seats, price, units, description, img, credit, note] of cars) {
    await db.run('INSERT INTO cars (name, type, seats, price, units, description, image, image_credit, price_note, sort, active) VALUES (?,?,?,?,?,?,?,?,?,?,1)', [name, type, seats, price, units, description, u(img), `${credit} / Unsplash`, note, ++n]);
  }
  n = 0;
  for (const [name, languages, bio, fee, img, credit] of drivers) {
    await db.run('INSERT INTO drivers (name, languages, bio, fee, image, image_credit, sort, active) VALUES (?,?,?,?,?,?,?,1)', [name, languages, bio, fee, u(img), `${credit} / Unsplash`, ++n]);
  }
  n = 0;
  for (const [name, description, pa, pc, pg, dur, note] of extras) {
    await db.run('INSERT INTO extras (name, description, price_adult, price_child, price_group, duration_min, price_note, sort, active) VALUES (?,?,?,?,?,?,?,?,1)', [name, description, pa, pc, pg, dur, note, ++n]);
  }
}
