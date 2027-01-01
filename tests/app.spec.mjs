import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { seed, person, get, put, list, userExists } from './db.mjs';

const PIC = 'data:image/jpeg;base64,' + readFileSync(new URL('./turned.jpg', import.meta.url)).toString('base64');
let errors, outside, offline;
test.beforeEach(async ({ page }) => {
  await seed(); errors = []; outside = new Set(); offline = false;
  page.on('pageerror', (e) => errors.push(e.message));
  // Nothing may leave the test computer. Map pictures are the only thing the app fetches from outside.
  await page.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { outside.add(new URL(r.request().url()).hostname); return r.abort(); });
});
test.afterEach(() => {
  expect(errors, 'errors on the page').toEqual([]);
  expect([...outside].filter((h) => !(offline && h === 'www.google.com') && !/(^|\.)tile\.openstreetmap\.org$/.test(h)), 'unexpected outside services').toEqual([]);
});
const open = async (page, hash = '') => { await page.goto('/index.html' + (hash ? '#/' + hash : '')); };
async function signIn(page, email) {
  await open(page, 'login'); const f = page.locator('#af');
  await f.locator('[name=email]').fill(email); await f.locator('[name=pw]').fill('test-only-123'); await f.locator('.btn.pri').click();
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
}
const go = (page, hash) => page.evaluate((h) => { location.hash = '#/' + h; }, hash);

