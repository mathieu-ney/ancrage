// Rules of Ancrage (the "ancrage-core" script of ancrage.html), run in Node: node --test
// Dates are local 'YYYY-MM-DD' strings. Reference week: Monday 2026-09-28 … Sunday 2026-10-04.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'ancrage.html'), 'utf8');
const block = html.match(/<script id="ancrage-core">([\s\S]*?)<\/script>/);
assert.ok(block, 'script "ancrage-core" introuvable dans ancrage.html');
const C = vm.runInNewContext(block[1] + '\nAncrageCore');

const MON = '2026-09-28', TUE = '2026-09-29', FRI = '2026-10-02', SAT = '2026-10-03', SUN = '2026-10-04', NEXT_MON = '2026-10-05';
const at = (day, h = 12, m = 0) => { const d = C.parse(day); d.setHours(h, m, 0, 0); return d.getTime(); };
const hidden = today => ({ today, showWe:false, now:at(today, 15) }); // weekend hidden (the default)
const shown = today => ({ today, showWe:true, now:at(today, 15) });
const withNp = today => ({ ...hidden(today), np:true }); // « Tâches non planifiées » activé dans l'espace

test('dates : iso, parse, addDays (passage à l’heure d’été / d’hiver compris)', () => {
  assert.equal(C.iso(C.parse('2026-02-28')), '2026-02-28');
  assert.equal(C.iso(C.addDays(C.parse('2026-03-28'), 1)), '2026-03-29');
  assert.equal(C.iso(C.addDays(C.parse('2026-03-28'), 2)), '2026-03-30');
  assert.equal(C.iso(C.addDays(C.parse('2026-10-24'), 2)), '2026-10-26');
  assert.equal(C.iso(C.addDays(C.parse('2026-12-31'), 1)), '2027-01-01');
  assert.equal(C.dayDiff('2026-03-30', '2026-03-28'), 2);
  assert.equal(C.dayDiff('2026-01-01', '2026-12-31'), -364);
});

test('dates : lundi de la semaine et numéro de semaine ISO', () => {
  assert.equal(C.iso(C.monday(C.parse(SUN))), MON);
  assert.equal(C.iso(C.monday(C.parse(MON))), MON);
  assert.equal(C.isoWeek(C.parse(TUE)), 40);
  assert.equal(C.isoWeek(C.parse('2026-01-01')), 1);  // jeudi : semaine 1 de 2026
  assert.equal(C.isoWeek(C.parse('2027-01-01')), 53); // vendredi : semaine 53 de 2026
  assert.equal(C.isoWeek(C.parse('2024-12-30')), 1);  // lundi : semaine 1 de 2025
});

test('week-end masqué : un samedi ou un dimanche passe au lundi suivant', () => {
  assert.equal(C.snapDay(SAT, false), NEXT_MON);
  assert.equal(C.snapDay(SUN, false), NEXT_MON);
  assert.equal(C.snapDay(FRI, false), FRI);
  assert.equal(C.snapDay(SAT, true), SAT);
  assert.equal(C.anchorDay(SUN, false), NEXT_MON);
  assert.equal(C.anchorDay(SUN, true), SUN);
});

test('semaine affichée par défaut : la suivante le week-end, si le week-end est masqué', () => {
  assert.equal(C.iso(C.defaultWeek(C.parse(TUE), false)), MON);
  assert.equal(C.iso(C.defaultWeek(C.parse(SAT), false)), NEXT_MON);
  assert.equal(C.iso(C.defaultWeek(C.parse(SAT), true)), MON);
});

test('jour suivant / précédent à l’écran', () => {
  assert.equal(C.iso(C.stepDay(C.parse(FRI), 1, false)), NEXT_MON);
  assert.equal(C.iso(C.stepDay(C.parse(NEXT_MON), -1, false)), FRI);
  assert.equal(C.iso(C.stepDay(C.parse(FRI), 1, true)), SAT);
});

test('jour où une tâche s’affiche', () => {
  const on = (state, date) => ({ state, date });
  assert.equal(C.shownDate(on('todo', '2026-09-10'), hidden(TUE)), TUE);   // à faire en retard : reportée à aujourd'hui
  assert.equal(C.shownDate(on('todo', FRI), hidden(TUE)), FRI);            // à venir : à sa date
  assert.equal(C.shownDate(on('done', '2026-09-10'), hidden(TUE)), '2026-09-10'); // terminée : reste à sa date
  assert.equal(C.shownDate(on('doing', '2026-09-10'), hidden(TUE)), TUE);  // en cours : toujours aujourd'hui
  assert.equal(C.shownDate(on('waiting', '2026-12-01'), hidden(TUE)), TUE); // en attente : toujours aujourd'hui
  assert.equal(C.shownDate(on('todo', SAT), hidden(TUE)), NEXT_MON);       // un samedi à venir, week-end masqué
  assert.equal(C.shownDate(on('todo', SAT), shown(TUE)), SAT);
  assert.equal(C.shownDate(on('waiting', TUE), hidden(SAT)), NEXT_MON);    // le samedi, « aujourd'hui » est lundi
  assert.equal(C.shownDate(on('done', SAT), hidden(TUE)), NEXT_MON);
});

test('tâches reportées sur aujourd’hui depuis la dernière visite', () => {
  const t = (id, state, date, more) => ({ id, state, date, ...more });
  const tasks = [t('a', 'todo', MON), t('b', 'todo', '2026-09-25'), t('c', 'done', MON), t('d', 'doing', MON),
    t('e', 'todo', TUE), t('f', 'todo', FRI), t('g', 'todo', MON, { unplanned:true })];
  const ids = (c, since) => [...C.carriedSince(tasks, c, since)].map(x => x.t.id + '<' + x.from).sort();
  assert.deepEqual(ids(hidden(TUE), MON), ['a<' + MON, 'g<' + MON]);        // lundi → mardi ; déjà reportée avant lundi (b) : non
  assert.deepEqual(ids(withNp(TUE), MON), ['a<' + MON]);                    // non planifiée (réglage actif) : pas sur un jour
  assert.deepEqual(ids(hidden(TUE), TUE), []);                              // déjà vu aujourd'hui
  assert.deepEqual(ids(hidden(TUE), undefined), []);                        // jamais vu ici : rien à montrer
  assert.deepEqual(ids(hidden(TUE), '2026-09-24'), ['a<' + MON, 'b<2026-09-25', 'g<' + MON]); // plusieurs jours d'absence
  assert.deepEqual([...C.carriedSince([t('h', 'todo', SAT)], hidden('2026-10-06'), FRI)].map(x => x.from), [NEXT_MON]); // samedi masqué = lundi
  assert.deepEqual([...C.carriedSince([t('i', 'todo', FRI)], hidden(SAT), FRI)].map(x => x.from), [FRI]); // samedi : « aujourd'hui » est lundi
});

test('tâches reportées : en tête des tâches à faire du jour, sauf celles placées à la main', () => {
  const t = (id, date, more) => ({ id, state:'todo', date, ...more });
  const tasks = [t('x', TUE, { created:1, rank:0 }), t('y', TUE, { created:2, rank:1 }), t('z', TUE, { created:3 }),
    t('b', MON, { created:5 }), t('a', MON, { created:4 }), t('m', MON, { created:6, rank:7 })];
  const carried = C.carriedSince(tasks, hidden(TUE), MON);
  assert.equal(C.carriedFirst(tasks, carried, hidden(TUE)), true);
  const order = [...tasks].sort((p, q) => (p.rank ?? Infinity) - (q.rank ?? Infinity) || p.created - q.created).map(x => x.id).join('');
  assert.equal(order, 'abxymz'); // a, b (création) en tête ; m garde sa place manuelle
  assert.equal(C.carriedFirst(tasks, [], hidden(TUE)), false);
});

test('compteurs de jours et retard', () => {
  assert.equal(C.waitDays({ date:MON, waitingSince:'2026-09-24' }, TUE), 5);
  assert.equal(C.waitDays({ date:FRI }, TUE), 0); // jamais négatif
  assert.equal(C.doingDays({ doingAt:at('2026-09-27', 23, 30) }, TUE), 2);
  assert.equal(C.doingDays({}, TUE), 0);
  assert.equal(C.isLate({ state:'todo', due:MON }, TUE), true);
  assert.equal(C.isLate({ state:'todo', due:TUE }, TUE), false);
  assert.equal(C.isLate({ state:'done', due:MON }, TUE), false);
  assert.equal(C.isLate({ state:'waiting' }, TUE), false);
});

test('déplacer une tâche terminée : sa date de fin suit, même heure', () => {
  const t = { state:'done', date:MON, doneAt:at(MON, 16, 45) };
  C.moveTo(t, FRI);
  assert.equal(t.date, FRI);
  assert.equal(t.doneAt, at(FRI, 16, 45));
});

