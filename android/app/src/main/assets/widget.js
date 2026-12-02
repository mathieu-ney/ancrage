/* The Android widget's side of Ancrage, on top of AncrageCore (the "ancrage-core" script of ancrage.html, run before this file).
   Nothing here reads the clock: today ('YYYY-MM-DD') and now (ms) are passed in, from the phone. Data in and out as JSON strings,
   the account's copy (users/{uid}.json), so the widget follows the very rules of the app: where a task shows, state changes,
   next occurrences, dates for merging. test/widget.test.js runs it in Node. */
const AncrageWidget = (() => {
  const C = AncrageCore;
  const ORDER = { doing:0, todo:1, waiting:2, done:3 }; // as in today's column
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); // the app's ids
  const env = now => ({ now, uid, showWe:false, oldSamples:() => ({ titles:[], tags:[] }) });
  const ctxOf = (sp, today, now) => ({ today, showWe:!!sp.we, now, np:!!sp.np });

  // the copy, brought to the current version (a copy of the account is never older but by a step or two: still read)
  function load(json, now) {
    let d; try { d = JSON.parse(json); } catch { return { why:'bad' }; }
    const was = d?.v, res = C.migrate(d, env(now));
    return res === 'ok' ? { d, was } : { why:res };
  }

  // Today in every space: its tasks as they show in today's column (in progress, to do, waiting, done; each in its manual order);
  // then the AHEAD days after it on screen, as the app's "Adaptatif" view on a phone lays them out (weekend shown or not), with
  // their to-dos (in progress and waiting ones only ever live on today; finished ones are left out)
  const AHEAD = 3;
  function view(json, today, now) {
    const { d, why } = load(json, now);
    if (why) return JSON.stringify({ ok:false, why });
    const spaces = d.spaces.map(sp => {
      const s = d.data[sp.id], c = ctxOf(sp, today, now), day = C.anchorDay(today, c.showWe);
      const tags = new Map(s.projects.map(p => [p.id, p]));
      const on = (date, keep) => s.tasks.filter(t => keep(t) && C.shownDate(t, c) === date)
        .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.created || 0) - (b.created || 0))
        .map(t => {
          const p = tags.get(t.projectId);
          // since: days in progress or waiting, as the app counts them; due: the deadline of a task still open, lateBy: its days late
          const since = t.state === 'doing' ? C.doingDays(t, today) : t.state === 'waiting' ? C.waitDays(t, today) : null;
          const due = t.due && t.state !== 'done' ? t.due : null;
          return { id:t.id, title:t.title, state:t.state, tag:p ? p.name : null, hue:p ? p.hue : null, late:C.isLate(t, today),
            repeat:!!t.seriesId, since, due, lateBy:C.isLate(t, today) ? C.dayDiff(today, t.due) : 0 };
        });
      const days = [];
      for (let i = 0, x = C.parse(day); i < AHEAD; i++) { x = C.stepDay(x, 1, c.showWe); days.push({ date:C.iso(x), tasks:on(C.iso(x), t => t.state === 'todo') }); }
      return { id:sp.id, name:sp.name, hue:sp.hue, day, tasks:on(day, () => true), days };
    });
    // what the notifications announce: in every space, today's open tasks with a deadline (any date: today, later or past; recurring
    // ones too), in the column's order. None on a hidden weekend: the space's "today" is then Monday, announced on Monday
    const deadlines = spaces.flatMap(sp => sp.day !== today ? [] : sp.tasks.filter(t => t.due)
      .map(t => ({ space:sp.id, spaceName:sp.name, id:t.id, title:t.title, state:t.state, tag:t.tag, due:t.due, late:t.late, lateBy:t.lateBy, repeat:t.repeat })));
    return JSON.stringify({ ok:true, spaces, deadlines });
  }

  // Task taskId of space spaceId finished (done) or reopened (!done), as its check in the app does it (toggle): reopened, it goes
  // back to the state it had before; a recurring one loses the next occurrence created meanwhile if still to do. Then the space
  // made consistent (tidy: the next occurrence) and what changed dated for merging (stampAll), as save() does.
  // Already in the asked state: nothing to write (the same tap sent twice, or done elsewhere meanwhile).
  function set(json, spaceId, taskId, done, today, now) {
    const { d, why, was } = load(json, now);
    if (why) return JSON.stringify({ ok:false, why });
    if (was !== C.DATA_VERSION) return JSON.stringify({ ok:false, why:'old' }); // the app updates the account's copy first
    const sp = d.spaces.find(x => x.id === spaceId), s = sp && d.data[sp.id], t = s && s.tasks.find(x => x.id === taskId);
    if (!t) return JSON.stringify({ ok:false, why:'gone' });
    if ((t.state === 'done') === done) return JSON.stringify({ ok:true, json:null });
    const base = C.snapshotAll(d), c = ctxOf(sp, today, now), from = t.state;
    const to = done ? 'done' : 'todo'; // unchecked: back to do, as the app's check does
    if (C.applyState(t, to, c) && from === 'done' && t.seriesId) C.dropSuccessor(s, t);
    C.tidy(s, c, uid);
    C.stampAll(d, base, now);
    return JSON.stringify({ ok:true, json:JSON.stringify(d) });
  }

  // the core this file needs: a copy fetched from the site is used only when it passes
  const fits = () => ['migrate', 'anchorDay', 'shownDate', 'isLate', 'doingDays', 'waitDays', 'dayDiff', 'stepDay', 'parse', 'iso', 'applyState', 'dropSuccessor', 'tidy', 'snapshotAll', 'stampAll']
    .every(k => typeof C[k] === 'function') && Number.isInteger(C.DATA_VERSION);

  return { view, set, fits };
})();