test('every screen opens and nothing sticks out sideways', async ({ page }) => {
  for (const h of ['', 'services', 's/powering', 's/marina', 's/marine-toys', 'companies', 'map', 'c/engines']) {
    await open(page, h); await expect(page.locator('#view')).not.toBeEmpty(); await page.waitForTimeout(400);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, `screen "${h || 'home'}" is wider than the phone`).toBeLessThanOrEqual(1);
  }
});
test('visitor finds a company by searching and sees how to contact it', async ({ page }) => {
  await open(page, 'companies'); await expect(page.locator('#view')).toContainText('Test Marina');
  await expect(page.locator('#view')).toContainText('Test Engines Co'); await expect(page.locator('#view')).not.toContainText('Not Approved Yet');
  await page.locator('#view').getByText('Test Engines Co').first().click();
  await expect(page.locator('#view h1')).toContainText('Test Engines Co');
  await expect(page.locator('a[href^="tel:"]:visible').first()).toBeVisible();
  await expect(page.locator('a[href*="wa.me"]:visible').first()).toBeVisible();
});
test('the company can tell that a customer came from Marsa', async ({ page }) => {
  await open(page, 'c/engines'); await expect(page.locator('#view h1')).toContainText('Test Engines Co');
  expect(decodeURIComponent(await page.locator('a[href*="wa.me"]:visible').first().getAttribute('href'))).toContain('I found you on Marsa');
  await page.locator('a[href^="tel:"]:visible').first().click(); const box = page.locator('#modal');
  await expect(box).toContainText('I found you on Marsa'); await expect(box.locator('a[href^="tel:"]')).toBeVisible();
  expect(await list('companies/engines/contacts')).toHaveLength(0); // only counted once the call is really opened
  await box.locator('#cpn').click(); await expect.poll(async () => (await list('companies/engines/contacts')).length).toBe(1);
  await box.locator('[data-close]').click(); await expect(page.locator('#modal .modal')).toHaveCount(0);
});
test('a tap on the map shows a port, and nothing says None yet', async ({ page }) => {
  await open(page, ''); await expect(page.locator('#quoteTitle')).toContainText('Need a quote?'); await expect(page.locator('#view')).not.toContainText('None yet');
  await open(page, 'map'); await page.locator('.pb', { hasText: 'Hurghada' }).first().click();
  await expect(page.locator('.mcard')).toContainText('Hurghada'); await page.locator('.mcard [data-back]').click(); await expect(page.locator('.mcard')).toHaveCount(0);
});
test('the form answers a tap even before the database arrives', async ({ page }) => {
  await page.route('**/fb.js', () => {}); await page.goto('/form.html', { waitUntil: 'commit' });
  await page.locator('#cats label').first().click(); await expect(page.locator('#cats input').first()).toBeChecked();
});
test('the back button goes to the page before, or one level up from a shared link', async ({ page }) => {
  const at = () => page.evaluate(() => location.hash), back = page.locator('#back');
  await open(page, ''); await expect(page.locator('#quoteTitle')).toContainText('Need a quote?'); await expect(back).toBeHidden();
  await go(page, 'companies'); await expect(page.locator('#view')).toContainText('Test Engines Co');
  await go(page, 'c/engines'); await expect(page.locator('#view h1')).toContainText('Test Engines Co');
  await back.click(); await expect.poll(at).toBe('#/companies'); await back.click(); await expect(back).toBeHidden();
  await page.goto('about:blank'); await open(page, 'c/engines'); await expect(page.locator('#view h1')).toContainText('Test Engines Co');
  await go(page, 'map'); await expect(page.locator('.pb').first()).toBeVisible(); await back.click(); await expect.poll(at).toBe('#/c/engines');
  await back.click(); await expect.poll(at).toBe('#/companies');
});
test('a phone photo is added the right way up and the form asks before leaving', async ({ page }) => {
  await page.goto('/form.html');
  await page.locator('#photoIn').setInputFiles(new URL('./turned.jpg', import.meta.url).pathname); // saved lying down, with a note that says "turn me"
  const img = page.locator('#photoGrid img').first(); await expect(img).toBeVisible();
  const r = await img.evaluate(async (e) => { await e.decode(); const c = document.createElement('canvas'); c.width = e.naturalWidth; c.height = e.naturalHeight; const g = c.getContext('2d'); g.drawImage(e, 0, 0); return { w: c.width, h: c.height, top: [...g.getImageData(c.width / 2, 20, 1, 1).data] }; });
  expect(r.h).toBeGreaterThan(r.w); expect(r.top[0]).toBeGreaterThan(200); expect(r.top[2]).toBeLessThan(60); // red side is on top
  let asked = ''; page.once('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await page.locator('#back').click(); expect(asked).toContain('Leave the form'); await expect(page).toHaveURL(/form\.html/);
});
test('logo stays uncropped and the cover is separate from the gallery', async ({ page }) => {
  await page.goto('/form.html');
  const file = new URL('./turned.jpg', import.meta.url).pathname;
  await page.locator('#logoIn').setInputFiles(file);
  const logo = page.locator('#logoBox img');
  await expect(logo).toHaveCSS('object-fit','contain');
  await expect.poll(() => logo.evaluate(i => i.naturalHeight > i.naturalWidth)).toBe(true);
  await page.locator('#coverIn').setInputFiles(file);
  await expect(page.locator('.coverPreview')).toBeVisible();
  await expect(page.locator('#photoGrid img')).toHaveCount(0);
  await page.locator('#photoIn').setInputFiles(file);
  await expect(page.locator('#photoGrid img')).toHaveCount(1);
  await page.locator('#removeCover').click();
  await expect(page.locator('.coverPreview')).toHaveCount(0);
  await expect(page.locator('#photoGrid img')).toHaveCount(1);
  await expect(logo).toBeVisible();
});
test('the company photo shrinks to a slim bar that keeps the name in view', async ({ page }) => {
  await put('companies/engines/photos/0', { data: PIC }); await put('companies/engines', { ...(await get('companies/engines')), photoCount: 1, description: 'Long text. '.repeat(400) });
  await open(page, 'companies'); await page.locator('.cc[data-id=engines] .nm').click();
  await expect(page.locator('#view h1')).toContainText('Test Engines Co'); await expect(page.locator('#hp')).toHaveCSS('background-image', /data:image/);
  const hero = page.locator('#hero'), h = await hero.evaluate((e) => e.offsetHeight);
  expect(h).toBeGreaterThanOrEqual(170); expect(h).toBeLessThanOrEqual(375);
  await expect(page.locator('.profileLinks [data-jump="reviews"]')).toBeVisible();
  await page.evaluate(() => scrollTo(0, 1500)); await expect.poll(() => hero.getAttribute('data-t')).toBe('1.00');
  const r = await page.evaluate(() => { const b = document.querySelector('#hero').getBoundingClientRect(), n = document.querySelector('#view h1').getBoundingClientRect(), t = document.querySelector('.topbar').getBoundingClientRect(); return { seen: b.bottom - t.bottom, top: n.top - t.bottom, name: b.bottom - n.bottom }; });
  expect(r.seen).toBeGreaterThan(60); expect(r.seen).toBeLessThan(90); expect(r.top).toBeGreaterThanOrEqual(-1); expect(r.name).toBeGreaterThanOrEqual(-1);
  await page.locator('#back').click(); await expect(page.locator('.cc[data-id=engines]')).toBeVisible();
});
test('moving quickly between pages always ends on the right one', async ({ page }) => {
  await open(page, 'companies'); await expect(page.locator('#view')).toContainText('Test Marina');
  for (const h of ['c/engines', 'map', 's/powering', 'c/marina', 'companies', 'c/engines']) { await go(page, h); await page.waitForTimeout(40); }
  await expect(page.locator('#view h1')).toContainText('Test Engines Co'); await page.waitForTimeout(700);
  expect(await page.evaluate(() => document.documentElement.className)).not.toContain('gliding');
  await go(page, ''); await expect(page.locator('.vph')).toHaveCSS('background-image', /sea-(phone|wide)\.jpg/);
});
test('map fits the visitor viewport without a bottom navigation bar', async ({ page }) => {
  await open(page, 'map'); await expect(page.locator('#map .leaflet-control-attribution')).toBeVisible(); await page.waitForTimeout(500);
  await expect(page.locator('.bnav')).toHaveCount(0);
  const r = await page.locator('#map .leaflet-control-attribution').evaluate(c=>({credit:c.getBoundingClientRect().bottom,height:innerHeight}));
  expect(r.credit).toBeLessThanOrEqual(r.height + 1);
});
test('form labels are not cut', async ({ page }) => {
  await page.goto('/form.html'); await expect(page.locator('.sh .tag').first()).toBeVisible();
  expect(await page.locator('.sh .tag').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.closest('.sh').getBoundingClientRect().right + 1).map((e) => e.textContent))).toEqual([]);
});
test('privacy policy opens inside the app and leads back', async ({ page }) => {
  await open(page); await page.locator('a[href^="privacy.html"]:visible').first().click();
  await expect(page.locator('h1')).toContainText('Privacy'); await expect(page.locator('#delete')).toBeVisible(); await expect(page.locator('#rules')).toBeVisible();
  await page.locator('#back').click(); await expect(page.locator('#view')).not.toBeEmpty();
});
test('visitor must sign in before reviewing', async ({ page }) => {
  await open(page, 'c/engines'); await expect(page.locator('#reviews')).toContainText('Quick and careful work.');
  await expect(page.locator('#reviews')).toContainText('Sign in'); await expect(page.locator('#rsave')).toHaveCount(0);
});
test('new account needs the rules ticked, then its email confirmed', async ({ page }) => {
  await open(page, 'login'); await page.locator('#sw').click(); const f = page.locator('#af');
  const fill = async () => { await f.locator('[name=name]').fill('Nour Test'); await f.locator('[name=email]').fill('nour@example.com'); await f.locator('[name=pw]').fill('test-only-123'); };
  await fill(); await f.locator('.btn.pri').click(); await expect(page.locator('#modal')).toContainText('Tick the box');
  await expect(f.locator('[name=email]')).toHaveValue('nour@example.com'); // a mistake must not wipe the form
  await f.locator('[name=terms]').check(); await f.locator('.btn.pri').click();
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
  await go(page, 'c/engines'); await expect(page.locator('#reviews')).toContainText(/confirm/i); await expect(page.locator('#rsave')).toHaveCount(0);
});
test('review: bad words and links refused, honest one saved and counted, then deleted', async ({ page }) => {
  const id = await person('sara@example.com', 'Sara Test'); await signIn(page, 'sara@example.com'); await go(page, 'c/engines');
  await page.locator('[data-s="4"]').click(); await page.locator('#rc').fill('this is shit'); await page.locator('#rsave').click();
  await expect(page.locator('#rmsg')).toContainText('offensive');
  await page.locator('#rc').fill('see https://spam.example'); await page.locator('#rsave').click(); await expect(page.locator('#rmsg')).toContainText('Links');
  await page.locator('#rc').fill('Good service at the dock.'); await page.locator('#rsave').click();
  await expect(page.locator('#reviews .review')).toHaveCount(2);
  expect(await get('companies/engines')).toMatchObject({ ratingSum: 9, ratingCount: 2 });
  await page.locator('#rdel').click(); await expect(page.locator('#reviews .review')).toHaveCount(1);
  expect(await get('companies/engines')).toMatchObject({ ratingSum: 5, ratingCount: 1 }); expect(await get(`companies/engines/reviews/${id}`)).toBeNull();
});
test('report a review; the admin reads it and removes it', async ({ page }) => {
  await person('sara@example.com', 'Sara Test'); await person('admin@example.com', 'Admin Test', { admin: true });
  await signIn(page, 'sara@example.com'); await go(page, 'c/engines'); await page.locator('[data-rrep="someone"]').click();
  await page.locator('#rr').fill('Not a real customer'); await page.locator('#rs').click(); await expect(page.locator('.toast').last()).toContainText('Report sent');
  expect(await list('reports')).toMatchObject([{ companyId: 'engines', reviewUserId: 'someone', reason: 'Not a real customer' }]);
  await go(page, 'account'); await page.locator('#out').click(); await expect.poll(() => page.evaluate(() => window.__auth.currentUser)).toBeNull(); await expect(page).toHaveURL(/#\/$/);
  await signIn(page, 'admin@example.com'); await go(page, 'reports');
  await expect(page.locator('#view')).toContainText('Not a real customer'); await expect(page.locator('#view')).toContainText('Quick and careful work.');
  await page.locator('[data-kill]').click(); await page.locator('#askyes').click(); await expect(page.locator('#view')).toContainText('No reports');
  expect(await get('companies/engines/reviews/someone')).toBeNull(); expect(await get('companies/engines')).toMatchObject({ ratingSum: 0, ratingCount: 0 });
});
test('block a reviewer, still hidden after reopening, then unblock', async ({ page }) => {
  await person('sara@example.com', 'Sara Test'); await signIn(page, 'sara@example.com'); await go(page, 'c/engines');
  await page.locator('[data-rblk="someone"]').click(); await page.locator('#askyes').click(); await expect(page.locator('#reviews')).not.toContainText('Quick and careful');
  await page.reload(); await expect(page.locator('#rsave')).toBeVisible(); await expect(page.locator('#reviews')).not.toContainText('Quick and careful');
  await go(page, 'account'); await page.locator('#unblock').click(); await expect(page.locator('#unblock')).toHaveCount(0);
  await go(page, 'c/engines'); await expect(page.locator('#reviews')).toContainText('Quick and careful');
});
test('delete my account: wrong password refused, right one removes everything', async ({ page }) => {
  const id = await person('sara@example.com', 'Sara Test');
  await put(`companies/engines/reviews/${id}`, { userId: id, userName: 'Sara Test', rating: 3, comment: 'ok', createdAt: new Date() });
  const e = await get('companies/engines'); const { put: p } = await import('./db.mjs');
  await p('companies/engines?updateMask.fieldPaths=ratingSum&updateMask.fieldPaths=ratingCount', { ratingSum: e.ratingSum + 3, ratingCount: 2 }); await put(`users/${id}`, { blocked: ['x'] });
  await signIn(page, 'sara@example.com'); await page.locator('#delacc').click();
  await page.locator('#delpw').fill('wrong-password'); await page.locator('#askyes').click(); await expect(page.locator('#askm')).not.toBeEmpty(); expect(await userExists('sara@example.com')).toBe(true);
  await page.locator('#delpw').fill('test-only-123'); await page.locator('#askyes').click(); await expect(page.locator('.toast').last()).toContainText('deleted');
  expect(await userExists('sara@example.com')).toBe(false); expect(await get(`users/${id}`)).toBeNull(); expect(await get(`companies/engines/reviews/${id}`)).toBeNull();
  expect(await get('companies/engines')).toMatchObject({ ratingSum: 5, ratingCount: 1, name: 'Test Engines Co' });
});
test('admin sees when customers came from Marsa and can tell the company', async ({ page }) => {
  await person('admin@example.com', 'Admin Test', { admin: true });
  await put('companies/engines/contacts/one', { kind: 'call', at: new Date(Date.now() - 60000), uid: 'v1' }); await put('companies/engines/contacts/two', { kind: 'website', at: new Date(Date.now() - 50000), uid: 'v1' });
  await signIn(page, 'admin@example.com'); await go(page, 'c/engines');
  await expect(page.locator('#cstats .lgs li')).toHaveCount(1); await expect(page.locator('#cstats .lgs')).toContainText('Call');
  const msg = decodeURIComponent(await page.locator('#cstats a[href*="wa.me"]').getAttribute('href'));
  expect(msg).toContain('latest customers from Marsa'); expect(msg).toContain('• Call:');
});
test('the admin account cannot be deleted by mistake', async ({ page }) => {
  await person('admin@example.com', 'Admin Test', { admin: true }); await signIn(page, 'admin@example.com');
  await expect(page.locator('#view')).toContainText('Administrator'); await expect(page.locator('#delacc')).toHaveCount(0);
});
test('business form: missing details are pointed out, then it arrives for the admin', async ({ page }) => {
  await page.goto('/form.html'); await page.locator('#send').click(); expect(await list('submissions')).toEqual([]);
  await expect(page.locator('[data-k=type] .msg')).toBeVisible();
  await page.locator('[name=type][value=manufacturer]').check();
  await page.locator('[name=type][value=supplier]').check();
  await page.locator('[name=name]').fill('Form Test Co'); await page.locator('[name=cat]').first().check({ force: true });
  await page.locator('textarea[name=description]').first().fill('We test forms.'); await page.locator('[name=phone]').fill('01000000000');
  await page.locator('[name=city]').fill('Suez'); await page.locator('[name=contactName]').fill('Test Person'); await page.locator('[name=consent]').check({ force: true });
  await page.locator('#send').click(); await expect(page.locator('#done')).toBeVisible();
  expect(await list('submissions')).toMatchObject([{ name: 'Form Test Co', type: 'manufacturer', types: ['manufacturer','supplier'], status: 'new', city: 'Suez' }]);
});

// ---------- without internet ----------
const cut = async (page) => { // the app's own files stay (they are on the phone); the database and everything else is gone
  offline = true; // Firebase then asks www.google.com whether the internet is back
  await page.route(/127\.0\.0\.1:(8080|9099)/, (r) => r.abort());
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => !window.__cut, configurable: true })); await page.addInitScript(() => { window.__cut = true; });
};
test('reopened without internet: saved companies, details and photos still show', async ({ page }) => {
  await person('sara@example.com', 'Sara Test'); await signIn(page, 'sara@example.com');
  await go(page, 'companies'); await expect(page.locator('#view')).toContainText('Test Engines Co'); await expect(page.locator('#net')).toBeHidden(); await page.waitForTimeout(800);
  await cut(page); await page.goto('/index.html?2#/companies');
  await expect(page.locator('#net')).toContainText('Showing saved companies'); await expect(page.locator('#view')).toContainText('Test Marina');
  await go(page, 'c/engines'); await expect(page.locator('#view h1')).toContainText('Test Engines Co'); await expect(page.locator('a[href^="tel:"]:visible').first()).toBeVisible();
  await expect(page.locator('#map .cpin')).toBeVisible(); await expect(page.locator('#map img.leaflet-tile')).toHaveCount(0);
  await expect(page.locator('#view')).not.toContainText('not on Marsa');
  await page.locator('#report').click(); await page.locator('#rr').fill('x'); await page.locator('#rs').click(); await expect(page.locator('.toast').last()).toContainText('need internet');
  await go(page, 'services'); await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.pho img')].length && [...document.querySelectorAll('.pho img')].every((i) => i.naturalWidth > 0))).toBe(true);
});
test('first opening without internet says so, then loads by itself when it returns', async ({ page }) => {
  await cut(page); await open(page, 'companies'); await expect(page.locator('#net')).toContainText('No internet'); await expect(page.locator('#view')).toContainText('Connect once', { timeout: 25000 });
  await page.unroute(/127\.0\.0\.1:(8080|9099)/); await page.evaluate(() => { window.__cut = false; dispatchEvent(new Event('online')); });
  await expect(page.locator('#view')).toContainText('Test Engines Co', { timeout: 30000 }); await expect(page.locator('#net')).toBeHidden();
});