test('changer d’état', () => {
  const c = hidden(TUE);
  assert.equal(C.applyState({ state:'todo', date:TUE }, 'todo', c), false);

  const early = { state:'todo', date:FRI, rank:3 };
  assert.equal(C.applyState(early, 'done', c), true);
  assert.deepEqual(early, { state:'done', date:FRI, prev:'todo', doneAt:c.now }); // terminée en avance : elle reste au jour où elle était

  const late = { state:'todo', date:'2026-09-10' };
  C.applyState(late, 'doing', c);
  assert.deepEqual(late, { state:'doing', date:TUE, doingAt:c.now });

  const back = { state:'done', date:MON, prev:'todo', doneAt:at(MON) };
  C.applyState(back, 'todo', c);
  assert.equal(back.doneAt, undefined);
  assert.equal(back.date, MON);

  const wait = { state:'todo', date:FRI };
  C.applyState(wait, 'waiting', c);
  assert.equal(wait.date, TUE);
  assert.equal(wait.waitingSince, TUE);

  const rewait = { state:'done', date:MON, prev:'waiting', waitingSince:'2026-09-20', doneAt:at(MON) };
  C.applyState(rewait, 'waiting', c); // rouverte : l'attente reprend depuis son début
  assert.equal(rewait.waitingSince, '2026-09-20');

  const weekend = { state:'todo', date:NEXT_MON };
  C.applyState(weekend, 'doing', hidden(SAT));
  assert.equal(weekend.date, NEXT_MON);
});

test('non planifiée : une tâche à faire sans jour, sans deadline ni répétition', () => {
  const c = withNp(TUE);
  const t = { state:'todo', date:MON, unplanned:true };
  assert.equal(C.isUnplanned(t), true);
  assert.equal(C.shownDate(t, c), null);                     // aucun jour : dans le volet « Non planifiées »
  assert.equal(C.shownDate({ ...t, state:'done' }, c), MON); // le drapeau ne vaut que pour une tâche à faire
  assert.equal(C.unplanBlock({ state:'todo', date:TUE }), '');
  assert.equal(C.unplanBlock({ state:'todo', date:TUE, due:FRI }), 'due');
  assert.equal(C.unplanBlock({ state:'todo', date:TUE, due:TUE, seriesId:'s' }), 'series');
  assert.equal(C.unplanBlock({ state:'doing', date:TUE }), 'state');
  const withDue = { state:'todo', date:TUE, due:FRI };
  assert.equal(C.unplan(withDue), false);                    // refusée : la deadline reste, la tâche aussi
  assert.equal(withDue.unplanned, undefined);
  const free = { state:'todo', date:TUE, rank:4 };
  assert.equal(C.unplan(free), true);
  assert.deepEqual(free, { state:'todo', date:TUE, unplanned:true }); // sa place dans la journée est oubliée
});

test('non planifiée : la planifier, la commencer, la terminer', () => {
  const c = withNp(TUE);
  const planned = { state:'todo', date:MON, unplanned:true, rank:1 };
  C.moveTo(planned, FRI);
  assert.deepEqual(planned, { state:'todo', date:FRI });     // planifiée vendredi, sa place dans le volet oubliée
  const started = { state:'todo', date:'2026-09-10', unplanned:true };
  C.applyState(started, 'doing', c);
  assert.deepEqual(started, { state:'doing', date:TUE, doingAt:c.now }); // en cours : aujourd'hui
  const done = { state:'todo', date:FRI, unplanned:true };
  C.applyState(done, 'done', c);
  assert.equal(done.date, TUE);                              // terminée aujourd'hui, pas au jour qu'elle gardait
  assert.equal(done.unplanned, undefined);
  assert.equal(C.applyState({ state:'todo', date:MON, unplanned:true }, 'todo', c), false);
});

test('non planifiée : pas de répétition ; le rangement retire le drapeau là où il ne vaut pas', () => {
  const c = withNp(TUE), d = { projects:[], series:[], tasks:[{ id:'a', title:'A', state:'todo', date:TUE, unplanned:true }] };
  C.setRepeat(d, d.tasks[0], 'w1', c, () => 's');
  assert.equal(d.series.length, 0);
  assert.equal(d.tasks[0].seriesId, undefined);
  d.tasks.push({ id:'b', title:'B', state:'todo', date:TUE, unplanned:true, due:FRI }, // une deadline : la tâche reprend son jour
    { id:'c', title:'C', state:'done', date:MON, unplanned:true });
  C.tidy(d, c, () => 'x');
  assert.deepEqual(d.tasks.map(t => !!t.unplanned), [true, false, false]);
});

test('non planifiée : réglage de l’espace, désactivé par défaut', () => {
  const t = { state:'todo', date:MON, unplanned:true, rank:3 };
  assert.equal(C.shownDate(t, hidden(TUE)), TUE);           // désactivé : une tâche à faire ordinaire (reportée à aujourd'hui)
  assert.equal(C.shownDate({ ...t, date:FRI }, hidden(TUE)), FRI); // à son ancien jour s'il est à venir
  const d = { projects:[], series:[], tasks:[t] };
  C.setRepeat(d, t, 'w1', hidden(TUE), () => 's');          // désactivé : la répétition est permise
  assert.equal(d.series.length, 1);
  const e = { projects:[], series:[], tasks:[{ id:'a', title:'A', state:'todo', date:MON, unplanned:true, rank:3 }] };
  C.tidy(e, hidden(TUE), () => 'x');                         // le rangement retire le drapeau et la place dans le volet
  assert.deepEqual(e.tasks[0], { id:'a', title:'A', state:'todo', date:MON });
  // le réglage suit l'espace ; absent sur les espaces d'avant, il le reste
  const r = { v:C.DATA_VERSION, gone:{}, spaces:[{ id:C.MAIN, name:'P', hue:255, we:false, created:0 }, { id:'b', name:'B', hue:28, we:false, np:1, created:1 }],
    data:{ [C.MAIN]:C.blank(), b:C.blank() } };
  C.migrate(r, env);
  assert.equal('np' in r.spaces[0], false);
  assert.equal(r.spaces[1].np, true);
});

test('backlog : les tâches qui restent, par jour, puis les non planifiées', () => {
  const WED = '2026-09-30', THU = '2026-10-01';
  const tasks = [
    { id:'fin', state:'done', date:TUE },
    { id:'tard', state:'todo', date:'2026-09-10', rank:1 },     // en retard : aujourd'hui
    { id:'att', state:'waiting', date:MON },
    { id:'cours', state:'doing', date:MON },
    { id:'auj', state:'todo', date:TUE, rank:0 },
    { id:'ven', state:'todo', date:FRI },
    { id:'sam', state:'todo', date:SAT },                        // week-end masqué : lundi suivant
    { id:'np2', state:'todo', date:MON, unplanned:true, rank:1 },
    { id:'np1', state:'todo', date:MON, unplanned:true, rank:0 },
  ];
  const ids = ts => Array.from(ts, t => t.id); // tableaux de l'autre contexte (vm) : recopiés ici
  const b = C.backlog(tasks, withNp(TUE));
  assert.deepEqual(Array.from(b.days, d => [d.date, ids(d.tasks)]), [
    [TUE, ['cours', 'auj', 'tard', 'att']],                     // en cours, à faire (dans leur ordre), en attente ; pas de terminée
    [WED, []], [THU, []],                                       // aujourd'hui et les 3 jours suivants : toujours là, même vides
    [FRI, ['ven']],
    [NEXT_MON, ['sam']],                                        // au-delà, jours sans tâche absents
  ]);
  assert.deepEqual(Array.from(b.days, d => d.fixed), [true, true, true, true, false]);
  assert.deepEqual(Array.from(C.backlog([], withNp(FRI)).days, d => d.date), [FRI, NEXT_MON, '2026-10-06', '2026-10-07']); // week-end sauté
  assert.deepEqual(ids(b.unplanned), ['np1', 'np2']);
  const off = C.backlog(tasks, hidden(TUE));                    // réglage désactivé : aucune non planifiée, elles reprennent un jour
  assert.equal(off.unplanned.length, 0);
  assert.deepEqual(ids(off.days[0].tasks), ['cours', 'auj', 'np1', 'tard', 'np2', 'att']);
  assert.deepEqual(Array.from(C.backlog(tasks, { ...shown(TUE), np:true }).days, d => d.date), [TUE, WED, THU, FRI, SAT]);
});

