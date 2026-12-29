// One definition per list the admin can manage. The admin forms are built from this too.
const active = { name: 'active', label: 'Show on website', type: 'bool', def: 1 };
const sort = { name: 'sort', label: 'Order in list', type: 'int', def: 0, help: 'Lower numbers come first' };
const image = { name: 'image', label: 'Photo', type: 'image' };
const credit = { name: 'image_credit', label: 'Photo credit', type: 'text', help: 'Shown in the website footer' };
const money = (name, label, help) => ({ name, label, type: 'money', def: 0, help });

export const LISTS = {
  destinations: {
    title: 'Destinations', one: 'destination',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'region', label: 'Side of the island', type: 'select', options: ['West', 'South', 'East', 'North'], def: 'West' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'tip', label: 'Good to know', type: 'text', help: 'Stairs, tides, extra costs on site' },
      money('price_adult', 'Price per adult'),
      money('price_child', 'Price per child'),
      money('price_group', 'Extra price per car', 'For a detour or parking. Leave 0 if none'),
      { name: 'ticket_group', label: 'Shared ticket code', type: 'text', help: 'Destinations with the same code are charged once' },
      { name: 'duration_min', label: 'Time at the stop (minutes)', type: 'int', def: 45 },
      { name: 'lat', label: 'Latitude', type: 'real', help: 'For the map, e.g. -8.7508' },
      { name: 'lng', label: 'Longitude', type: 'real', help: 'For the map, e.g. 115.4742' },
      image, credit,
      { name: 'price_note', label: 'Private price note', type: 'textarea', help: 'Only visible here' },
      sort, active,
    ],
  },
  trips: {
    title: 'Ready-made trips', one: 'trip',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'destination_ids', label: 'Destinations', type: 'destinations' },
      sort, active,
    ],
  },
  cars: {
    title: 'Cars', one: 'car',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'type', label: 'Type', type: 'text', help: 'e.g. Compact MPV, SUV, Minibus' },
      { name: 'seats', label: 'Passenger seats', type: 'int', def: 5 },
      money('price', 'Price per day', 'Including driver and fuel'),
      { name: 'units', label: 'How many you have', type: 'int', def: 1, help: 'Bookings per day stop at this number' },
      { name: 'description', label: 'Description', type: 'textarea' },
      image, credit,
      { name: 'price_note', label: 'Private price note', type: 'textarea', help: 'Only visible here' },
      sort, active,
    ],
  },
  drivers: {
    title: 'Drivers', one: 'driver',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'languages', label: 'Languages', type: 'text', help: 'Separate with commas' },
      { name: 'bio', label: 'About', type: 'textarea' },
      money('fee', 'Extra fee per day', 'Leave 0 if included in the car price'),
      { name: 'phone', label: 'Phone', type: 'text', private: true, help: 'Sent to the customer in the confirmation email only' },
      { name: 'days_off', label: 'Days off', type: 'dates', private: true, help: 'One date per line, like 2027-01-15' },
      image, credit, sort, active,
    ],
  },
  extras: {
    title: 'Extras', one: 'extra',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      money('price_adult', 'Price per adult'),
      money('price_child', 'Price per child'),
      money('price_group', 'Price per booking'),
      { name: 'duration_min', label: 'Time needed (minutes)', type: 'int', def: 0 },
      { name: 'price_note', label: 'Private price note', type: 'textarea', help: 'Only visible here' },
      sort, active,
    ],
  },
};

const PRIVATE = new Set(['price_note', 'phone', 'days_off', 'active', 'sort']);
export const publicRow = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !PRIVATE.has(k)));

export const SETTINGS = {
  business_name: { label: 'Business name', type: 'text', def: 'Plesir Nusa Penida', public: true },
  whatsapp: { label: 'WhatsApp number', type: 'text', def: '', public: true, help: 'With country code, digits only, like 6281234567890' },
  contact_email: { label: 'Public email address', type: 'text', def: '', public: true },
  address: { label: 'Address', type: 'text', def: '', public: true },
  notify_email: { label: 'Send new booking alerts to', type: 'text', def: '', help: 'Leave empty to use the admin login email' },
  auto_confirm: { label: 'Confirm bookings automatically', type: 'bool', def: '0', help: 'If off, bookings wait for you to confirm them. Confirming always sends the email' },
  day_hours: { label: 'Hours included per day', type: 'int', def: '10', public: true },
  lead_days: { label: 'Days of notice needed', type: 'int', def: '1', public: true },
  confirm_note: { label: 'Extra text in the confirmation email', type: 'textarea', def: 'Your driver meets you at the pickup point. Please bring cash for food, tips and anything you buy on the way.' },
};