test('whole map resets an unrelated query and opens the displayed port results', async ({page})=>{
  await open(page,'companies');
  await expect(page.locator('.cc[data-id=engines]')).toBeVisible();
  await page.fill('#gq','not-a-provider');
  await page.press('#gq','Enter');
  await expect(page.locator('#browseAll')).toBeVisible();
  await go(page,'map');
  await page.locator('.pb[title=Hurghada] i').click();
  await expect(page.locator('.mcard')).toContainText('1 company');
  await page.locator('[data-see]').click();
  await expect(page.locator('.cc')).toHaveCount(1);
  await expect(page.locator('.cc .nm')).toContainText('Test Marina');
  await expect(page.locator('#gq')).toHaveValue('');
});
test('search indexed products, save, revisit and remove a company', async ({page})=>{
  const ref='companies/engines';
  await put(ref,{...(await get(ref)),productIndex:['bilge pump','bp-1200']});
  await open(page,'companies');
  await expect(page.locator('.cc[data-id=engines]')).toBeVisible();
  await page.fill('#gq','bilge pump'); await page.press('#gq','Enter');
  await expect(page.locator('.cc')).toHaveCount(1);
  await page.locator('.cc .favorite').click();
  await page.locator('.cc .nm').click();
  await expect(page.locator('#hero')).toBeVisible();
  await open(page,'favorites');
  await expect(page.locator('.cc .nm')).toContainText('Test Engines Co');
  await page.locator('.cc .favorite').click();
  await expect(page.locator('.cc')).toHaveCount(0);
  await go(page,'recent');
  await expect(page.locator('.cc .nm')).toContainText('Test Engines Co');
  await page.locator('#clearRecent').click();
  await expect(page.locator('.cc')).toHaveCount(0);
});