test('récurrence : dates du rythme', () => {
  const r = (unit, every, start) => ({ unit, every, start });
  assert.equal(C.occAt(r('week', 1, TUE), 1), '2026-10-06');
  assert.equal(C.occAt(r('week', 2, TUE), 3), '2026-11-10');
  // mensuel : le 31 devient le dernier jour des mois plus courts, puis revient au 31
  const m31 = r('month', 1, '2026-01-31');
  assert.deepEqual([1, 2, 3].map(k => C.occAt(m31, k)), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(C.occAt(r('month', 1, '2028-01-31'), 1), '2028-02-29');
  assert.equal(C.occAt(r('month', 3, '2026-11-15'), 1), '2027-02-15');
  // premier / dernier jour hors week-end
  assert.equal(C.firstWd(2026, 1), '2026-02-02'); // le 1er février 2026 est un dimanche
  assert.equal(C.lastWd(2026, 9), '2026-10-30');  // le 31 octobre 2026 est un samedi
  assert.equal(C.occAt(r('first', 1, '2026-02-02'), 1), '2026-03-02');
  assert.equal(C.occAt(r('last', 1, '2026-10-30'), 1), '2026-11-30');
  assert.equal(C.occAt(r('last', 1, '2026-10-30'), 3), '2027-01-29'); // année suivante
  // premier / dernier lundi, mardi… du mois : le jour de la semaine de la date de départ
  assert.equal(C.firstDow(2026, 11, 1), '2026-12-07');  // premier lundi de décembre 2026
  assert.equal(C.lastDow(2026, 11, 4), '2026-12-31');   // dernier jeudi
  assert.deepEqual([1, 2, 3].map(k => C.occAt(r('firstDow', 1, '2026-12-07'), k)), ['2027-01-04', '2027-02-01', '2027-03-01']);
  assert.deepEqual([1, 2].map(k => C.occAt(r('lastDow', 1, '2026-12-31'), k)), ['2027-01-28', '2027-02-25']);
  assert.equal(C.occAt(r('lastDow', 1, '2026-11-27'), 1), '2026-12-25'); // dernier vendredi
});

test('récurrence : prochaine occurrence, jamais dans le passé', () => {
  const weekly = { unit:'week', every:1, start:'2026-09-01' };
  assert.equal(C.nextOcc(weekly, '2026-09-01', TUE), TUE);        // les semaines manquées sont sautées
  assert.equal(C.nextOcc(weekly, TUE, TUE), '2026-10-06');
  assert.equal(C.nextOcc(weekly, '2026-09-15', '2026-09-16'), '2026-09-22');
});

test('récurrence : jour où l’occurrence est placée', () => {
  assert.equal(C.occDay('2026-10-10', hidden(TUE)), '2026-10-09');   // samedi : vendredi d'avant
  assert.equal(C.occDay('2026-10-11', hidden(TUE)), '2026-10-09');   // dimanche : idem
  assert.equal(C.occDay(SAT, hidden(SAT)), NEXT_MON);                // ce week-end : vendredi passé, donc lundi
  assert.equal(C.occDay('2026-10-10', shown(TUE)), '2026-10-10');
  assert.equal(C.occDay(MON, hidden(TUE)), TUE);                     // jamais avant aujourd'hui
});

test('récurrence : choix proposés dans « Répéter »', () => {
  const has = (day, k, keep) => C.repeatKeys(day, keep).includes(k);
  assert.equal(has('2026-10-01', 'f1'), true);  // jeudi 1er octobre : premier jour hors week-end
  assert.equal(has('2026-10-01', 'l1'), false);
  assert.equal(has('2026-10-30', 'l1'), true);
  assert.equal(has('2026-10-15', 'f1'), false);
  assert.equal(has('2026-10-15', 'f1', 'f1'), true); // règle déjà en place : gardée
  assert.equal(has('2026-10-15', 'w2'), true);
  // premier / dernier lundi… : seulement le premier / dernier de ce jour-là dans le mois
  assert.equal(has('2026-12-07', 'p1'), true);   // premier lundi
  assert.equal(has('2026-12-07', 'd1'), false);
  assert.equal(has('2026-12-14', 'p1'), false);
  assert.equal(has('2026-12-14', 'p1', 'p1'), true);
  assert.equal(has('2026-12-28', 'd1'), true);   // dernier lundi
  assert.equal(C.repeatLabel('p1', '2026-12-07'), 'Tous les mois, premier lundi');
  assert.equal(C.repeatLabel('d1', '2026-12-31'), 'Tous les mois, dernier jeudi');
  assert.equal(C.repeatLabel('w1', '2026-12-31'), 'Toutes les semaines');
  assert.equal(C.repeatKey({ unit:'lastDow', every:1 }), 'd1');
  assert.equal(C.repeatKey({ unit:'first', every:1 }), 'f1');
  assert.equal(C.repeatKey(null), '');
});

test('couleurs des tags', () => {
  assert.equal(C.hueGap(350, 10), 20);
  assert.equal(C.hueGap(10, 350), 20);
  assert.equal(C.pickHue([]), C.HUES[0]);
  assert.equal(C.pickHue([255, 30]), 155); // 28 est trop proche de 30
  const full = C.pickHue(C.HUES);          // palette pleine : la teinte la plus éloignée de toutes
  assert.ok(C.HUES.every(h => C.hueGap(full, h) >= 15));
});

test('tags actifs : 30 jours de grâce, et toujours les 8 plus récents', () => {
  const tags = n => Array.from({ length:n }, (_, i) => ({ id:'p' + i, name:'Tag ' + i }));
  const done = (id, date) => ({ id:'t' + id + date, projectId:id, state:'done', date });
  const ids = s => [...s].sort();
  const c = hidden(FRI);
  // peu de tags : aucun ne devient ancien, même inutilisé depuis longtemps
  assert.deepEqual(ids(C.activeTags(tags(3), [done('p0', '2025-01-06'), done('p1', '2026-03-02')], c)), ['p0', 'p1', 'p2']);
  // beaucoup de tags : on garde ceux des 30 derniers jours, puis on complète jusqu'à 8 avec les plus récents
  const many = tags(12), old = d => C.iso(C.addDays(C.parse(FRI), -d));
  const tasks = many.map((p, i) => done(p.id, old(10 + 10 * i))); // p0 il y a 10 j, p1 20 j, p2 30 j (hors délai), … p11 120 j
  const on = C.activeTags(many, tasks, c);
  assert.equal(on.size, 8);
  assert.deepEqual(ids(on), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
  // plus de 8 tags récents : tous restent actifs
  const recent = many.map((p, i) => done(p.id, old(i)));
  assert.equal(C.activeTags(many, recent, c).size, 12);
  // sans tâche, en cours, en attente ou non planifié : actif quelle que soit sa date
  const t2 = [...tasks];
  t2[11] = { id:'w', projectId:'p11', state:'waiting', date:'2025-01-06' };
  t2[10] = { id:'u', projectId:'p10', state:'todo', unplanned:true, date:'2025-01-06' };
  const on2 = C.activeTags([...many, { id:'neuf', name:'Neuf' }], t2, withNp(FRI));
  assert.ok(on2.has('p11') && on2.has('p10') && on2.has('neuf'));
  // p0, p1 (moins de 30 j) + p10, p11, neuf = 5 : complétés par les 3 plus récents (p2, p3, p4) ; p5 et au-delà restent anciens
  assert.deepEqual(ids(on2), ['neuf', 'p0', 'p1', 'p10', 'p11', 'p2', 'p3', 'p4']);
});

/* ---------- données enregistrées : version et migrations ---------- */
let n = 0;
const env = { now:at(TUE, 9), uid:() => 'new' + ++n, oldSamples:() => ({ titles:['Point hebdo équipe', 'Chiffrer le lot 2'], tags:['int', 'av'] }) };
const copy = o => JSON.parse(JSON.stringify(o));
// données complètes (à jour) autour des données d'un seul espace, le premier
const wrap = (s, we = false) => ({ v:C.DATA_VERSION, spaces:[{ id:C.MAIN, name:'Principal', hue:255, we, created:0 }], data:{ [C.MAIN]:s }, gone:{} });
const main = d => d.data[C.MAIN];

test('migration : une copie sans version reçoit toutes les étapes', () => {
  const d = {
    projects:[{ id:'int', name:'Interne', hue:75 }, { id:'av', name:'Avant-vente', hue:155 }, { id:'perso', name:'Perso', hue:255 }],
    tasks:[
      { id:'a', title:'Point hebdo équipe', projectId:'int', state:'done', date:MON },   // ancien exemple : retiré
      { id:'b', title:'Chiffrer le lot 2', projectId:'av', state:'todo', date:MON },     // idem ; son tag part avec lui
      { id:'c', title:'Ma tâche', projectId:'int', state:'doing', date:MON },            // à moi, sur un tag d'exemple : gardée
      { id:'d', title:'Revue', projectId:'perso', state:'todo', date:FRI, seriesId:'s1', occ:FRI }
    ],
    sample:true, sampleNext:true
  };
  assert.equal(C.migrate(d, env), 'ok');
  assert.equal(d.v, C.DATA_VERSION);
  const s = main(d);
  assert.deepEqual(s.tasks.map(t => t.id), ['c', 'd']);
  assert.deepEqual(s.projects.map(p => p.id), ['int', 'perso']);
  assert.equal(s.sample, undefined);
  assert.equal(s.sampleNext, undefined);
  assert.equal(s.series.length, 0);                // étape 1 : la liste des séries existe
  assert.equal(s.tasks[1].due, FRI);               // étape 2 : l'occurrence a sa deadline
  assert.equal(s.tasks[0].doingAt, env.now);       // étape 4 : le compteur « en cours » démarre
  assert.deepEqual(copy(s.gone), {});              // étape 5 : les suppressions sont retenues
});

test('migration : une copie à jour ne change pas, et migrer deux fois revient au même', () => {
  const d = { projects:[{ id:'p', name:'P', hue:10 }], tasks:[{ id:'t', title:'T', projectId:'p', state:'todo', date:TUE }], series:[] };
  C.migrate(d, env);
  const once = copy(d);
  assert.equal(C.migrate(d, env), 'ok');
  assert.equal(JSON.stringify(d), JSON.stringify(once));
});

test('migration : seules les étapes manquantes sont appliquées', () => {
  // enregistrée en version 3 : l'étape 4 s'applique
  const v3 = { v:3, projects:[], series:[], tasks:[{ id:'t', title:'T', state:'doing', date:TUE }] };
  C.migrate(v3, env);
  assert.equal(main(v3).tasks[0].doingAt, env.now);
  // enregistrée en version 4 : rien n'est rejoué
  const v4 = { v:4, projects:[], series:[], tasks:[{ id:'t', title:'T', state:'doing', date:TUE }] };
  C.migrate(v4, env);
  assert.equal(main(v4).tasks[0].doingAt, undefined);
  // les exemples récents (marqués « ex ») ne sont jamais pris pour les anciens : ils partent dans l'espace Démo
  const ex = { projects:[{ id:'int', name:'Interne', hue:75 }], series:[], sample:true,
    tasks:[{ id:'a', title:'Point hebdo équipe', projectId:'int', state:'todo', date:TUE, ex:true }] };
  C.migrate(ex, env);
  assert.equal(main(ex).tasks.length, 0);
  assert.deepEqual(ex.data['demo-' + C.MAIN].tasks.map(t => t.id), ['a']);
});

test('migration : version 8 (tâches non planifiées), rien ne change dans une copie de la version 7', () => {
  const d = wrap({ projects:[], series:[], gone:{}, tasks:[{ id:'t', title:'T', state:'todo', date:TUE }] });
  d.v = 7;
  const before = copy(main(d).tasks);
  assert.equal(C.migrate(d, env), 'ok');
  assert.equal(d.v, C.DATA_VERSION); // et l'étape 9 ne touche pas une tâche sans note
  assert.deepEqual(copy(main(d).tasks), before);
});

test('migration : une copie d’une version plus récente reste intacte', () => {
  const d = { v:C.DATA_VERSION + 1, projects:[], tasks:[{ id:'x"y', title:'T', state:'nouvel-état', date:TUE }], autre:'inconnu' };
  const before = copy(d);
  assert.equal(C.migrate(d, env), 'newer');
  assert.deepEqual(d, before);
});

test('migration : ce qui n’est pas une copie d’Ancrage est refusé', () => {
  assert.equal(C.migrate(null, env), 'bad');
  assert.equal(C.migrate({ tasks:[] }, env), 'bad');
  assert.equal(C.migrate({ tasks:{}, projects:[] }, env), 'bad');
  assert.equal(C.migrate('texte', env), 'bad');
  assert.equal(C.migrate({ v:C.DATA_VERSION, tasks:[], projects:[] }, env), 'bad'); // à jour, mais sans espaces
});

test('à chaque chargement : identifiants invalides remplacés, liens suivis', () => {
  const evil = 'x" onmouseover="alert(1)';
  const d = wrap({ projects:[{ id:evil, name:'Piège', hue:'1;color:red' }],
    series:[{ id:evil, every:1, unit:'week', start:TUE, last:TUE, tpl:{ title:'T', projectId:evil } }],
    tasks:[{ id:evil, title:'T', projectId:evil, state:'todo', date:TUE, seriesId:evil, occ:TUE },
           { id:'ok-1', title:'U', projectId:'disparu"', state:'todo', date:TUE, seriesId:'inconnu"', occ:TUE }] });
  C.migrate(d, env);
  const [p] = main(d).projects, [s] = main(d).series, [t, u] = main(d).tasks;
  assert.ok([p.id, s.id, t.id].every(id => C.safeId(id) === id));
  assert.equal(p.hue, 0);
  assert.equal(t.projectId, p.id);
  assert.equal(t.seriesId, s.id);
  assert.equal(s.tpl.projectId, p.id);
  assert.equal(u.id, 'ok-1');
  assert.equal(u.projectId, null);                        // lien invalide vers un tag : retiré
  assert.equal(u.seriesId, undefined); assert.equal(u.occ, undefined);
});

test('migration : les exemples en attente du bandeau passent dans un espace « Démo », le même sur deux appareils', () => {
  const v6 = () => ({ v:6, gone:{}, spaces:[{ id:C.MAIN, name:'Principal', hue:255, we:true, created:0 }, { id:'perso', name:'Perso', hue:28, we:false, created:1 }],
    data:{
      [C.MAIN]:{ gone:{}, series:[], sample:true,
        projects:[{ id:'int', name:'Interne', hue:75 }, { id:'mig', name:'Migration SI', hue:28 }, { id:'p', name:'Perso', hue:200 }],
        tasks:[{ id:'e1', title:'Point hebdo équipe', projectId:'int', state:'done', date:MON, ex:true },
               { id:'e2', title:'Relancer le fournisseur ETL', projectId:'mig', state:'todo', date:TUE, ex:true },
               { id:'m1', title:'Ma tâche', projectId:'int', state:'todo', date:TUE }] },     // à moi, sur un tag d'exemple : reste
      perso:{ gone:{}, series:[], projects:[], tasks:[{ id:'x', title:'Courses', state:'todo', date:TUE }] } } });
  const a = v6(), b = v6();
  assert.equal(C.migrate(a, env), 'ok'); C.migrate(b, env);
  assert.equal(names(a), 'Principal · Perso · Démo');
  const demo = a.spaces[2], d = a.data[demo.id];
  assert.equal(demo.id, 'demo-' + C.MAIN);
  assert.equal(demo.we, true);                                              // le week-end de l'espace d'où viennent les exemples
  assert.ok([255, 28].every(h => C.hueGap(h, demo.hue) >= C.HUE_NEAR));      // une couleur libre
  assert.deepEqual(d.tasks.map(t => t.id), ['e1', 'e2']);
  assert.deepEqual(d.projects.map(p => p.id), ['int', 'mig']);               // copies des tags des exemples
  assert.ok(d.tasks.every(t => !('ex' in t)));
  assert.deepEqual(main(a).tasks.map(t => t.id), ['m1']);
  assert.equal(main(a).sample, undefined);
  assert.equal(a.data.perso.tasks.length, 1);
  assert.equal(names(C.mergeAll(a, b, T0)), 'Principal · Perso · Démo');    // pas deux « Démo »
});

/* ---------- tâches récurrentes dans les données, et rangement avant chaque enregistrement ---------- */
const data = () => ({ projects:[{ id:'p', name:'Perso', hue:255 }], series:[],
  tasks:[{ id:'t1', title:'Revue hebdo', projectId:'p', note:'Ordre du jour', state:'todo', date:TUE }] });
let k = 0; const newId = () => 'id' + ++k;

test('récurrence : créer la règle, terminer, l’occurrence suivante arrive', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  C.setRepeat(d, t, 'w1', c, newId);
  assert.equal(d.series.length, 1);
  assert.equal(t.seriesId, d.series[0].id);
  assert.equal(t.occ, TUE); assert.equal(t.due, TUE);
  assert.equal(C.syncSeries(d, c, newId), false); // une occurrence est encore ouverte
  C.applyState(t, 'done', c);
  assert.equal(C.syncSeries(d, c, newId), true);
  const next = d.tasks[1];
  assert.deepEqual([next.title, next.projectId, next.note, next.state, next.date, next.due, next.occ],
    ['Revue hebdo', 'p', 'Ordre du jour', 'todo', '2026-10-06', '2026-10-06', '2026-10-06']);
  assert.equal(d.series[0].last, '2026-10-06');
});

test('récurrence : rouvrir l’occurrence terminée retire la suivante encore à faire', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  C.setRepeat(d, t, 'w1', c, newId); C.applyState(t, 'done', c); C.syncSeries(d, c, newId);
  C.applyState(t, 'todo', c); C.dropSuccessor(d, t);
  assert.equal(d.tasks.length, 1);
  assert.equal(d.series[0].last, TUE);
});

