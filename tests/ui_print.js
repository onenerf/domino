// Ler print: escolhe o print real e confere as pedras marcadas, na ordem do site.
const Domino = require('../engine.js');
const { chromium } = require('playwright');
const path = require('path');
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 385, height: 300 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await p.click('text=Dominó 14 sem puxar');
  await p.waitForTimeout(150); check(await p.isVisible('#btnPrint'), 'botão 📷 aparece na preparação');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#btnPrint')]);
  await fc.setFiles(path.join(__dirname, 'prints', 'salapix_14.jpg'));
  await p.waitForFunction(() => /Li 12 de 14/.test(document.querySelector('#toast').textContent), null, { timeout: 8000 });
  const st = await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('dom.games')).s14; return { n: Domino.pc(g.my), my: g.my }; });
  const want = [[0,0],[1,3],[1,6],[0,4],[0,3],[2,6],[0,6],[3,6],[2,3],[4,6],[0,2],[3,3]];
  const wm = want.reduce((m, [a, c]) => m | (1 << Domino.ID[a][c]), 0);
  check(st.n === 12 && st.my === wm, 'marcou as 12 pedras do print');
  const order = await p.$$eval('#panel .slots .slot:not(.empty) svg', x => x.length);
  check(order === 12, 'faixa mostra as 12 pedras em pé');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/print_lido.png' });
  // completa as 2 que faltam no teclado: 5-5 e 1-1
  for (const n of [5, 5, 1, 1]) { await p.click(`#panel .key >> nth=${n}`); await p.waitForTimeout(30); }
  const ph = await p.evaluate(() => JSON.parse(localStorage.getItem('dom.games')).s14.phase);
  check(ph === 'play', 'com 14 pedras o jogo começou (regra da maior carroça)');
  check(!errs.length, 'sem erros na página ' + errs.join(' | '));
  await b.close();
})();