test('a delayed directory response does not put an online device in offline mode', async ({page}) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/127\.0\.0\.1:8080/, async route => { await gate; await route.continue(); });
  try {
    await open(page, 'companies');
    await expect(page.locator('#view')).toBeVisible();
    await page.waitForTimeout(6200); // exceed the old five-second offline threshold
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
    await expect(page.locator('#net')).toBeHidden();
    await expect(page.locator('#net')).toContainText('Still loading companies', {timeout:9500});
  } finally { release(); }
  await expect(page.locator('#view')).toContainText('Test Engines Co', {timeout:30000});
  await expect(page.locator('#net')).toBeHidden();
});

test('individual can list under a personal name without a company', async ({ page }) => {
  await page.goto('/form.html'); await page.locator('[name=type][value=individual]').check({force:true});
  await page.locator('[name=name]').fill('Test Person'); await page.locator('[name=cat]').first().check({ force: true });
  await page.locator('textarea[name=description]').first().fill('We test forms.'); await page.locator('[name=phone]').fill('01000000000');
  await page.locator('[name=city]').fill('Suez'); await page.locator('[name=contactName]').fill('Test Person'); await page.locator('[name=consent]').check({ force: true });
  await page.locator('#send').click(); await expect(page.locator('#done')).toBeVisible();
  expect(await list('submissions')).toMatchObject([{ name: 'Test Person', type: 'individual', status: 'new', city: 'Suez' }]);
});