test('récurrence : changer de rythme déplace l’occurrence déjà créée ; arrêter rend les tâches ordinaires', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  C.setRepeat(d, t, 'w1', c, newId); C.applyState(t, 'done', c); C.syncSeries(d, c, newId);
  C.setRepeat(d, t, 'w2', c, newId);
  assert.equal(d.tasks[1].occ, '2026-10-13');
  assert.equal(d.tasks[1].date, '2026-10-13');
  C.setRepeat(d, t, '', c, newId);
  assert.equal(d.series.length, 0);
  assert.ok(d.tasks.every(x => x.seriesId === undefined && x.occ === undefined));
});

test('récurrence : une occurrence un samedi est placée le vendredi, week-end masqué', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  t.date = SAT;
  C.setRepeat(d, t, 'w1', shown(TUE), newId); // règle posée un samedi, week-end affiché
  C.applyState(t, 'done', shown(TUE));
  C.syncSeries(d, c, newId);                  // puis le week-end est masqué
  assert.equal(d.tasks[1].occ, '2026-10-10');
  assert.equal(d.tasks[1].date, '2026-10-09');
});

test('rangement : modèle de la règle = dernière occurrence, tags inutilisés retirés', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  d.projects.push({ id:'vide', name:'Vide', hue:28 }, { id:'garde', name:'Gardé', hue:155, saved:true });
  C.setRepeat(d, t, 'w1', c, newId);
  t.title = 'Revue de la semaine';
  assert.equal(C.tidy(d, c, newId), false);
  assert.equal(d.series[0].tpl.title, 'Revue de la semaine');
  assert.deepEqual(d.projects.map(p => p.id), ['p', 'garde']);
  // toutes les occurrences supprimées : la règle garde son modèle, et son tag
  d.tasks = [];
  assert.equal(C.tidy(d, c, newId), true);   // la suivante est créée depuis le modèle
  assert.equal(d.tasks[0].title, 'Revue de la semaine');
  assert.equal(d.tasks[0].projectId, 'p');
  assert.ok(d.projects.some(p => p.id === 'p'));
});

/* ---------- synchronisation : deux copies fusionnées tâche par tâche ---------- */
const H = 3600e3, T0 = at(TUE, 8);
// un appareil : ses données, et ce qu'il avait au dernier enregistrement (comme save() dans l'appli)
function device(d) { const dev = { d:copy(d) }; dev.base = C.snapshot(dev.d); return dev; }
const saveOn = (dev, now) => { C.stamp(dev.d, dev.base, now); dev.base = C.snapshot(dev.d); };
const receive = (dev, other, now) => { dev.d = C.merge(dev.d, copy(other.d), now); dev.base = C.snapshot(dev.d); };
const titles = d => d.tasks.map(t => t.title + ':' + t.state).sort().join(' · ');
const account = () => ({ gone:{}, series:[], projects:[{ id:'p', name:'Perso', hue:255 }],
  tasks:['A', 'B', 'C', 'D'].map((x, i) => ({ id:'t' + x, title:x, projectId:'p', state:'todo', date:TUE, created:i })) });

