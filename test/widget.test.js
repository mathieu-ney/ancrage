// The Android widget's script (android/app/src/main/assets/widget.js) on top of the "ancrage-core" script of ancrage.html, run in Node.
// Reference week: Monday 2026-09-28 … Sunday 2026-10-04.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'ancrage.html'), 'utf8');
const core = html.match(/<script id="ancrage-core">([\s\S]*?)<\/script>/)[1];
const glue = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'widget.js'), 'utf8');
const { C, W } = vm.runInNewContext(core + '\n' + glue + '\n({ C:AncrageCore, W:AncrageWidget })');

const TUE = '2026-09-29', WED = '2026-09-30', SAT = '2026-10-03', NEXT_MON = '2026-10-05';
const at = (day, h = 12) => { const d = C.parse(day); d.setHours(h, 0, 0, 0); return d.getTime(); };

// the whole data with one space, "Principal", holding these tasks (tags rh, int)
function copy(tasks, { series = [], we = false } = {}) {
  const r = C.initial(we);
  Object.assign(r.data[C.MAIN], { tasks, series, projects:[{ id:'rh', name:'Portail RH', hue:255 }, { id:'int', name:'Interne', hue:75 }] });
  return JSON.stringify(r);
}
const task = (id, state, date, extra = {}) => ({ id, title:'Tâche ' + id, projectId:'rh', state, date, created:1, ...extra });
const view = (json, today) => JSON.parse(W.view(json, today, at(today, 10)));
const set = (json, id, done, today) => JSON.parse(W.set(json, C.MAIN, id, done, today, at(today, 10)));

test('widget : le cœur chargé a tout ce que le script attend', () => {
  assert.equal(W.fits(), true);
});

test('widget : les tâches du jour, dans l’ordre de la colonne d’aujourd’hui', () => {
  const json = copy([
    task('a', 'done', TUE), task('b', 'todo', TUE, { rank:1 }), task('c', 'todo', TUE, { rank:0, projectId:'int' }),
    task('d', 'waiting', '2026-09-25'), task('e', 'doing', '2026-09-28'), task('f', 'todo', '2026-09-28'), // reportées sur aujourd'hui
    task('g', 'todo', WED), task('h', 'done', '2026-09-28'),                                             // pas aujourd'hui
    task('i', 'todo', TUE, { unplanned:true })                                                           // non planifiées désactivées : un jour comme un autre
  ]);
  const v = view(json, TUE);
  assert.equal(v.ok, true);
  const [sp] = v.spaces;
  assert.equal(sp.name, 'Principal'); assert.equal(sp.day, TUE);
  assert.deepEqual(sp.tasks.map(t => t.id), ['e', 'c', 'b', 'f', 'i', 'd', 'a']);
  assert.deepEqual(sp.tasks[1], { id:'c', title:'Tâche c', state:'todo', tag:'Interne', hue:75, late:false, repeat:false, since:null, due:null, lateBy:0 });
});

test('widget : depuis combien de jours, deadline et retard', () => {
  const json = copy([
    task('a', 'doing', TUE, { doingAt:at('2026-09-27') }), task('b', 'waiting', TUE, { waitingSince:'2026-09-25' }),
    task('c', 'todo', TUE, { due:'2026-09-25' }), task('d', 'todo', TUE, { due:WED }), task('e', 'done', TUE, { due:'2026-09-25' })
  ]);
  const t = Object.fromEntries(view(json, TUE).spaces[0].tasks.map(x => [x.id, x]));
  assert.equal(t.a.since, 2); assert.equal(t.b.since, 4); assert.equal(t.c.since, null);
  assert.deepEqual([t.c.due, t.c.late, t.c.lateBy], ['2026-09-25', true, 4]);
  assert.deepEqual([t.d.due, t.d.late, t.d.lateBy], [WED, false, 0]);
  assert.deepEqual([t.e.due, t.e.late], [null, false]); // terminée : plus de deadline affichée
});

test('widget : week-end masqué, le samedi montre le lundi ; non planifiées activées, elles n’y sont pas', () => {
  const r = JSON.parse(copy([task('a', 'todo', NEXT_MON), task('b', 'todo', SAT, { unplanned:true }), task('c', 'todo', '2026-10-06')]));
  r.spaces[0].np = true;
  const [sp] = view(JSON.stringify(r), SAT).spaces;
  assert.equal(sp.day, NEXT_MON);
  assert.deepEqual(sp.tasks.map(t => t.id), ['a']);
});

test('widget : terminer puis décocher, comme la case de l’appli (dates de fusion comprises)', () => {
  const json = copy([task('a', 'waiting', TUE, { waitingSince:'2026-09-25' }), task('b', 'todo', TUE)]);
  const done = set(json, 'a', true, TUE);
  assert.equal(done.ok, true);
  const d = JSON.parse(done.json), a = d.data[C.MAIN].tasks.find(t => t.id === 'a'), b = d.data[C.MAIN].tasks.find(t => t.id === 'b');
  assert.equal(a.state, 'done'); assert.equal(a.prev, 'waiting'); assert.equal(a.doneAt, at(TUE, 10));
  assert.equal(a.mt, at(TUE, 10)); // daté pour la fusion
  assert.equal(b.mt, undefined);   // rien d'autre n'a changé
  const back = JSON.parse(set(done.json, 'a', false, TUE).json).data[C.MAIN].tasks.find(t => t.id === 'a');
  assert.equal(back.state, 'todo'); assert.equal(back.doneAt, undefined); // décochée : à faire, pas de retour à « en attente »
});