test('quote builder keeps details in the draft and uses city and sector in the directory', async ({page})=>{
  await open(page);
  await page.selectOption('#qCity','Alexandria');
  await page.selectOption('#qSector','Powering');
  await page.fill('#qNeed','Service for a 90 HP outboard');
  await expect(page.locator('#qMessage')).toContainText('90 HP');
  expect(await page.locator('#qMessage').textContent()).toContain('Marsa.\n\n⚙️');
  await page.locator('#waCard summary').click();
  await expect(page.locator('#wcSave')).toBeEnabled();
  await expect(page.locator('#wcPreview')).toBeVisible();
  await page.click('#qFind');
  await expect(page.locator('#port')).toHaveValue('Alexandria');
  await expect(page.locator('#gq')).toHaveValue('');
  await page.goBack();
  await expect(page.locator('#qNeed')).toHaveValue('Service for a 90 HP outboard');
});

test('WhatsApp quote targets the selected provider and clears a stale recipient',async ({page})=>{
  await open(page);
  await page.selectOption('#qSector','Powering');
  await page.locator('#qRecipient input[value="engines"]').check();
  await page.fill('#qNeed','90 HP & parts + oil?');
  const link=page.locator('#qChats a');
  const url=new URL(await link.getAttribute('href'));
  expect(url.origin+url.pathname).toBe('https://wa.me/200000000001');
  expect(url.searchParams.get('text')).toBe(await page.locator('#qMessage').textContent());
  expect(url.searchParams.get('text')).not.toContain('Test Engines Co');
  expect(url.searchParams.get('text')).toContain('90 HP & parts + oil?');
  await page.selectOption('#qCity','Suez');
  await expect(link).toHaveCount(0);
  await expect(page.locator('#qRecipient input:checked')).toHaveCount(0);
});