test('fusion : téléphone hors ligne et ordinateur, les deux changements survivent', () => {
  const phone = device(account()), pc = device(account());
  phone.d.tasks.push({ id:'tG', title:'Appeler le garage', projectId:null, state:'todo', date:TUE, created:9 });
  saveOn(phone, T0 + H);
  pc.d.tasks.filter(t => t.id !== 'tD').forEach(t => { t.state = 'done'; }); // 3 tâches terminées
  saveOn(pc, T0 + 2 * H);
  const ab = C.merge(phone.d, pc.d, T0 + 3 * H), ba = C.merge(pc.d, phone.d, T0 + 3 * H);
  assert.equal(titles(ab), 'A:done · Appeler le garage:todo · B:done · C:done · D:todo');
  assert.equal(C.digest(ab), C.digest(ba)); // même résultat sur les deux appareils
});

test('fusion : même tâche modifiée des deux côtés, la plus récente l’emporte', () => {
  const a = device(account()), b = device(account());
  a.d.tasks[0].title = 'A (téléphone)'; saveOn(a, T0 + H);
  b.d.tasks[0].title = 'A (ordinateur)'; saveOn(b, T0 + 2 * H);
  assert.equal(C.merge(a.d, b.d, T0 + 3 * H).tasks.find(t => t.id === 'tA').title, 'A (ordinateur)');
  assert.equal(C.merge(b.d, a.d, T0 + 3 * H).tasks.find(t => t.id === 'tA').title, 'A (ordinateur)');
});

test('fusion : une suppression se propage, sauf si la tâche a été modifiée après ailleurs', () => {
  const a = device(account()), b = device(account());
  a.d.tasks = a.d.tasks.filter(t => t.id !== 'tA'); saveOn(a, T0 + H);
  assert.equal(a.d.gone['t:tA'], T0 + H);
  assert.ok(!C.merge(a.d, b.d, T0 + 2 * H).tasks.some(t => t.id === 'tA'));  // b n'y a pas touché : supprimée
  b.d.tasks[0].state = 'doing'; saveOn(b, T0 + 2 * H);                        // b la commence après la suppression
  const m = C.merge(a.d, b.d, T0 + 3 * H);
  assert.equal(m.tasks.find(t => t.id === 'tA').state, 'doing');
  assert.equal(m.gone['t:tA'], undefined);
});

test('fusion : « Annuler » l’emporte sur le changement annulé, déjà parti vers le compte', () => {
  const pc = device(account()), phone = device(account());
  const before = copy(pc.d);
  pc.d.tasks[0].state = 'done'; saveOn(pc, T0 + H);   // terminée, envoyée au compte…
  receive(phone, pc, T0 + H);                          // …et reçue par le téléphone
  pc.d = copy(before); saveOn(pc, T0 + H + 5e3);       // Annuler, 5 secondes après
  receive(phone, pc, T0 + 2 * H);
  assert.equal(phone.d.tasks.find(t => t.id === 'tA').state, 'todo');
  // et une tâche supprimée puis rétablie par Annuler revient partout
  const kept = copy(pc.d);
  pc.d.tasks.shift(); saveOn(pc, T0 + 3 * H); receive(phone, pc, T0 + 3 * H);
  assert.ok(!phone.d.tasks.some(t => t.id === 'tA'));
  pc.d = copy(kept); saveOn(pc, T0 + 3 * H + 4e3); receive(phone, pc, T0 + 4 * H);
  assert.ok(phone.d.tasks.some(t => t.id === 'tA'));
});

test('fusion : un tag retiré d’un côté mais utilisé de l’autre est gardé', () => {
  const a = device(account()), b = device(account());
  a.d.projects.push({ id:'q', name:'Client', hue:28, saved:true }); saveOn(a, T0);
  receive(b, a, T0);
  a.d.projects = a.d.projects.filter(p => p.id !== 'q'); saveOn(a, T0 + 2 * H); // supprimé ici…
  b.d.tasks[1].projectId = 'q'; saveOn(b, T0 + H);                              // …pendant qu'une tâche le prend là-bas
  const m = C.merge(a.d, b.d, T0 + 3 * H);
  assert.equal(m.tasks.find(t => t.id === 'tB').projectId, 'q');
  assert.ok(m.projects.some(p => p.id === 'q'));
});

test('fusion : répétition arrêtée d’un côté, les occurrences de l’autre deviennent ordinaires', () => {
  const a = device(account()), c = hidden(TUE);
  C.setRepeat(a.d, a.d.tasks[0], 'w1', c, () => 'rule'); saveOn(a, T0);
  const b = device(a.d);
  C.setRepeat(a.d, a.d.tasks[0], '', c, newId); saveOn(a, T0 + 2 * H);          // arrêtée ici
  C.applyState(b.d.tasks[0], 'done', c); C.syncSeries(b.d, c, () => 'next'); saveOn(b, T0 + H); // là-bas : terminée, la suivante créée
  const m = C.merge(a.d, b.d, T0 + 3 * H);
  assert.equal(m.series.length, 0);
  assert.ok(m.tasks.every(t => !t.seriesId && !t.occ));
  assert.ok(m.tasks.some(t => t.id === 'next'));
});

test('fusion : seuls les éléments changés sont datés ; pierres tombales oubliées après 60 jours', () => {
  const a = device(account());
  a.d.tasks[1].note = 'Nouvelle note'; saveOn(a, T0);
  assert.deepEqual(a.d.tasks.map(t => t.mt ?? null), [null, T0, null, null]);
  a.d.tasks.pop(); saveOn(a, T0);
  assert.equal(C.merge(a.d, a.d, T0 + 59 * 864e5).gone['t:tD'], T0);
  assert.equal(C.merge(a.d, a.d, T0 + 61 * 864e5).gone['t:tD'], undefined);
});

test('fusion : « seulement celles de ce navigateur » à la connexion supprime les autres du compte', () => {
  const mine = device(account()), acc = account();
  acc.tasks.push({ id:'tX', title:'Du compte', state:'todo', date:TUE, created:5, mt:T0 - H });
  C.dropOthers(mine.d, acc, T0);
  assert.ok(!C.merge(mine.d, acc, T0).tasks.some(t => t.id === 'tX'));
});

test('fusion : deux appareils s’accordent en un aller-retour, sans se renvoyer les copies en boucle', () => {
  const a = device(account()), b = device(account());
  a.d.tasks[0].state = 'done'; saveOn(a, T0 + H);
  b.d.tasks.pop(); saveOn(b, T0 + 2 * H);
  // b reçoit la copie de a : il a en plus sa suppression, il renvoie donc la fusion (extra)
  const mb = C.merge(b.d, copy(a.d), T0 + 3 * H);
  assert.notEqual(C.digest(mb), C.digest(a.d));
  // a reçoit cette fusion : il n'a rien de plus, rien à renvoyer ; les deux copies sont identiques
  const ma = C.merge(a.d, copy(mb), T0 + 3 * H);
  assert.equal(C.digest(ma), C.digest(mb));
  // une trace de suppression expirée d'un côté seulement ne relance pas d'envoi
  const stale = copy(ma); stale.gone['t:vieux'] = T0 - 61 * 864e5;
  assert.equal(C.digest(C.merge(ma, stale, T0 + 3 * H)), C.digest(stale));
});

/* ---------- espaces de travail : chacun ses tags, ses tâches et ses règles ---------- */
const flat = () => ({ v:5, gone:{}, series:[], projects:[{ id:'p', name:'Perso', hue:255 }],
  tasks:[{ id:'t1', title:'Revue', projectId:'p', state:'todo', date:TUE }], sample:true });
// un appareil avec toutes ses données, et ce qu'il avait au dernier enregistrement (comme save() dans l'appli)
function deviceAll(r) { const dev = { d:copy(r) }; dev.base = C.snapshotAll(dev.d); return dev; }
const saveAll = (dev, now) => { C.stampAll(dev.d, dev.base, now); dev.base = C.snapshotAll(dev.d); };
const names = r => r.spaces.map(s => s.name).join(' · ');
const addSpace = (r, id, name, created) => { r.spaces.push({ id, name, hue:28, we:true, created }); r.data[id] = C.blank(); return r.data[id]; };
const twoSpaces = () => { const r = wrap(account()); addSpace(r, 'perso', 'Perso', T0 - H); return r; };

test('espaces : les données d’avant deviennent le premier espace, le même sur deux appareils', () => {
  const a = flat(), b = flat();
  assert.equal(C.migrate(a, { ...env, showWe:true }), 'ok');
  C.migrate(b, env);
  assert.deepEqual(copy(a.spaces.map(s => [s.id, s.name, s.we])), [[C.MAIN, 'Principal', true]]); // le week-end de ce navigateur
  assert.deepEqual(Object.keys(a).sort(), ['data', 'gone', 'spaces', 'v']);
  assert.equal(main(a).tasks[0].title, 'Revue');
  assert.equal(main(a).sample, undefined);  // plus aucune tâche d'exemple : bandeau retiré
  assert.equal(names(C.mergeAll(a, b, T0)), 'Principal'); // pas deux « Principal »
});

