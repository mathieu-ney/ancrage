// Parcours de l'interface, dans Chrome, sur le serveur de démo (.claude/demo.js) : npm run test:ui
// Chaque page part de l'espace « Démo » un vendredi à 10 h (voir demo.js) ; rien ne touche aux vraies données.
// Chrome installé (ou CHROME_PATH) : playwright-core ne télécharge aucun navigateur.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const path = require('path'), net = require('net');
const { chromium } = require('playwright-core');

let server, browser, base;
const KEY = 'semainier.v1';

const freePort = () => new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const waitUp = async url => { for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error('serveur de démo injoignable'); };

test.before(async () => {
  const port = await freePort();
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, [path.join(__dirname, '..', '.claude', 'demo.js')], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  await waitUp(base);
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
});
test.after(async () => { await browser?.close(); server?.kill(); });

/* A fresh page on the Démo space; query: '?keep', '?empty' */
async function open(query = '', size = { width: 1400, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + query);
  await page.locator('#grid .task').first().waitFor();
  return { page, ctx, errors, reload: async q => { await page.goto(base + q); await page.locator('#grid .task').first().waitFor(); } };
}
/* The saved state of the space on screen */
const saved = page => page.evaluate(k => { const s = JSON.parse(localStorage[k]); return s.data[localStorage[k + '.ws']]; }, KEY);
const task = (page, title) => page.locator('#grid .task', { hasText: title }).first();

test('chargement : l’espace Démo, sans erreur', async () => {
  const { page, ctx, errors } = await open();
  assert.match(await page.title(), /Démo/);
  assert.ok(await page.locator('#grid .task').count() > 10);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('nouvelle tâche : enregistrée à la fermeture, et toujours là après rechargement', async () => {
  const { page, ctx, errors, reload } = await open();
  await page.keyboard.press('a');
  await page.locator('#add-title').fill('Tâche du test d’interface');
  await page.keyboard.press('Escape');
  await assert.doesNotReject(task(page, 'Tâche du test d’interface').waitFor());
  await reload('?keep');
  await assert.doesNotReject(task(page, 'Tâche du test d’interface').waitFor());
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cocher une tâche la termine', async () => {
  const { page, ctx, errors } = await open();
  const card = page.locator('#grid .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  await card.locator('[data-act="toggle"]').click();
  await page.waitForFunction(id => document.querySelector(`#grid .task[data-id="${id}"]`)?.dataset.state === 'done', id);
  const t = (await saved(page)).tasks.find(t => t.id === id);
  assert.equal(t.state, 'done');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('recherche : Entrée ouvre le détail de la tâche trouvée', async () => {
  const { page, ctx, errors } = await open();
  await page.keyboard.press('s');
  await page.locator('#sr-input').fill('specifications conges'); // sans accents
  await page.locator('#sr-list [role=option]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('#editor').waitFor({ state: 'visible' });
  assert.match(await page.locator('#ed-title').inputValue(), /spécifications du module congés/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('glisser une tâche vers un autre jour change sa date', async () => {
  const { page, ctx, errors } = await open();
  const card = page.locator('#grid .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  const before = (await saved(page)).tasks.find(t => t.id === id).date;
  const cols = page.locator('#grid .day');
  const target = cols.nth(2);
  await card.dragTo(target, { targetPosition: { x: 40, y: 60 } });
  await page.waitForFunction(([k, id, before]) => {
    const s = JSON.parse(localStorage[k]); return Object.values(s.data).some(d => d.tasks.some(t => t.id === id && t.date !== before));
  }, [KEY, id, before]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('supprimer puis « Annuler » rend la tâche', async () => {
  const { page, ctx, errors } = await open();
  const card = page.locator('#grid .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  await card.locator('[data-act="detail"]').click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  await page.locator('#ed-delete').click();
  await page.locator(`#grid .task[data-id="${id}"]`).waitFor({ state: 'detached' });
  await page.locator('#toast').getByRole('button', { name: /Annuler/ }).click();
  await page.locator(`#grid .task[data-id="${id}"]`).waitFor();
  assert.ok((await saved(page)).tasks.some(t => t.id === id));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('premier lancement (?empty) : l’espace Principal vide, sans erreur', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '?empty');
  await page.locator('#grid').waitFor();
  assert.equal(await page.locator('#grid .task').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('téléphone : la page s’affiche et ajoute une tâche', async () => {
  const { page, ctx, errors } = await open('', { width: 390, height: 844 });
  await page.locator('#add-open').click();
  await page.locator('#add-title').fill('Tâche sur téléphone');
  await page.locator('#cr-close').click();
  await assert.doesNotReject(task(page, 'Tâche sur téléphone').waitFor());
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Paramètres → Compte : taille des données, en rouge près de la limite du compte', async () => {
  const { page, ctx, errors, reload } = await open();
  const size = async () => {
    await page.keyboard.press('p');
    await page.locator('#sg-t-account').click();
    const el = page.locator('#sg-size');
    const out = { text:await el.textContent(), full:await el.evaluate(e => e.classList.contains('is-full')) };
    await page.keyboard.press('Escape');
    return out;
  };
  const small = await size();
  assert.match(small.text, /^Taille de vos données : \d+ Ko sur les 1 000 Ko qu’accepte le compte \(\d+ %\)\.$/);
  assert.equal(small.full, false);
  await page.evaluate(k => { const s = JSON.parse(localStorage[k]); s.data[localStorage[k + '.ws']].tasks[0].note = 'x'.repeat(850000); localStorage[k] = JSON.stringify(s); }, KEY);
  await reload('?keep');
  const big = await size();
  assert.match(big.text, /Bientôt plein/);
  assert.equal(big.full, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});
