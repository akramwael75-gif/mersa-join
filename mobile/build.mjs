// Turns the website into the files that live inside the phone app (www/).
// --emulator: same app, but talking to the local test database (used by the automatic tests).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const test = process.argv.includes('--emulator'), out = 'www', nm = 'node_modules/';
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
const names = { app: new Set(), auth: new Set(), firestore: new Set() };
const IMPORT = /import \{([^}]*)\} from 'https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore)\.js';\n/g;
const must = (s, a, b) => { if (!s.includes(a)) throw new Error('Not found in the website: ' + a); return s.replaceAll(a, b); };
function local(html) { // Firebase comes from the app itself, not from the internet
  const used = [];
  html = html.replace(IMPORT, (_, list, mod) => { for (const n of list.split(',').map((x) => x.trim()).filter(Boolean)) { names[mod].add(n); used.push(n); } return ''; });
  if (!used.length) throw new Error('No Firebase imports found');
  html = html.replace('<script type="module">', `<script type="module">\nimport { ${used.join(', ')} } from './fb.js';`);
  return html.replace(/<link rel="preconnect"[^>]*>\n?/g, '').replace(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/, '<link rel="stylesheet" href="font.css">');
}
const nativePage = html => html.replace(/<!--web-only-->[^]*?<!--\/web-only-->\n?/g, '');
let app = local(readFileSync('../app/index.html', 'utf8'));
app = must(app, 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css', 'leaflet/leaflet.css');
app = must(app, 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', 'leaflet/leaflet.js');
app = must(app, 'content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
app = app.replace(/<!--web-only-->[^]*?<!--\/web-only-->\n?/g, '');
app = must(app, '</head>', '<link rel="stylesheet" href="native.css"></head>');
app = must(app, '../privacy/', 'privacy.html').replaceAll('../icon.png', 'icon.png').replaceAll('../favicon.png', 'favicon.png');
app = app.replace('<script type="module">', '<script type="module" src="native.js"></script>\n<script type="module">');
// The sector and home photos live inside the app, so they show without internet
mkdirSync(`${out}/photos`); let photos = 0, wanted = 0;
async function photo(id, params, name) {
  const to = `photos/${name}.webp`; wanted++;
  for (let i = 0; i < 3; i++) try { const r = await fetch(`https://images.unsplash.com/photo-${id}?${params}&fm=webp`); if (!r.ok) throw new Error(r.status); writeFileSync(`${out}/${to}`, Buffer.from(await r.arrayBuffer())); photos++; return; } catch (e) { if (i === 2) console.warn('Photo not downloaded:', id, e.message); }
}
const art = [...app.matchAll(/^  '[^']+': \['(\d+-\w+)', '([^']*)', '(\d+-\w+)', '[^']*'\],$/gm)]; if (art.length < 7) throw new Error('Sector photos not found');
await Promise.all([...art.flatMap(([, a, crop, b]) => [photo(a, `w=520&h=560&fit=crop&crop=focalpoint${crop}&q=75`, 'i-' + a), photo(b, 'w=1200&q=72', 'p-' + b)])]);
if (photos === wanted) {
  app = app.replace(/https:\/\/images\.unsplash\.com\/photo-\$\{TOPIC_ART\[cat\]\[0\]\}\?[^"]*/, 'photos/i-${TOPIC_ART[cat][0]}.webp').replace(/https:\/\/images\.unsplash\.com\/photo-\$\{TOPIC_ART\[cat\]\[2\]\}\?[^`]*/, 'photos/p-${TOPIC_ART[cat][2]}.webp');
  if (app.includes('images.unsplash.com')) throw new Error('A photo still comes from the internet');
} else if (process.env.CI) throw new Error('Photos missing');
if (test) app = app.replace(/const FORM_URL = '[^']*'/, "const FORM_URL = 'form.html'");
writeFileSync(`${out}/index.html`, app);
mkdirSync(`${out}/vendor`, { recursive: true });
cpSync('../app/vendor/qrcode.mjs', `${out}/vendor/qrcode.mjs`);
writeFileSync(`${out}/privacy.html`, must(nativePage(readFileSync('../privacy/index.html', 'utf8')), '../app/', 'index.html').replaceAll('../', '').replace('</head>', '<link rel="stylesheet" href="font.css"></head>'));
if (test) writeFileSync(`${out}/form.html`, local(nativePage(readFileSync('../index.html', 'utf8'))).replace(/const ALERT_URL = '[^']*'/, "const ALERT_URL = ''"));
for (const f of ['icon.png', 'favicon.png']) cpSync(`../${f}`, `${out}/${f}`);
for (const f of ['sea-map.json', 'sea-phone.mp4', 'sea-phone.jpg', 'sea-wide.mp4', 'sea-wide.jpg']) cpSync(`../app/${f}`, `${out}/${f}`); mkdirSync(`${out}/leaflet`); cpSync(nm + 'leaflet/dist/leaflet.css', `${out}/leaflet/leaflet.css`); cpSync(nm + 'leaflet/dist/leaflet.js', `${out}/leaflet/leaflet.js`); cpSync(nm + 'leaflet/dist/images', `${out}/leaflet/images`, { recursive: true });
cpSync(nm + '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2', `${out}/font.woff2`);
writeFileSync(`${out}/font.css`, `@font-face{font-family:"Plus Jakarta Sans";src:url(font.woff2) format("woff2");font-weight:200 800;font-display:swap}`);
// content below the phone's status bar and above its home bar
writeFileSync(`${out}/native.css`, `.visitor .topbar,.topbar{padding-top:calc(12px + env(safe-area-inset-top))!important}.side{padding-top:calc(18px + env(safe-area-inset-top))!important}body{-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}`);
names.auth.delete('getAuth'); names.firestore.delete('getFirestore');
const entry = `export { ${[...names.app].join(', ')} } from 'firebase/app';
export { ${[...names.auth].join(', ')} } from 'firebase/auth';
export { ${[...names.firestore].join(', ')} } from 'firebase/firestore';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, connectFirestoreEmulator } from 'firebase/firestore';
// inside the app: stay signed in, and keep the directory readable without internet
export function getAuth(app) { const a = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }); ${test ? "connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true }); window.__auth = a;" : ''} return a; }
export function getFirestore(app) { const d = initializeFirestore(app, { localCache: persistentLocalCache() }); ${test ? "connectFirestoreEmulator(d, '127.0.0.1', 8080); window.__db = d;" : ''} return d; }`;
writeFileSync('.fb-entry.js', entry);
await build({ entryPoints: ['.fb-entry.js'], outfile: `${out}/fb.js`, bundle: true, format: 'esm', minify: !test, target: 'es2020', logLevel: 'warning' });
await build({ entryPoints: ['native.js'], outfile: `${out}/native.js`, bundle: true, format: 'esm', minify: !test, target: 'es2020', logLevel: 'warning' });
rmSync('.fb-entry.js');
console.log('Built', out, test ? '(test database)' : '');