test('espaces : à chaque chargement, espaces remis en ordre', () => {
  const r = { v:C.DATA_VERSION, gone:{},
    spaces:[{ id:C.MAIN, name:'  Travail ', hue:'40', created:0 }, { id:'x"y', name:'', hue:28, created:1 }, { id:C.MAIN, name:'Doublon' }, { id:'vide', name:'Vide', created:2 }, null],
    data:{ [C.MAIN]:{ projects:[], tasks:[{ id:'t', title:'T', state:'todo', date:TUE }] }, 'x"y':{ projects:[], tasks:[] }, orphelin:{ projects:[], tasks:[] } } };
  assert.equal(C.migrate(r, env), 'ok');
  assert.deepEqual(r.spaces.map(s => s.name), ['Travail', 'Sans nom', 'Vide']);
  const [w, x, v] = r.spaces;
  assert.equal(w.hue, 40); assert.equal(w.we, false);
  assert.equal(C.safeId(x.id), x.id);                     // identifiant invalide remplacé, ses données suivent
  assert.ok(Array.isArray(r.data[x.id].tasks));
  assert.deepEqual(copy(r.data[v.id]), { projects:[], tasks:[], series:[], gone:{} }); // données manquantes : espace vide
  assert.deepEqual(Object.keys(r.data).sort(), [C.MAIN, v.id, x.id].sort());          // données sans espace : retirées
  assert.deepEqual(copy(main(r).gone), {}); assert.deepEqual(copy(main(r).series), []);
  // plus aucun espace : un premier espace est recréé
  const none = { v:C.DATA_VERSION, spaces:[], data:{}, gone:{} };
  C.migrate(none, env);
  assert.equal(names(none), 'Principal');
});

test('espaces : les mêmes identifiants dans deux espaces ne se mélangent pas', () => {
  const a = deviceAll(twoSpaces());
  a.d.data.perso.projects.push({ id:'p', name:'Maison', hue:155 });
  a.d.data.perso.tasks.push({ id:'tA', title:'Courses', projectId:'p', state:'todo', date:TUE });
  saveAll(a, T0);
  const b = deviceAll(a.d);
  b.d.data[C.MAIN].tasks.find(t => t.id === 'tA').state = 'done'; saveAll(b, T0 + H);
  const m = C.mergeAll(a.d, b.d, T0 + 2 * H);
  assert.equal(m.data.perso.tasks[0].title, 'Courses');
  assert.equal(m.data.perso.tasks[0].state, 'todo');
  assert.equal(m.data.perso.projects[0].name, 'Maison');
  assert.equal(m.data[C.MAIN].projects[0].name, 'Perso');
  assert.equal(m.data[C.MAIN].tasks.find(t => t.id === 'tA').state, 'done');
});

test('espaces : un espace créé sur un appareil arrive sur l’autre, dans le même ordre', () => {
  const a = deviceAll(wrap(account())), b = deviceAll(wrap(account()));
  addSpace(a.d, 'perso', 'Perso', T0 + H).tasks.push({ id:'x', title:'Jardin', state:'todo', date:TUE }); saveAll(a, T0 + H);
  addSpace(b.d, 'asso', 'Asso', T0 + 2 * H); saveAll(b, T0 + 2 * H);
  const ab = C.mergeAll(a.d, b.d, T0 + 3 * H), ba = C.mergeAll(b.d, a.d, T0 + 3 * H);
  assert.equal(names(ab), 'Principal · Perso · Asso');
  assert.equal(C.digestAll(ab), C.digestAll(ba));
  assert.equal(ab.data.perso.tasks[0].title, 'Jardin');
  assert.equal(ab.spaces[1].mt, T0 + H); // daté à sa création
});

test('espaces : renommé des deux côtés, le plus récent l’emporte', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  a.d.spaces[1].name = 'Maison'; saveAll(a, T0 + 2 * H);
  b.d.spaces[1].name = 'Vie perso'; b.d.spaces[1].we = false; saveAll(b, T0 + H);
  const m = C.mergeAll(b.d, a.d, T0 + 3 * H);
  assert.equal(m.spaces[1].name, 'Maison');
  assert.equal(m.spaces[1].we, true); // l'espace se fusionne en entier, comme une tâche
  assert.equal(m.spaces[0].mt, undefined); // rien changé au premier : pas daté
});

test('espaces : la vue de l’espace (Adaptatif absent) suit sur l’autre appareil', () => {
  const r = { v:C.DATA_VERSION, gone:{}, data:{},
    spaces:[{ id:C.MAIN, name:'A', view:'week' }, { id:'b', name:'B', view:'backlog' }, { id:'c', name:'C', view:'rolling' }, { id:'d', name:'D', view:'liste' }] };
  C.migrate(r, env);
  assert.deepEqual(r.spaces.map(s => s.view), ['week', 'backlog', undefined, undefined]);
  assert.ok(r.spaces.every(s => s.view !== undefined || !('view' in s))); // rien d'enregistré pour Adaptatif
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  a.d.spaces[1].view = 'week'; saveAll(a, T0 + H);
  const m = C.mergeAll(b.d, a.d, T0 + 2 * H);
  assert.equal(m.spaces[1].view, 'week');
  assert.equal(m.spaces[0].view, undefined);
});

test('espaces : une suppression se propage, sauf si l’espace a changé après ailleurs', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  a.d.spaces.pop(); delete a.d.data.perso; saveAll(a, T0 + H);
  assert.equal(a.d.gone['w:perso'], T0 + H);
  assert.equal(names(C.mergeAll(a.d, b.d, T0 + 2 * H)), 'Principal');        // b n'y a pas touché : supprimé
  b.d.data.perso.tasks.push({ id:'n', title:'Nouvelle', state:'todo', date:TUE }); saveAll(b, T0 + 2 * H); // ajoutée après
  const m = C.mergeAll(a.d, b.d, T0 + 3 * H);
  assert.equal(names(m), 'Principal · Perso');                                // revenu, avec son contenu
  assert.equal(m.data.perso.tasks[0].title, 'Nouvelle');
  assert.equal(m.gone['w:perso'], undefined);
  // une tâche ajoutée avant la suppression ne le fait pas revenir
  const c = deviceAll(twoSpaces());
  c.d.data.perso.tasks.push({ id:'v', title:'Vieille', state:'todo', date:TUE }); saveAll(c, T0);
  assert.equal(names(C.mergeAll(c.d, a.d, T0 + 3 * H)), 'Principal');
});

test('espaces : chaque appareil supprime un espace différent, il en reste un', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  a.d.spaces.shift(); delete a.d.data[C.MAIN]; saveAll(a, T0 + H);
  b.d.spaces.pop(); delete b.d.data.perso; saveAll(b, T0 + H);
  const m = C.mergeAll(a.d, b.d, T0 + 2 * H);
  assert.equal(m.spaces.length, 1);
  assert.ok(C.isData(m.data[m.spaces[0].id]));
});

test('espaces : « seulement celles de ce navigateur » supprime aussi les espaces du seul compte', () => {
  const mine = deviceAll(wrap(account())), acc = twoSpaces();
  acc.data.perso.tasks.push({ id:'x', title:'Du compte', state:'todo', date:TUE, mt:T0 - H });
  acc.spaces[1].mt = T0 - 2 * H;
  C.dropOthersAll(mine.d, acc, T0);
  assert.equal(names(C.mergeAll(mine.d, acc, T0)), 'Principal');
});

test('espaces : deux appareils s’accordent en un aller-retour', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  a.d.data.perso.tasks.push({ id:'x', title:'Jardin', state:'todo', date:TUE }); saveAll(a, T0 + H);
  b.d.spaces[0].name = 'Travail'; saveAll(b, T0 + 2 * H);
  const mb = C.mergeAll(b.d, copy(a.d), T0 + 3 * H);
  assert.notEqual(C.digestAll(mb), C.digestAll(a.d));   // b a le renommage en plus : il renvoie la fusion
  const ma = C.mergeAll(a.d, copy(mb), T0 + 3 * H);
  assert.equal(C.digestAll(ma), C.digestAll(mb));      // a n'a rien de plus : rien à renvoyer
  assert.equal(names(ma), 'Travail · Perso');
});

test('espaces : un navigateur neuf, jamais modifié, prend la copie du compte telle quelle', () => {
  assert.equal(C.isPristine(C.initial(false)), true);
  // le compte a supprimé « Principal » il y a longtemps (trace expirée) : une fusion le ferait revenir, d'où le remplacement
  const acc = twoSpaces(); acc.spaces.shift(); delete acc.data[C.MAIN];
  assert.equal(names(C.mergeAll(C.initial(false), acc, T0)), 'Principal · Perso');
  // la moindre trace d'usage : plus neuf
  const used = [
    r => { r.spaces[0].mt = T0; },                                                    // réglage changé (week-end, nom…)
    r => { main(r).tasks.push({ id:'t', title:'T', state:'todo', date:TUE }); },
    r => { main(r).projects.push({ id:'p', name:'P', hue:0, saved:true }); },
    r => { main(r).gone['t:x'] = T0; },                                                // une tâche supprimée
    r => { addSpace(r, 'perso', 'Perso', T0); },
    r => { r.gone['w:autre'] = T0; }
  ];
  used.forEach(change => { const r = C.initial(false); change(r); assert.equal(C.isPristine(r), false); });
});