test('five private WhatsApp quotes share one draft and track each chat once',async ({page})=>{
  const base=await get('companies/engines');
  for(let n=1;n<=6;n++) await put('companies/batch'+n,{...base,name:'Batch '+n,whatsapp:'+20100000000'+n});
  await open(page);
  await page.fill('#qNeed','Haul & repair');
  const pick=n=>page.locator('#qRecipient input[value="batch'+n+'"]');
  for(let n=1;n<=5;n++) await pick(n).check();
  await expect(pick(6)).toBeDisabled();
  const links=page.locator('#qChats a');
  await expect(links).toHaveCount(5);
  for(let n=0;n<5;n++){
    const url=new URL(await links.nth(n).getAttribute('href'));
    expect(url.pathname).toBe('/20100000000'+(n+1));
    expect(url.searchParams.get('text')).toBe(await page.locator('#qMessage').textContent());
  }
  await page.locator('#qChats').evaluate(el=>el.addEventListener('click',e=>e.preventDefault(),true));
  await links.first().click(); await links.first().click();
  await expect(page.locator('#qStatus')).toContainText('1 / 5');
  await page.fill('#qNeed','New request');
  await expect(page.locator('#qStatus')).toContainText('0 / 5');
  await pick(1).uncheck();await expect(pick(6)).toBeEnabled();
  await page.click('#qClear');await expect(links).toHaveCount(0);
});