test('widget : déjà dans l’état demandé, rien à écrire', () => {
  const json = copy([task('a', 'done', TUE)]);
  assert.deepEqual(set(json, 'a', true, TUE), { ok:true, json:null });
});

test('widget : une tâche récurrente terminée crée l’occurrence suivante ; décochée, celle-ci repart', () => {
  const series = [{ id:'s1', every:1, unit:'week', start:TUE, last:TUE, tpl:{ title:'Point hebdo', projectId:'int', note:'' } }];
  const json = copy([task('a', 'todo', TUE, { title:'Point hebdo', projectId:'int', seriesId:'s1', occ:TUE, due:TUE })], { series });
  const done = JSON.parse(set(json, 'a', true, TUE).json);
  const tasks = done.data[C.MAIN].tasks;
  assert.equal(tasks.length, 2);
  const next = tasks.find(t => t.id !== 'a');
  assert.equal(next.occ, '2026-10-06'); assert.equal(next.date, '2026-10-06'); assert.equal(next.state, 'todo'); assert.equal(next.title, 'Point hebdo');
  assert.equal(next.mt, at(TUE, 10));
  const back = JSON.parse(set(JSON.stringify(done), 'a', false, TUE).json);
  assert.deepEqual(back.data[C.MAIN].tasks.map(t => t.id), ['a']);
  assert.equal(back.data[C.MAIN].gone['t:' + next.id], at(TUE, 10)); // sa suppression suit sur les autres appareils
});

test('widget : copie d’une version plus récente ou plus ancienne, tâche disparue', () => {
  const newer = JSON.stringify({ ...JSON.parse(copy([])), v:C.DATA_VERSION + 1 });
  assert.deepEqual(view(newer, TUE), { ok:false, why:'newer' });
  assert.deepEqual(set(newer, 'a', true, TUE), { ok:false, why:'newer' });
  const older = JSON.stringify({ ...JSON.parse(copy([task('a', 'todo', TUE)])), v:C.DATA_VERSION - 1 });
  assert.equal(view(older, TUE).ok, true);
  assert.deepEqual(set(older, 'a', true, TUE), { ok:false, why:'old' });
  assert.deepEqual(set(copy([]), 'a', true, TUE), { ok:false, why:'gone' });
  assert.deepEqual(view('pas du json', TUE), { ok:false, why:'bad' });
});

test('widget : les jours suivants, comme la vue Adaptatif sur téléphone (à faire seulement)', () => {
  const FRI = '2026-10-02';
  const json = copy([
    task('a', 'todo', NEXT_MON, { rank:1 }), task('b', 'todo', NEXT_MON, { rank:0 }), task('c', 'done', NEXT_MON),
    task('d', 'todo', SAT), task('e', 'todo', '2026-10-06', { unplanned:true }), task('f', 'todo', '2026-10-07'),
    task('g', 'todo', FRI)
  ]);
  const [sp] = view(json, FRI).spaces;
  assert.deepEqual(sp.tasks.map(t => t.id), ['g']);
  // week-end masqué : la tâche du samedi s'affiche le lundi, après celles déjà classées
  assert.deepEqual(sp.days.map(x => [x.date, x.tasks.map(t => t.id)]),
    [[NEXT_MON, ['b', 'a', 'd']], ['2026-10-06', ['e']], ['2026-10-07', ['f']]]);
  const r = JSON.parse(json); r.spaces[0].we = true; r.spaces[0].np = true;
  assert.deepEqual(view(JSON.stringify(r), FRI).spaces[0].days.map(x => [x.date, x.tasks.map(t => t.id)]),
    [[SAT, ['d']], ['2026-10-04', []], [NEXT_MON, ['b', 'a']]]); // week-end affiché ; non planifiées activées : e n'a plus de jour
});

test('widget : les deadlines du jour, pour les notifications', () => {
  const series = [{ id:'s1', every:1, unit:'week', start:TUE, last:TUE, tpl:{ title:'Point hebdo', projectId:'int', note:'' } }];
  const json = copy([
    task('a', 'todo', TUE, { due:TUE }), task('b', 'doing', '2026-09-28', { due:'2026-10-02' }),   // aujourd'hui ; plus tard
    task('c', 'todo', '2026-09-25', { due:'2026-09-25' }), task('d', 'waiting', '2026-09-25', { due:'2026-09-28' }), // en retard, reportées
    task('e', 'done', TUE, { due:TUE }), task('f', 'todo', TUE), task('g', 'todo', WED, { due:WED }),    // terminée, sans deadline, demain
    task('h', 'todo', TUE, { title:'Point hebdo', projectId:'int', seriesId:'s1', occ:TUE, due:TUE })      // récurrente : gardée
  ], { series });
  const v = view(json, TUE);
  assert.deepEqual(v.deadlines.map(t => t.id), ['b', 'a', 'c', 'h', 'd']);
  assert.deepEqual(v.deadlines.find(t => t.id === 'c'),
    { space:C.MAIN, spaceName:'Principal', id:'c', title:'Tâche c', state:'todo', tag:'Portail RH', due:'2026-09-25', late:true, lateBy:4, repeat:false });
  assert.equal(v.deadlines.find(t => t.id === 'h').repeat, true);
  // week-end masqué : le samedi, l'espace montre lundi, rien n'est annoncé
  assert.deepEqual(view(copy([task('a', 'todo', NEXT_MON, { due:NEXT_MON })]), SAT).deadlines, []);
  const r = JSON.parse(copy([task('a', 'todo', SAT, { due:SAT })])); r.spaces[0].we = true;
  assert.deepEqual(view(JSON.stringify(r), SAT).deadlines.map(t => t.id), ['a']);
});