/* ---------- déplacer une tâche vers un autre espace ---------- */
test('déplacer : la tâche change d’espace avec un nouvel identifiant, son tag la suit', () => {
  const r = twoSpaces(), from = main(r), to = r.data.perso;
  to.projects.push({ id:'m', name:'PERSO', hue:155 });              // même nom, à la casse près
  from.tasks[0].rank = 3; from.tasks[0].ex = true; from.tasks[0].note = 'Note';
  const [t] = C.moveTask(from, to, from.tasks[0], newId);
  assert.deepEqual(from.tasks.map(x => x.id), ['tB', 'tC', 'tD']);
  assert.notEqual(t.id, 'tA');
  assert.deepEqual([t.title, t.note, t.projectId, t.rank, t.ex], ['A', 'Note', 'm', undefined, undefined]);
  assert.equal(to.projects.length, 1);                                // tag réutilisé, pas recréé
  assert.equal(to.tasks[0], t);
});

test('déplacer : un tag absent de l’autre espace y est créé, sa couleur gardée si elle est libre', () => {
  const r = twoSpaces(), from = main(r), to = r.data.perso;
  C.moveTask(from, to, from.tasks[0], newId);
  assert.deepEqual(copy(to.projects).map(p => [p.name, p.hue]), [['Perso', 255]]);
  const r2 = twoSpaces();
  r2.data.perso.projects.push({ id:'x', name:'Maison', hue:250 });  // trop proche de 255
  C.moveTask(main(r2), r2.data.perso, main(r2).tasks[0], newId);
  const p = r2.data.perso.projects.find(q => q.name === 'Perso');
  assert.ok(C.hueGap(p.hue, 250) >= C.HUE_NEAR);
  // sans tag : reste sans tag
  const r3 = twoSpaces(); delete main(r3).tasks[0].projectId;
  const [u] = C.moveTask(main(r3), r3.data.perso, main(r3).tasks[0], newId);
  assert.equal(u.projectId, null); assert.equal(r3.data.perso.projects.length, 0);
});

test('déplacer : un tag ajouté à la main reste gardé dans l’autre espace, même sans tâche', () => {
  const c = hidden(TUE);
  // absent à l'arrivée : la copie garde la marque
  const r = twoSpaces(), to = r.data.perso;
  main(r).projects[0].saved = true;
  C.moveTask(main(r), to, main(r).tasks[0], newId);
  assert.equal(to.projects[0].saved, true);
  to.tasks = []; C.tidy(to, c, newId);                                // la tâche déplacée est supprimée
  assert.deepEqual(copy(to.projects).map(p => p.name), ['Perso']);
  // déjà là, du même nom : il prend la marque
  const r2 = twoSpaces(), to2 = r2.data.perso;
  main(r2).projects[0].saved = true;
  to2.projects.push({ id:'m', name:'perso', hue:155 });
  C.moveTask(main(r2), to2, main(r2).tasks[0], newId);
  assert.equal(to2.projects[0].saved, true);
  to2.tasks = []; C.tidy(to2, c, newId);
  assert.deepEqual(copy(to2.projects).map(p => p.id), ['m']);
  // non gardé au départ : rien ne change
  const r3 = twoSpaces();
  C.moveTask(main(r3), r3.data.perso, main(r3).tasks[0], newId);
  assert.equal(r3.data.perso.projects[0].saved, undefined);
});

test('déplacer : une tâche récurrente emporte sa règle et toutes ses occurrences', () => {
  const r = twoSpaces(), from = main(r), to = r.data.perso, c = hidden(TUE);
  C.setRepeat(from, from.tasks[1], 'w1', c, () => 'rule');
  C.applyState(from.tasks[1], 'done', c); C.syncSeries(from, c, () => 'next');
  const next = from.tasks.find(t => t.id === 'next');
  const moved = C.moveTask(from, to, next, newId);
  assert.equal(moved.length, 2);
  assert.equal(moved[0].occ, next.occ);                               // celle demandée d'abord
  assert.deepEqual([from.series.length, from.tasks.length], [0, 3]);
  const [s] = to.series;
  assert.notEqual(s.id, 'rule');
  assert.ok(to.tasks.every(t => t.seriesId === s.id));
  assert.equal(s.tpl.projectId, to.projects[0].id);                   // le modèle prend le tag de l'autre espace
  assert.equal(to.projects.length, 1);                                // un seul tag créé pour toute la série
  assert.equal(C.syncSeries(to, c, newId), false);                    // l'occurrence ouverte est bien reconnue
});

test('déplacer : sur un autre appareil, la tâche quitte aussi l’espace d’origine', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  C.moveTask(main(a.d), a.d.data.perso, main(a.d).tasks[0], newId); saveAll(a, T0 + H);
  const m = C.mergeAll(b.d, a.d, T0 + 2 * H);
  assert.deepEqual(copy(main(m).tasks.map(t => t.title)), ['B', 'C', 'D']);
  assert.deepEqual(copy(m.data.perso.tasks.map(t => t.title)), ['A']);
});

/* ---------- fusionner un espace dans un autre ---------- */
test('fusionner des espaces : tâches, tags et répétitions passent dans l’autre, l’espace fusionné est vidé', () => {
  const r = twoSpaces(), from = main(r), to = r.data.perso, c = hidden(TUE);
  from.projects.push({ id:'w', name:'Travail', hue:28 }, { id:'g', name:'Gardé', hue:75, saved:true }, { id:'u', name:'Inutilisé', hue:200 });
  from.tasks[2].projectId = 'w';
  C.setRepeat(from, from.tasks[1], 'w1', c, () => 'rule');
  to.projects.push({ id:'m', name:'perso', hue:155 });                // même nom, à la casse près : réuni
  to.tasks.push({ id:'x', title:'X', projectId:'m', state:'todo', date:TUE });
  const out = C.mergeSpace(from, to, newId);
  assert.deepEqual(copy(out), { tasks:4, series:1, tags:2, joined:1 }); // Travail et Gardé créés, Perso réuni, Inutilisé laissé
  assert.deepEqual([from.tasks.length, from.series.length, from.projects.length], [0, 0, 0]);
  assert.deepEqual(copy(to.tasks.map(t => t.title)), ['X', 'A', 'B', 'C', 'D']);
  assert.ok(to.tasks.slice(1).every(t => !['tA', 'tB', 'tC', 'tD'].includes(t.id))); // nouveaux identifiants
  assert.deepEqual(copy(to.projects.map(p => [p.name, !!p.saved])), [['perso', false], ['Travail', false], ['Gardé', true]]);
  const tag = name => to.projects.find(p => p.name === name).id;
  assert.deepEqual(copy(to.tasks.map(t => t.projectId)), ['m', 'm', 'm', tag('Travail'), 'm']);
  const [s] = to.series, b = to.tasks[2];
  assert.notEqual(s.id, 'rule');
  assert.deepEqual([b.seriesId, s.tpl.projectId], [s.id, 'm']);
  assert.equal(C.syncSeries(to, c, newId), false);                    // l'occurrence ouverte est reconnue
});

test('fusionner des espaces : l’ordre manuel est gardé, après celui de l’autre espace', () => {
  const r = twoSpaces(), from = main(r), to = r.data.perso;
  from.tasks.forEach((t, i) => { t.rank = 3 - i; });                   // D, C, B, A
  delete from.tasks[0].rank;                                          // A jamais classée
  to.tasks.push({ id:'x', title:'X', state:'todo', date:TUE, rank:0 }, { id:'y', title:'Y', state:'todo', date:TUE, rank:1 });
  C.mergeSpace(from, to, newId);
  const rk = title => to.tasks.find(t => t.title === title).rank;
  assert.deepEqual(['X', 'Y', 'D', 'C', 'B'].map(rk), [0, 1, 2, 3, 4]);
  assert.equal(rk('A'), undefined);
});

test('fusionner des espaces : sur un autre appareil, l’espace fusionné disparaît et les tâches sont dans l’autre', () => {
  const a = deviceAll(twoSpaces()), b = deviceAll(twoSpaces());
  C.mergeSpace(main(a.d), a.d.data.perso, newId);
  a.d.spaces.shift(); delete a.d.data[C.MAIN]; saveAll(a, T0 + H);
  const m = C.mergeAll(b.d, a.d, T0 + 2 * H);
  assert.equal(names(m), 'Perso');
  assert.deepEqual(copy(m.data.perso.tasks.map(t => t.title)), ['A', 'B', 'C', 'D']);
});

test('note d’avant : son lien et son adresse retrouvés (pour l’étape 9)', () => {
  const r = n => JSON.parse(JSON.stringify(C.noteRefs(n)));
  assert.deepEqual(r(undefined), { url:null, addr:null });
  assert.deepEqual(r('Rappeler Paul'), { url:null, addr:null });
  // le premier lien de la note ; affiché sans https:// ni www.
  assert.deepEqual(r('Voir https://www.leboncoin.fr/ad/123 et https://autre.fr').url,
    { text:'leboncoin.fr/ad/123', href:'https://www.leboncoin.fr/ad/123' });
  assert.deepEqual(r('site : www.ancrage.fr/').url, { text:'ancrage.fr', href:'https://www.ancrage.fr/' });
  // la ponctuation de la phrase n'en fait pas partie, une parenthèse ouverte dans le lien si
  assert.equal(r('(cf. https://ex.fr/page).').url.href, 'https://ex.fr/page');
  assert.equal(r('https://fr.wikipedia.org/wiki/Paris_(France), lu').url.href, 'https://fr.wikipedia.org/wiki/Paris_(France)');
  assert.equal(r('http://ex.fr/a?b=1&c=2!').url.href, 'http://ex.fr/a?b=1&c=2');
  assert.equal(r('https:// rien').url, null);
  // l'adresse : la première ligne qui commence par 📍
  const a = r('Code 1234\n  📍  10 rue de Rivoli, 75001 Paris \n📍 autre').addr;
  assert.deepEqual(a, { text:'10 rue de Rivoli, 75001 Paris',
    href:'https://www.google.com/maps/search/?api=1&query=10%20rue%20de%20Rivoli%2C%2075001%20Paris' });
  assert.equal(r('📍').addr, null);                 // ligne vide : pas d'adresse
  assert.equal(r('RDV au 📍 Louvre').addr, null);   // pas en début de ligne
});