test('a customer requests two offers, a provider replies and prices compare',async({page})=>{
  const vendor=await person('provider@example.com','Provider');
  await person('customer@example.com','Customer');
  for(const cid of ['engines','marina']){
    await put('quoteAgents/'+cid,{uid:vendor});
    await put('quoteDirectory/'+cid,{active:true});
  }
  const leave=async()=>{await go(page,'account');await page.click('#out');await expect(page.locator('#qNeed')).toBeVisible();};
  await signIn(page,'customer@example.com');await go(page,'quotes/new');
  await page.fill('#qcForm textarea','Replacement parts');
  await page.check('.qcPicks [value=engines]');await page.check('.qcPicks [value=marina]');
  await page.click('#qcForm button');await expect(page.locator('.qcOffer')).toHaveCount(2);
  await leave();await signIn(page,'provider@example.com');await go(page,'quotes/inbox');
  await expect(page.locator('.qcReply')).toHaveCount(2);
  for(const [i,amount] of ['1500','999.50'].entries()){
    const f=page.locator('.qcReply').nth(i);
    await f.locator('[name=price]').fill(amount);await expect(f.locator('[name=days]')).toHaveCount(0);
    await f.locator('button').click();await expect(f).toBeHidden();
  }
  await leave();await signIn(page,'customer@example.com');await go(page,'quotes/mine');
  await expect(page.locator('.qcCompare')).toContainText('2 / 2 received');
  await expect(page.locator('.qcOffer').first()).toContainText('999.50');
});

test('five fictional companies independently answer a single request',async({page,browser},info)=>{
  test.setTimeout(100000);
  const names=['Coral Finch','Tide Lantern','Azure Otter','Reef Comet','Wave Acorn','Spare Buoy'];
  const prices=[1500,1250,1800,1100,1350];
  const buyer='buyer@example.com',request='Test only — one replacement bilge pump';
  await person(buyer,'Demo Buyer');
  const base=await get('companies/engines');
  for(const [i,name] of names.entries()){
    const uid=await person('demo'+i+'@example.com',name);
    await put('companies/demo'+i,{...base,name:'Test '+name,createdAt:new Date(),ownerId:uid});
    await put('quoteAgents/demo'+i,{uid});
    await put('quoteDirectory/demo'+i,{active:true});
  }
  await signIn(page,buyer);await go(page,'quotes/new');
  await page.fill('#qcForm textarea',request);
  const pick=i=>page.locator('.qcPicks [value=demo'+i+']');
  for(let i=0;i<5;i++)await pick(i).check();
  await expect(pick(5)).toBeDisabled();
  await page.click('#qcForm button');
  await expect(page.locator('.qcCompare')).toContainText('0 / 5 received');
  const buyerPage=page;
  for(let i=0;i<6;i++){
    const page=await browser.newPage(info.project.use);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { outside.add(new URL(r.request().url()).hostname); return r.abort(); });
    await signIn(page,'demo'+i+'@example.com');await go(page,'quotes/inbox');
    await expect(page.locator('.qc article h2')).toContainText(names[i]);
    if(i===5){await expect(page.locator('.qc article')).toContainText('No requests yet');await page.close();break;}
    const f=page.locator('.qcReply');await expect(f).toHaveCount(1);
    await expect(page.locator('.qc details')).toContainText(request);
    await f.locator('[name=price]').fill(String(prices[i]));
    await expect(f.locator('[name=days]')).toHaveCount(0);
    await f.locator('textarea').fill('Demo terms '+i);
    await f.locator('button').click();await expect(f).toBeHidden();
    await expect(buyerPage.locator('.qcCompare')).toContainText((i+1)+' / 5 received');
    await page.close();
  }
  await page.reload();
  await expect(page.locator('.qcCompare')).toContainText('5 / 5 received');
  await expect(page.locator('.qcCompare')).not.toContainText('Lead time');
  await expect(page.locator('.qcOffer.best')).toContainText('Reef Comet');
  for(const [rank,i] of [3,1,4,0,2].entries()){
    const row=page.locator('.qcOffer').nth(rank);
    for(const value of [names[i],prices[i].toLocaleString('en-US'),'Demo terms '+i])await expect(row).toContainText(value);
  }
});

