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
  assert.deepEqual(early, { state:'done', date:TUE, prev:'todo', doneAt:c.now }); // terminée en avance : ramenée au jour où elle l'a été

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
});

test('couleurs des tags', () => {
  assert.equal(C.hueGap(350, 10), 20);
  assert.equal(C.hueGap(10, 350), 20);
  assert.equal(C.pickHue([]), C.HUES[0]);
  assert.equal(C.pickHue([255, 30]), 155); // 28 est trop proche de 30
  const full = C.pickHue(C.HUES);          // palette pleine : la teinte la plus éloignée de toutes
  assert.ok(C.HUES.every(h => C.hueGap(full, h) >= 15));
});