test('sous-tâches : nettoyées au chargement, comptées pour la carte', () => {
  assert.deepEqual(copy(C.cleanSubs([{ text:'  Relire ', done:1 }, { text:'' }, { text:'  ' }, null, 'x', { done:true }, { text:'Envoyer' }])),
    [{ text:'Relire', done:true }, { text:'Envoyer', done:false }]);  // sans texte ou pas une sous-tâche : retirée
  assert.deepEqual(copy(C.cleanSubs('pas une liste')), []);
  assert.equal(C.cleanSubs(Array.from({ length:80 }, (_, i) => ({ text:'s' + i }))).length, C.SUB_MAX);
  assert.equal(C.cleanSubs([{ text:'x'.repeat(500) }])[0].text.length, C.SUB_LEN);
  assert.deepEqual(copy(C.subCount({ subs:[{ text:'a', done:true }, { text:'b', done:false }] })), { done:1, total:2 });
  assert.deepEqual(copy(C.subCount({})), { done:0, total:0 });
  // au chargement (migrate) : une liste vide ou abîmée disparaît, une bonne est gardée nettoyée
  const d = { v:C.DATA_VERSION, spaces:[{ id:'main', name:'Principal', hue:255, we:false, created:0 }], gone:{},
    data:{ main:{ projects:[], series:[], gone:{}, tasks:[
      { id:'a', title:'A', state:'todo', date:TUE, subs:[{ text:' un ', done:false }] },
      { id:'b', title:'B', state:'todo', date:TUE, subs:[{ text:'' }] },
      { id:'c', title:'C', state:'todo', date:TUE, subs:'abîmée' }] } } };
  assert.equal(C.migrate(d, { now:0, uid:newId, oldSamples:() => ({ titles:[], tags:[] }), showWe:false }), 'ok');
  const [a, b, c] = d.data.main.tasks;
  assert.deepEqual(copy(a.subs), [{ text:'un', done:false }]);
  assert.equal('subs' in b, false);
  assert.equal('subs' in c, false);
});

test('sous-tâches : l’occurrence suivante d’une tâche récurrente les reprend, décochées', () => {
  const d = data(), c = hidden(TUE), [t] = d.tasks;
  t.subs = [{ text:'Préparer', done:true }, { text:'Envoyer', done:false }];
  C.setRepeat(d, t, 'w1', c, newId);
  assert.deepEqual(copy(d.series[0].tpl.subs), [{ text:'Préparer', done:false }, { text:'Envoyer', done:false }]);
  C.applyState(t, 'done', c); C.syncSeries(d, c, newId);
  assert.deepEqual(copy(d.tasks[1].subs), [{ text:'Préparer', done:false }, { text:'Envoyer', done:false }]);
  assert.deepEqual(copy(t.subs), [{ text:'Préparer', done:true }, { text:'Envoyer', done:false }]); // celle terminée garde les siennes
  // sans sous-tâches : rien d'ajouté
  const e = data(); C.setRepeat(e, e.tasks[0], 'w1', c, newId); C.applyState(e.tasks[0], 'done', c); C.syncSeries(e, c, newId);
  assert.equal('subs' in e.tasks[1], false);
  assert.equal('subs' in e.series[0].tpl, false);
});

test('lien et adresse : un de chaque, nettoyés, affichés sous l’intitulé', () => {
  assert.equal(C.cleanUrl('https://ex.fr/a?b=1'), 'https://ex.fr/a?b=1');
  assert.equal(C.cleanUrl('  www.ancrage.fr/ '), 'https://www.ancrage.fr/');   // sans https:// : ajouté
  assert.equal(C.cleanUrl('ex.fr:8080/x'), 'https://ex.fr:8080/x');
  for (const bad of ['', 'rien', 'deux mots.fr', 'javascript:alert(1)', 'mailto:a@b.fr', 'ftp://ex.fr', 42, null]) assert.equal(C.cleanUrl(bad), '', String(bad));
  assert.equal(C.cleanAddr('  10 rue\n de Rivoli  '), '10 rue de Rivoli');
  assert.deepEqual(copy(C.taskRefs({ url:'https://www.ex.fr/doc/', addr:'Louvre' })), {
    url:{ text:'ex.fr/doc', href:'https://www.ex.fr/doc/' },
    addr:{ text:'Louvre', href:'https://www.google.com/maps/search/?api=1&query=Louvre' } });
  assert.deepEqual(copy(C.taskRefs({ note:'https://ex.fr\n📍 Louvre' })), { url:null, addr:null }); // la note n'est plus lue
  // au chargement : un champ abîmé disparaît
  const t = { url:'pas un lien', addr:'  ' }; C.cleanRefs(t);
  assert.deepEqual(t, {});
});

test('migration : version 9, le lien et l’adresse sortent de la note', () => {
  const d = wrap({ projects:[], gone:{}, tasks:[
    { id:'a', title:'A', state:'todo', date:TUE, note:'Code 1234\n📍 10 rue de Rivoli, Paris\nhttps://ex.fr/spec.\nÀ voir' }, // ligne du lien : seule, retirée
    { id:'b', title:'B', state:'todo', date:TUE, note:'Voir www.ex.fr/doc pour le détail' },       // dans une phrase : la phrase reste
    { id:'c', title:'C', state:'todo', date:TUE, note:'📍 Louvre\nhttps://ex.fr' },                  // plus rien d'autre : plus de note
    { id:'d', title:'D', state:'todo', date:TUE, note:'Rappeler Paul' },                           // ni lien ni adresse : inchangée
  ], series:[{ id:'s', every:1, unit:'w', start:TUE, last:TUE, tpl:{ title:'R', projectId:null, note:'📍 Gare de Lyon' } }] });
  d.v = 8;
  assert.equal(C.migrate(d, env), 'ok');
  const [a, b, c, dd] = main(d).tasks;
  assert.deepEqual([a.note, a.url, a.addr], ['Code 1234\nÀ voir', 'https://ex.fr/spec', '10 rue de Rivoli, Paris']);
  assert.deepEqual([b.note, b.url, b.addr], ['Voir www.ex.fr/doc pour le détail', 'https://www.ex.fr/doc', undefined]);
  assert.deepEqual([c.note, c.url, c.addr], [undefined, 'https://ex.fr', 'Louvre']);
  assert.deepEqual([dd.note, dd.url, dd.addr], ['Rappeler Paul', undefined, undefined]);
  assert.deepEqual([main(d).series[0].tpl.note, main(d).series[0].tpl.addr], [undefined, 'Gare de Lyon']);
});

test('tâche récurrente : l’occurrence suivante reprend le lien et l’adresse', () => {
  const d = { projects:[], series:[], gone:{}, tasks:[{ id:'t', title:'Point', state:'todo', date:MON, url:'https://visio.ex.fr/42', addr:'Salle B' }] };
  C.setRepeat(d, d.tasks[0], 'w1', hidden(MON), newId);
  assert.equal(d.series[0].tpl.url, 'https://visio.ex.fr/42');
  d.tasks[0].state = 'done';
  C.tidy(d, hidden(MON), newId);
  const nx = d.tasks.find(t => t.id !== 't');
  assert.deepEqual([nx.url, nx.addr], ['https://visio.ex.fr/42', 'Salle B']);
});

test('texte long collé dans le titre d’une nouvelle tâche : titre court, texte complet en note', () => {
  assert.equal(C.splitPasted('Appeler Paul'), null);                     // tient comme titre
  assert.equal(C.splitPasted('x'.repeat(C.TITLE_SHORT)), null);
  assert.equal(C.splitPasted('   '), null);
  // une seule ligne trop longue : coupée à un mot, « … »
  const long = 'Relire le compte rendu du comité de pilotage du 12 novembre et renvoyer les corrections à toute l’équipe projet avant vendredi';
  const a = C.splitPasted(long);
  assert.ok(a.title.endsWith('…') && a.title.length <= C.TITLE_SHORT, a.title);
  assert.ok(long.startsWith(a.title.slice(0, -1)));
  assert.ok(!/\s…$/.test(a.title));                                      // pas d'espace avant « … »
  assert.equal(a.note, long);
  // plusieurs lignes : la première en titre, tout le texte en note
  const b = C.splitPasted('\r\n  Bonjour Mathieu,\r\n\r\nPeux-tu valider le devis ci-joint ?\r\nMerci  ');
  assert.deepEqual(copy(b), { title:'Bonjour Mathieu,', note:'Bonjour Mathieu,\n\nPeux-tu valider le devis ci-joint ?\nMerci' });
  // un mot sans espace trop long : coupé net
  assert.equal(C.splitPasted('a'.repeat(200)).title, 'a'.repeat(C.TITLE_SHORT - 1) + '…');
  assert.equal(C.splitPasted('y '.repeat(1500)).note.length, C.NOTE_LEN); // la note a sa limite
});
