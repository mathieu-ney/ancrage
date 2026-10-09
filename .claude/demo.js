// Test preview of ancrage.html for Claude's checks in the browser (not used by hand): a known state, apart from the real data
// - own port = own origin: nothing done here touches the data of the normal preview (serve.js, port 8766) or an account
// - the page believes today is this week's Friday at 10:00 (Saturday / Sunday: the day before / 2 days before), the clock then runs
// - every load starts from scratch and opens the "Démo" space (Paramètres → Données → « Créer l'espace Démo »), whose weeks are
//   written for a Friday: done until Thursday, today in progress, next week planned, a few with no day ("Non planifiées")
//   ?keep: keeps what the previous load saved (to check that something survives a reload)
//   ?empty: starts from scratch without the Démo space (first launch)
// No service worker here (sw.js not served): a cached copy would skip the injected scripts
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const TYPES = { '.html':'text/html; charset=utf-8', '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml' };

/* Before the app: the clock, then a clean storage */
const CLOCK = `<script>(() => {
  const Real = Date, now = new Real(), wd = now.getDay(), fri = new Real(now);
  fri.setDate(now.getDate() - (wd === 6 ? 1 : wd === 0 ? 2 : wd - 5)); fri.setHours(10, 0, 0, 0);
  const shift = fri - now;
  class FakeDate extends Real {
    constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); }
    static now() { return Real.now() + shift; }
  }
  window.Date = FakeDate;
  const q = new URLSearchParams(location.search);
  window.demoSeed = !q.has('keep') && !q.has('empty');
  if (!q.has('keep')) try { localStorage.clear(); } catch {}
})();</script>`;

/* After the app's script (the account module runs later, being a module): the Démo space, as the settings button makes it */
const SEED = `<script>if (window.demoSeed) document.getElementById('sg-samples').click();</script>`;

require('http').createServer((q, s) => {
  const rel = decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'ancrage.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep) || !TYPES[path.extname(file)]) { s.writeHead(404); s.end(); return; }
  fs.readFile(file, (e, d) => {
    if (e) { s.writeHead(404); s.end(); return; }
    if (path.extname(file) === '.html') d = d.toString().replace('<head>', '<head>' + CLOCK).replace('</body>', SEED + '</body>');
    s.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] }); s.end(d);
  });
}).listen(process.env.PORT || 8767); // PORT: another port when 8767 is taken (launch.json, autoPort)