test('WhatsApp product enquiry offers a branded JPEG and a direct text fallback', async ({page})=>{
  await put('companies/engines/products/pump', {name:'Pump & fittings', partNo:'FX-12'});
  await put('companies/engines', {...(await get('companies/engines')),productCount:1});
  await open(page,'c/engines');
  await page.locator('[data-inquiry]').click();
  const card=page.locator('.productInquiry');
  await expect(card.locator('#wcPreview')).toBeVisible();
  await expect(card.locator('#wcSave')).toBeEnabled();
  const message=new URL(await card.locator('a:not(#wcChat)').getAttribute('href')).searchParams.get('text');
  for (const value of ['Test Engines Co','Pump & fittings','FX-12']) expect(message).toContain(value);
  expect(message).not.toContain('�');
  await expect(card.locator('#wcPreview')).toHaveAttribute('src', /^data:image\/jpeg;/);
  await card.locator('[data-close]').click();
  await expect(card).toHaveCount(0);
});

test('admin dashboard filters contact taps and opens matching companies', async ({ page })=>{
  await person('admin@example.com','Admin Test',{admin:true});
  for(const [i,event] of [{visitor:'a'},{visitor:'a'},{visitor:'b'},{company:'engines'},{company:'engines'}].entries())
    await put('traffic/test'+i,{...event,at:new Date()});
  await put('traffic/old',{company:'engines',at:new Date(Date.now()-10*86400000)});
  await put('companies/engines/contacts/sample',{kind:'call',at:new Date(),uid:'demo'});
  await signIn(page,'admin@example.com');
  await go(page,'');
  await expect(page.locator('.dash #dcontacts .big')).toHaveText('1');
  await expect(page.locator('#visitorCount')).toHaveText('2');
  await expect(page.locator('#openCount')).toHaveText('3');
  await expect(page.locator('#viewCount')).toHaveText('3');
  await page.selectOption('#range','7');
  await page.selectOption('#rank','views');
  await expect(page.locator('#ranking tbody tr:first-child td:nth-child(2)')).toHaveText('2');
  await expect(page.locator('[data-day]')).toHaveCount(7);
  await page.selectOption('#port','Hurghada');
  await expect(page.locator('.dash #dcontacts .big')).toHaveText('0');
  await expect(page.locator('#viewCount')).toHaveText('0');
  await expect(page.locator('#visitorCount')).toHaveText('2');
  await expect(page.locator('#ranking tbody tr')).toHaveCount(1);
  await page.locator('.dash .metric').first().click();
  await expect(page.locator('#modal .it')).toContainText('Test Marina');
});

test('repeat company visits count separately from app opens', async ({page})=>{
  await open(page,'c/engines');
  const views=async()=> (await list('traffic')).filter(d=>d.company==='engines').length;
  await expect.poll(views).toBe(1);
  await go(page,'companies');
  await expect(page.locator('#view')).toContainText('Test Marina');
  await go(page,'c/engines');
  await expect.poll(views).toBe(2);
  expect((await list('traffic')).filter(d=>d.visitor)).toHaveLength(1);
});
