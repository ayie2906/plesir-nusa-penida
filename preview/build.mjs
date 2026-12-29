// Builds a static preview for GitHub Pages into preview/dist: node preview/build.mjs [/base-path]
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, getSettings } from '../src/db.js';
import { LISTS } from '../src/schema.js';

const base = process.argv[2] ?? '/plesir-nusa-penida';
const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'preview/dist');
rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'public'), dist, { recursive: true });
for (const f of ['admin.html', 'js/admin.js', 'css/admin.css']) rmSync(join(dist, f)); // customer pages only
cpSync(join(root, 'src/schema.js'), join(dist, 'js/schema.js'));

const tmp = mkdtempSync(join(tmpdir(), 'preview-'));
const db = await openDb(`file:${join(tmp, 'p.db')}`);
const lists = {};
for (const t of Object.keys(LISTS)) lists[t] = (await db.all(`SELECT * FROM ${t} ORDER BY sort`)).map(({ price_note, ...x }) => x);
lists.trips.forEach((t) => { t.destination_ids = JSON.parse(t.destination_ids); });
writeFileSync(join(dist, 'seed.json'), JSON.stringify({ lists, settings: await getSettings(db), reservations: [], emails: [] }));
db.client.close(); rmSync(tmp, { recursive: true });

const edit = (file, fn) => writeFileSync(join(dist, file), fn(readFileSync(join(dist, file), 'utf8')));
const must = (s, a, b) => { if (!s.includes(a)) throw new Error(`Preview build: "${a}" not found`); return s.replaceAll(a, b); };
edit('js/booking.js', (s) => must(s, "location.pathname.split('/').pop()", "location.search.slice(1).split('&')[0]"));
edit('js/plan.js', (s) => must(s, '/booking/${token}?new', '/booking/?${token}'));
const prefix = (s) => s.replace(/(["'`(])\/(?=(?:css|js|img|fonts|plan|admin|booking)(?!\/api)\b)/g, `$1${base}/`).replace(/(href=)"\/(?=["#])/g, `$1"${base}/`);
for (const f of ['js/booking.js', 'js/plan.js', 'js/home.js', 'js/common.js', 'css/site.css']) edit(f, prefix);
for (const f of readdirSync(dist).filter((x) => x.endsWith('.html'))) {
  edit(f, (s) => prefix(s).replace('</title>', `</title><meta name="robots" content="noindex"><script src="${base}/demo.js"></script>`));
}
for (const p of ['plan', 'booking']) { mkdirSync(join(dist, p)); cpSync(join(dist, `${p}.html`), join(dist, p, 'index.html')); rmSync(join(dist, `${p}.html`)); }
writeFileSync(join(dist, 'demo.js'), readFileSync(join(root, 'preview/demo.js'), 'utf8').replace('__BASE__', base));
// Version every file link, so phones never mix an old style sheet with new pages.
const v = Date.now().toString(36);
const stamp = (t) => t.replace(/((?:\/|\.\/)[\w./-]+\.(?:js|css|json))(?=["'`])/g, `$1?v=${v}`);
for (const f of ['index.html', '404.html', 'plan/index.html', 'booking/index.html', 'demo.js', ...readdirSync(join(dist, 'js')).map((x) => `js/${x}`)]) edit(f, stamp);
writeFileSync(join(dist, '.nojekyll'), '');
