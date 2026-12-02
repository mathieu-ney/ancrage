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
  await page.locator('#ed-more').click();                     // Supprimer : dans le menu ⋯
  await page.locator('#ed-mv-pop [data-act="delete"]').click();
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

test('sous-tâches : ajoutées et cochées dans le détail, « 1/2 » sur la carte, trouvées par la recherche', async () => {
  const { page, ctx, errors, reload } = await open();
  const card = page.locator('#grid .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  await card.locator('[data-act="detail"]').click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#ed-subs').isVisible(), false);   // sans sous-tâche : le bloc est masqué
  await page.locator('#editor .sub-pin').click();
  await page.keyboard.type('Relire la section 2');
  await page.keyboard.press('Enter');                       // la suivante, sans fermer le détail
  await page.keyboard.type('Envoyer à Paul');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');                   // ligne vide : retirée
  assert.ok(await page.locator('#editor').isVisible());
  const rows = page.locator('#ed-subs .sub');
  assert.equal(await rows.count(), 2);
  await rows.first().locator('input[type="checkbox"]').check();
  const chip = page.locator(`#grid .task[data-id="${id}"] .ck`);
  assert.equal((await chip.textContent()).trim(), '1/2');
  await page.keyboard.press('Escape');
  await reload('?keep');
  assert.equal((await chip.textContent()).trim(), '1/2');
  assert.deepEqual((await saved(page)).tasks.find(t => t.id === id).subs,
    [{ text:'Relire la section 2', done:true }, { text:'Envoyer à Paul', done:false }]);
  // la recherche trouve le texte d'une sous-tâche
  await page.keyboard.press('s');
  await page.locator('#sr-input').fill('envoyer paul');
  await page.locator('#sr-list [role=option]').first().waitFor();
  assert.match(await page.locator('#sr-list').textContent(), /Envoyer à Paul/);
  await page.keyboard.press('Escape');
  // supprimer la dernière : la pastille disparaît
  await page.locator(`#grid .task[data-id="${id}"] [data-act="detail"]`).click();
  await page.locator('#ed-subs .sub').first().hover();
  await page.locator('#ed-subs .sub-del').first().click();
  await page.locator('#ed-subs .sub').first().hover();
  await page.locator('#ed-subs .sub-del').first().click();
  assert.equal(await chip.count(), 0);
  assert.equal(await page.locator('#ed-subs').isVisible(), false);   // la dernière retirée : masqué de nouveau
  assert.ok(await page.locator('#editor .sub-pin').isVisible());
  assert.equal('subs' in (await saved(page)).tasks.find(t => t.id === id), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sous-tâches : saisies dans « Nouvelle tâche », gardées à l’enregistrement', async () => {
  const { page, ctx, errors } = await open();
  await page.keyboard.press('a');
  await page.locator('#add-title').fill('Préparer le séminaire');
  await page.locator('#creator .sub-pin').click();
  await page.keyboard.type('Réserver la salle');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Envoyer le programme');
  assert.ok(await page.locator('#creator').isVisible()); // Entrée dans une sous-tâche n'enregistre pas
  await page.keyboard.press('Escape'); // sort de la sous-tâche, la fenêtre reste ouverte
  assert.ok(await page.locator('#creator').isVisible());
  await page.keyboard.press('Escape'); // puis la ferme, en enregistrant
  await page.locator('#creator').waitFor({ state: 'hidden' });
  const t = (await saved(page)).tasks.find(t => t.title === 'Préparer le séminaire');
  assert.deepEqual(t.subs, [{ text:'Réserver la salle', done:false }, { text:'Envoyer le programme', done:false }]);
  assert.equal((await page.locator(`#grid .task[data-id="${t.id}"] .ck`).textContent()).trim(), '0/2');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('répéter : « premier lundi du mois » proposé sur un premier lundi, gardé à l’enregistrement', async () => {
  const { page, ctx, errors } = await open();
  // le premier lundi du mois dans deux mois (horloge de la démo)
  const day = await page.evaluate(() => {
    const n = new Date(), d = new Date(n.getFullYear(), n.getMonth() + 2, 1);
    while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await page.keyboard.press('a');
  await page.locator('#add-title').fill('Comité mensuel');
  await page.locator('#add-day').fill(day);
  const labels = await page.locator('#add-repeat option').allTextContents();
  assert.ok(labels.includes('Tous les mois, premier lundi'), labels.join(' | '));
  assert.ok(!labels.includes('Tous les mois, dernier lundi'));
  await page.locator('#add-repeat').selectOption({ label: 'Tous les mois, premier lundi' });
  await page.keyboard.press('Escape');
  const d = await saved(page), t = d.tasks.find(t => t.title === 'Comité mensuel');
  const s = d.series.find(s => s.id === t.seriesId);
  assert.equal(s.unit, 'firstDow');
  assert.equal(s.start, day);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('détail : intitulé en titre (Entrée ferme), propriétés en liste, Supprimer dans ⋯', async () => {
  const { page, ctx, errors } = await open('', { width: 390, height: 844 });
  const card = page.locator('#grid .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  await card.locator('[data-act="detail"]').click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  const title = page.locator('#ed-title');
  // un intitulé long passe à la ligne au lieu de défiler
  await title.fill('Un intitulé assez long pour ne pas tenir sur une seule ligne d’un téléphone');
  const { h, line } = await title.evaluate(e => ({ h:e.getBoundingClientRect().height, line:parseFloat(getComputedStyle(e).lineHeight) }));
  assert.ok(h > line * 1.8, `hauteur ${h} pour une ligne de ${line}`);
  // pas de deadline : « Aucune »
  assert.ok(await page.locator('#ed-due').evaluate(e => e.parentElement.classList.contains('is-empty')));
  // plus de bouton Supprimer en bas : dans ⋯
  assert.equal(await page.locator('#editor .danger').count(), 0);
  await page.locator('#ed-more').click();
  assert.ok(await page.locator('#ed-mv-pop [data-act="delete"]').isVisible());
  await page.keyboard.press('Escape');
  await title.focus();
  await page.keyboard.press('Enter');
  await page.locator('#editor').waitFor({ state: 'hidden' });
  assert.equal((await saved(page)).tasks.find(t => t.id === id).title, 'Un intitulé assez long pour ne pas tenir sur une seule ligne d’un téléphone');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('aides (?) : à droite du jour (en cours) et de la deadline (répétée), bulle au toucher', async () => {
  const { page, ctx, errors } = await open('', { width: 390, height: 844 });
  await page.locator('#grid .task[data-state="todo"] [data-act="detail"]').first().click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#ed-day-tip').isVisible(), false);   // à faire, sans répétition : pas d'aide
  assert.equal(await page.locator('#ed-due-tip').isVisible(), false);
  await page.locator('#ed-st-doing + span').click();
  await page.locator('#ed-repeat').selectOption({ index: 1 });
  assert.ok(await page.locator('#ed-day-tip').isVisible());
  assert.ok(await page.locator('#ed-due-tip').isVisible());
  assert.equal(await page.locator('#ed-day-tip-bub').isVisible(), false);
  await page.locator('#ed-day-tip .tip-btn').click();                    // téléphone : la bulle s'ouvre au toucher
  assert.ok(await page.locator('#ed-day-tip-bub').isVisible());
  assert.match(await page.locator('#ed-day-tip-bub').textContent(), /toujours sur aujourd’hui/);
  assert.match(await page.locator('#ed-due-tip-bub').textContent(), /La suivante .* sera créée/);
  await page.locator('#ed-title').click();                                // ailleurs : elle se ferme
  assert.equal(await page.locator('#ed-day-tip-bub').isVisible(), false);
  // la ligne ne déborde pas de la fenêtre
  assert.equal(await page.locator('#editor').evaluate(d => d.scrollWidth - d.clientWidth), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('report : à la première visite du jour, les tâches d’hier arrivent sur aujourd’hui, en tête, entourées tant que le message est affiché', async () => {
  const { page, ctx, errors, reload } = await open();
  // hier (jeudi) : deux tâches restées à faire, et la dernière visite ce jour-là
  const ids = await page.evaluate(k => {
    const r = JSON.parse(localStorage[k]), id = localStorage[k + '.ws'], d = new Date(); d.setDate(d.getDate() - 1);
    const thu = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const picked = r.data[id].tasks.filter(t => t.date === thu && t.state === 'done').slice(0, 2);
    picked.forEach(t => { t.state = 'todo'; delete t.doneAt; });
    localStorage[k] = JSON.stringify(r); localStorage[k + '.seen'] = JSON.stringify({ [id]: thu });
    return picked.map(t => t.id);
  }, KEY);
  await reload('?keep');
  for (const id of ids) assert.ok(await page.locator(`#grid .day.is-today .task.carried[data-id="${id}"]`).count(), 'carte reportée signalée');
  await page.waitForFunction(() => /^\d+ tâches reportées d’hier$/.test(document.querySelector('#toast:not([hidden])')?.textContent)); // le message, un temps
  const todo = await page.locator('#grid .day.is-today .task[data-state="todo"]').evaluateAll(l => l.map(e => e.dataset.id));
  assert.deepEqual(todo.slice(0, 2).sort(), [...ids].sort()); // en tête des tâches à faire
  await page.mouse.click(5, 890); // un clic ailleurs : le message et les contours restent
  assert.ok(await page.locator('#grid .task.carried').count() >= ids.length);
  await page.locator('#toast').getByRole('button', { name: 'Fermer le message' }).click(); // la croix : les deux s'effacent
  assert.ok(await page.locator('#toast').isHidden());
  assert.equal(await page.locator('#grid .task.carried').count(), 0);
  await reload('?keep'); // déjà vue aujourd'hui : rien ne se rejoue
  assert.equal(await page.locator('#grid .task.carried').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('volet « Non planifiées » : un clic en dehors le ferme, un clic dedans ou un glisser-déposer non', async () => {
  const { page, ctx, errors } = await open();
  await page.locator('#np-btn').click();
  await page.locator('#grid .np').waitFor();
  await page.locator('#grid .np .np-title').click(); // dedans : reste ouvert
  assert.equal(await page.locator('#grid .np').count(), 1);
  await page.locator('#grid .day.is-today .day-head .dname').click(); // en dehors : se ferme
  await page.locator('#grid .np').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#np-btn').getAttribute('aria-expanded'), 'false');
  // glisser une tâche d'un jour vers le volet : il reste ouvert et la prend
  await page.locator('#np-btn').click();
  const card = page.locator('#grid .day:not(.is-today) .task[data-state="todo"]').first();
  const id = await card.getAttribute('data-id');
  await card.dragTo(page.locator('#grid .np .list'));
  await page.locator(`#grid .np .task[data-id="${id}"]`).waitFor();
  assert.equal(await page.locator('#grid .np').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Entrée coche la tâche et passe à celle du dessous', async () => {
  const { page, ctx, errors } = await open();
  const todo = page.locator('#grid .day.is-today .task[data-state="todo"]');
  const [a, b] = await todo.evaluateAll(l => l.slice(0, 2).map(e => e.dataset.id));
  await page.locator(`#grid .task[data-id="${a}"] .check`).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelector(`#grid .task[data-id="${id}"]`)?.dataset.state === 'done', a);
  assert.equal(await page.evaluate(() => document.activeElement.closest('.task')?.dataset.id), b);
  await page.keyboard.press('Enter'); // et ainsi de suite
  await page.waitForFunction(id => document.querySelector(`#grid .task[data-id="${id}"]`)?.dataset.state === 'done', b);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('détail ouvert avec Espace : intitulé sélectionné ; Tab passe par ⋯, ✕ puis chacun des 4 états, Entrée en choisit un', async () => {
  const { page, ctx, errors } = await open();
  const id = await page.locator('#grid .day.is-today .task[data-state="todo"]').first().getAttribute('data-id');
  await page.locator(`#grid .task[data-id="${id}"] .check`).focus();
  await page.keyboard.press(' ');
  await page.locator('#editor').waitFor({ state: 'visible' });
  const sel = await page.evaluate(() => { const t = document.activeElement; return t.id === 'ed-title' && t.selectionStart === 0 && t.selectionEnd === t.value.length; });
  assert.ok(sel, 'intitulé sélectionné');
  const at = () => page.evaluate(() => document.activeElement.id);
  const path = [];
  for (let i = 0; i < 7; i++) { await page.keyboard.press('Tab'); path.push(await at()); }
  assert.deepEqual(path, ['ed-more', 'ed-close', 'ed-st-todo', 'ed-st-doing', 'ed-st-waiting', 'ed-st-done', 'ed-date']);
  await page.keyboard.press('Shift+Tab'); // revenir d'en dessous : le dernier état
  assert.equal(await at(), 'ed-st-done');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab');
  assert.equal(await at(), 'ed-close');
  assert.equal(await page.locator('#ed-st-todo').isChecked(), true); // passer dessus ne change pas l'état
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab'); // de ✕ à En attente
  await page.keyboard.press('Enter'); // Entrée le choisit, le détail reste ouvert
  assert.equal(await page.locator('#ed-st-waiting').isChecked(), true);
  assert.ok(await page.locator('#editor').isVisible());
  await page.waitForFunction(([k, id]) => Object.values(JSON.parse(localStorage[k]).data).some(d => d.tasks.some(t => t.id === id && t.state === 'waiting')), [KEY, id]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mode focus : une tâche à la fois, mise en cours ; Terminé, Plus tard (en bas de la colonne), aperçu, Annuler, Échap', async () => {
  const { page, ctx, errors } = await open();
  const today = '#grid .day.is-today .task';
  const open1 = await page.locator(`${today}[data-state="doing"], ${today}[data-state="todo"]`).evaluateAll(l => l.map(e => e.dataset.id));
  await page.keyboard.press('f');
  await page.locator('#focus').waitFor({ state: 'visible' });
  const shown = () => page.locator('#focus .fx-card').getAttribute('data-id');
  const state = id => saved(page).then(s => s.tasks.find(t => t.id === id).state);
  assert.equal(await shown(), open1[0]); // la tâche en cours d'abord
  // Terminé (Entrée) : la suivante arrive, mise en cours
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, open1[1]);
  assert.equal(await state(open1[0]), 'done');
  assert.equal(await state(open1[1]), 'doing');
  // Plus tard : de nouveau à faire, en bas des tâches à faire du jour ; la suivante prend sa place
  await page.locator('#focus [data-fx="later"]').click();
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, open1[2]);
  assert.equal(await state(open1[1]), 'todo');
  // → regarde la suivante sans rien changer ; Échap revient à celle en cours
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, open1[3]);
  assert.equal(await state(open1[3]), 'todo');
  await page.keyboard.press('Escape');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, open1[2]);
  // Terminé puis Annuler : tout revient comme avant
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id !== id, open1[2]);
  await page.locator('#toast .act').click();
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, open1[2]);
  assert.equal(await state(open1[2]), 'doing');
  assert.equal(await state(open1[3]), 'todo');
  // Échap quitte : la page revient, la tâche du « Plus tard » est la dernière à faire du jour
  await page.keyboard.press('Escape');
  await page.locator('#focus').waitFor({ state: 'hidden' });
  const todos = await page.locator(`${today}[data-state="todo"]`).evaluateAll(l => l.map(e => e.dataset.id));
  assert.equal(todos.at(-1), open1[1]);
  assert.equal(await page.locator(`${today}[data-id="${open1[2]}"]`).getAttribute('data-state'), 'doing');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mode focus : la file vidée, « Journée bouclée »', async () => {
  const { page, ctx, errors } = await open();
  await page.locator('#grid .day.is-today .focus-toggle').click();
  await page.locator('#focus .fx-card').waitFor();
  for (let i = 0; i < 30 && await page.locator('#focus .fx-card').count(); i++) {
    const id = await page.locator('#focus .fx-card').getAttribute('data-id');
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id !== id, id);
  }
  await assert.doesNotReject(page.locator('#focus .fin', { hasText: 'Journée bouclée' }).waitFor());
  assert.equal(await page.locator('#grid .day.is-today .task[data-state="todo"], #grid .day.is-today .task[data-state="doing"]').count(), 0);
  await page.locator('#focus .fx-end [data-fx="close"]').click();
  await page.locator('#focus').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mode focus : la file vidée, la revue des tâches en attente est proposée ; Toujours en attente, Reprendre, Échap', async () => {
  const { page, ctx, errors } = await open();
  const state = id => saved(page).then(s => s.tasks.find(t => t.id === id).state);
  const shown = () => page.locator('#focus .fx-card').getAttribute('data-id');
  const waiting = await page.locator('#grid .day.is-today .task[data-state="waiting"]').evaluateAll(l => l.map(e => e.dataset.id));
  assert.ok(waiting.length >= 2);
  await page.keyboard.press('f');
  for (let i = 0; i < 30 && await page.locator('#focus .fx-card').count(); i++) {
    const id = await shown();
    await page.keyboard.press('Enter');
    await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id !== id, id);
  }
  // proposée, pas imposée : l'écran de fin d'abord
  const offer = page.locator('#focus [data-fx="review"]');
  assert.match(await offer.textContent(), new RegExp(`Voir les ${waiting.length} tâches en attente`));
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, waiting[0]);
  assert.equal(await page.locator('#focus .fx-day').textContent(), 'En attente');
  // Toujours en attente (Entrée) : la suivante, rien ne change
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, waiting[1]);
  assert.equal(await state(waiting[0]), 'waiting');
  // Reprendre : en cours, c'est la tâche à faire maintenant
  await page.locator('#focus [data-fx="resume"]').click();
  await page.locator('#focus [data-fx="done"]').waitFor();
  assert.equal(await shown(), waiting[1]);
  assert.equal(await state(waiting[1]), 'doing');
  // terminée : de nouveau la fin, la revue proposée encore ; Échap pendant la revue revient à la fin
  await page.keyboard.press('Enter');
  await offer.waitFor();
  await offer.click();
  await page.locator('#focus [data-fx="w-next"]').waitFor();
  await page.keyboard.press('Escape');
  await offer.waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#focus').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mode focus : note modifiée sur place (N), « + Ajouter » (A) ouvre « Nouvelle tâche » par-dessus, toujours ouvert après rechargement', async () => {
  const { page, ctx, errors, reload } = await open();
  const count = async () => (await saved(page)).tasks.length;
  const before = await count();
  await page.keyboard.press('f');
  const id = await page.locator('#focus .fx-card').getAttribute('data-id');
  // N : la note se modifie sur place, enregistrée au fil de la frappe ; Échap termine
  await page.keyboard.press('n');
  await page.locator('#fx-note-ta').waitFor();
  await page.keyboard.type('Appeler Paul avant 14 h');
  await page.waitForFunction(([k, id]) => Object.values(JSON.parse(localStorage[k]).data).some(d => d.tasks.some(t => t.id === id && /Appeler Paul avant 14 h$/.test(t.note || ''))), [KEY, id]);
  await page.keyboard.press('Escape');
  await page.locator('#focus p.fx-note', { hasText: 'Appeler Paul' }).waitFor();
  // rouverte au clic : le champ a la taille de la note affichée, rien ne bouge
  const box = async sel => { const b = await page.locator(sel).boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); };
  const shownNote = await box('#focus p.fx-note'), shownTitle = await box('#fx-title');
  await page.locator('#focus p.fx-note').click();
  await page.locator('#fx-note-ta').waitFor();
  assert.deepEqual(await box('#fx-note-ta'), shownNote);
  assert.deepEqual(await box('#fx-title'), shownTitle);
  await page.keyboard.press('Escape');
  await page.locator('#focus p.fx-note').waitFor();
  assert.equal(await page.locator('#focus').isVisible(), true); // Échap n'a fermé que la note
  // A (ou « + Ajouter ») : la même « Nouvelle tâche » qu'en dehors, par-dessus ; fermée, on revient à la même tâche
  assert.match(await page.locator('#focus .fx-new').textContent(), /\+\s*Ajouter\s*A/);
  await page.keyboard.press('a');
  await page.locator('#creator').waitFor({ state: 'visible' });
  await page.locator('#add-title').fill('Idée : script d’export');
  await page.keyboard.press('Escape');
  await page.locator('#creator').waitFor({ state: 'hidden' });
  assert.equal(await count(), before + 1);
  assert.equal(await page.locator('#focus').isVisible(), true);
  assert.equal(await page.locator('#focus .fx-card').getAttribute('data-id'), id);
  await page.locator('#focus .fx-new').click();
  await page.locator('#creator').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.locator('#creator').waitFor({ state: 'hidden' });
  // rechargée : le mode focus revient sur la même tâche
  await reload('?keep');
  await page.locator('#focus .fx-card').waitFor();
  assert.equal(await page.locator('#focus .fx-card').getAttribute('data-id'), id);
  // quitté : plus rouvert au chargement suivant
  await page.keyboard.press('Escape');
  await page.locator('#focus').waitFor({ state: 'hidden' });
  await reload('?keep');
  assert.equal(await page.locator('#focus').isVisible(), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('adresse et lien : sous la note, ouverts par « + Adresse » / « + Lien », affichés sous l’intitulé, un lien non reconnu refusé à la création', async () => {
  const { page, ctx, errors } = await open();
  const id = await page.locator('#grid .day.is-today .task[data-state="todo"]').first().getAttribute('data-id');
  await page.locator(`#grid .task[data-id="${id}"] .open`).click({ position: { x: 4, y: 4 } });
  await page.locator('#editor').waitFor({ state: 'visible' });
  // cachés tant qu'ils sont vides ; leur bouton, dans l'ordre Adresse, Lien, Sous-tâche
  assert.deepEqual(await page.locator('#editor .note-btns button:visible').allTextContents(), ['+ Adresse', '+ Lien', '+ Sous-tâche']);
  assert.equal(await page.locator('#ed-url').isVisible(), false);
  await page.locator('#editor .ref-pin[data-ref="ed-addr"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ed-addr');
  await page.keyboard.type('10 rue de Rivoli, Paris');
  await page.keyboard.press('Escape'); // sort du champ, la fenêtre reste ouverte
  assert.equal(await page.locator('#editor').isVisible(), true);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'ed-addr');
  await page.locator('#editor .ref-pin[data-ref="ed-url"]').click();
  await page.keyboard.type('www.example.com/spec');
  await page.keyboard.press('Enter'); // Entrée aussi sort du champ, sans fermer ; le lien est complété
  assert.equal(await page.locator('#editor').isVisible(), true);
  assert.equal(await page.locator('#ed-url').inputValue(), 'https://www.example.com/spec');
  assert.deepEqual(await page.locator('#editor .note-btns button:visible').allTextContents(), ['+ Sous-tâche']);
  assert.equal(await page.locator('#ed-url-go').getAttribute('href'), 'https://www.example.com/spec');
  await page.locator('#ed-close').click();
  const refs = page.locator(`#grid .task[data-id="${id}"] .refs`);
  assert.match(await refs.innerText(), /example\.com\/spec[\s\S]*10 rue de Rivoli, Paris/);
  const t = (await saved(page)).tasks.find(x => x.id === id);
  assert.deepEqual([t.url, t.addr, t.note], ['https://www.example.com/spec', '10 rue de Rivoli, Paris', undefined]);
  // Nouvelle tâche : un lien qui n'en est pas un la garde ouverte, en le disant
  await page.keyboard.press('a');
  await page.locator('#add-title').fill('Visite chantier');
  await page.locator('#creator .ref-pin[data-ref="add-url"]').click();
  await page.keyboard.type('pas un lien');
  await page.keyboard.press('Escape'); // hors du champ
  await page.keyboard.press('Escape'); // fermer : refusé
  assert.equal(await page.locator('#creator').isVisible(), true);
  assert.match(await page.locator('#add-day-hint').textContent(), /Lien non reconnu/);
  await page.locator('#add-url').fill('chantier.example.fr');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#creator').waitFor({ state: 'hidden' });
  const n = (await saved(page)).tasks.find(x => x.title === 'Visite chantier');
  assert.equal(n.url, 'https://chantier.example.fr');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('décocher une tâche terminée la remet à faire, même si elle était en cours ou en attente', async () => {
  const { page, ctx, errors } = await open();
  for (const st of ['doing', 'waiting']) {
    const id = await page.locator(`#grid .day.is-today .task[data-state="${st}"]`).first().getAttribute('data-id');
    await page.locator(`#grid .task[data-id="${id}"] .check`).click();
    await page.waitForFunction(id => document.querySelector(`#grid .task[data-id="${id}"]`)?.dataset.state === 'done', id);
    await page.locator(`#grid .task[data-id="${id}"] .check`).click();
    await page.waitForFunction(id => document.querySelector(`#grid .task[data-id="${id}"]`)?.dataset.state === 'todo', id);
    assert.equal((await saved(page)).tasks.find(t => t.id === id).state, 'todo', st);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mode focus sur téléphone : glisser la carte parcourt la file, sans rien changer', async () => {
  const { page, ctx, errors } = await open('', { width: 390, height: 844 });
  await page.locator('#grid .day.is-today .focus-toggle').click();
  await page.locator('#focus .fx-card').waitFor();
  const shown = () => page.locator('#focus .fx-card').getAttribute('data-id');
  // un glissement au doigt (pointeurs « touch ») de dx pixels sur la carte
  const swipe = dx => page.evaluate(async dx => {
    const t = document.querySelector('#fx-title'), w = ms => new Promise(r => setTimeout(r, ms));
    const P = (type, x) => t.dispatchEvent(new PointerEvent(type, { bubbles:true, cancelable:true, pointerId:3, pointerType:'touch', isPrimary:true, clientX:x, clientY:300 }));
    P('pointerdown', 200); for (let i = 1; i <= 5; i++) { P('pointermove', 200 + dx * i / 5); await w(10); } P('pointerup', 200 + dx);
  }, dx);
  const first = await shown();
  await swipe(-120); // vers la gauche : la suivante
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id !== id, first);
  const second = await shown();
  assert.equal(await page.locator('#focus .fx-peek').count(), 1); // seulement regardée
  await swipe(-25);  // trop court : rien
  assert.equal(await shown(), second);
  await swipe(130);  // vers la droite : la précédente
  await page.waitForFunction(id => document.querySelector('#focus .fx-card')?.dataset.id === id, first);
  await swipe(130);  // au début de la file : elle reste
  assert.equal(await shown(), first);
  const s = await saved(page);
  assert.equal(s.tasks.find(t => t.id === second).state, 'todo'); // rien n'a changé
  assert.equal(await page.locator('#focus .fx-next').isVisible(), true);
  assert.equal(await page.locator('#editor').isVisible(), false); // glisser sur le titre n'ouvre pas le détail
  // deux étages de boutons : Terminé, puis « Plus tard | Lundi » et En attente ; toucher le titre ouvre le détail
  assert.deepEqual((await page.locator('#focus .fx-acts button').allInnerTexts()).map(x => x.trim()), ['Terminé', 'Plus tard', 'Lundi', 'En attente']);
  await page.locator('#fx-title').click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('texte long collé dans le titre d’une nouvelle tâche : titre court « … », texte complet en note', async () => {
  const { page, ctx, errors } = await open();
  const txt = 'Relire le compte rendu du comité de pilotage du 12 novembre et renvoyer les corrections à toute l’équipe projet avant vendredi.\nPoints : budget, planning.';
  const paste = sel => page.evaluate(([sel, txt]) => {
    const el = document.querySelector(sel), dt = new DataTransfer(); dt.setData('text/plain', txt); el.focus();
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData:dt, bubbles:true, cancelable:true }));
  }, [sel, txt]);
  // Nouvelle tâche : les deux se voient avant d'enregistrer
  await page.keyboard.press('a');
  await paste('#add-title');
  assert.match(await page.locator('#add-title').inputValue(), /^Relire le compte rendu .*…$/);
  assert.equal(await page.locator('#add-note').inputValue(), txt);
  await page.keyboard.press('Escape');
  await page.locator('#creator').waitFor({ state: 'hidden' });
  // ajout rapide en bas de la colonne : le texte complet va dans la note de la tâche créée
  await page.locator('#grid .day.is-today .ia-open').click();
  await paste('#grid .ia-input');
  await page.locator('#grid .ia-input').press('Enter');
  await page.waitForFunction(k => Object.values(JSON.parse(localStorage[k]).data).some(d => d.tasks.filter(t => t.title.startsWith('Relire le compte rendu')).length === 2), KEY);
  const ts = (await saved(page)).tasks.filter(t => t.title.startsWith('Relire le compte rendu'));
  ts.forEach(t => { assert.ok(t.title.endsWith('…') && t.title.length <= 80, t.title); assert.equal(t.note, txt); });
  assert.deepEqual(errors, []);
  await ctx.close();
});
