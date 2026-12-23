// Talks to the local test database (never the real one) to prepare each test.
const P = 'mersa-cda22', FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`, AU = 'http://127.0.0.1:9099';
const own = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const enc = (v) => v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : Object.values(v)[0];
async function call(url, opt) { const r = await fetch(url, { headers: own, ...opt }); if (!r.ok && r.status !== 404) throw new Error(`${url}: ${r.status} ${await r.text()}`); return r.status === 404 ? null : r.json(); }
export const put = (path, data) => call(`${FS}/${path}`, { method: 'PATCH', body: JSON.stringify({ fields: fields(data) }) });
export async function get(path) { const d = await call(`${FS}/${path}`); return d && Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)])); }
export async function list(path) { const d = await call(`${FS}/${path}`); return (d?.documents || []).map((x) => ({ id: x.name.split('/').pop(), ...Object.fromEntries(Object.entries(x.fields || {}).map(([k, v]) => [k, dec(v)])) })); }
export async function clear() {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`${AU}/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
}
export async function person(email, name, { confirmed = true, admin = false } = {}) {
  const r = await call(`${AU}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, { method: 'POST', body: JSON.stringify({ email, password: 'test-only-123', displayName: name, emailVerified: confirmed }) });
  if (admin) await put(`admins/${r.localId}`, { role: 'admin' });
  return r.localId;
}
export async function userExists(email) { const r = await call(`${AU}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:lookup`, { method: 'POST', body: JSON.stringify({ email: [email] }) }); return !!r.users?.length; }
const company = (o) => ({ status: 'approved', ownerId: 'x', description: 'Made up for the automatic tests.', type: 'company', services: [], specialities: [], ports: ['Alexandria'], classes: [], phone: '+200000000001', whatsapp: '+200000000001', email: 'test@example.com', website: '', address: '', city: 'Alexandria', country: 'Egypt', lat: 31.2, lng: 29.9, ratingSum: 0, ratingCount: 0, verified: false, allDay: false, createdAt: new Date(), ...o });
export async function seed() {
  await clear();
  await put('companies/engines', company({ name: 'Test Engines Co', categories: ['Powering'], specialities: ['Inboard'], verified: true, ratingSum: 5, ratingCount: 1 }));
  await put('companies/marina', company({ name: 'Test Marina', categories: ['Marina'], specialities: ['Marina location'], city: 'Hurghada', allDay: true }));
  await put('companies/hidden', company({ name: 'Not Approved Yet', categories: ['Powering'], status: 'pending' }));
  await put('companies/engines/reviews/someone', { userId: 'someone', userName: 'Mona Test', rating: 5, comment: 'Quick and careful work.', createdAt: new Date() });
}
