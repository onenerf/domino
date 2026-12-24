// Pedra dele que encaixa nas duas pontas (pontas 6 e 2, ele joga 2-6): aparece uma vez e pergunta a ponta.
const Domino = require('../engine.js');
const { chromium } = require('playwright');
const path = require('path');
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
(async () => {
  const b = await chromium.launch();
  for (const [pick, want] of [['No 2', [6, 6]], ['No 6', [2, 2]]]) {
    const p = await b.newPage({ viewport: { width: 385, height: 300 } });
    // monta a partida pelo motor: 14 sem puxar, mesa com pontas 2 | 6, vez dele, ele tem a 2-6
    const D = Domino, T = (a, c) => D.ID[a][c];
    const g = D.newGame('s14', false);
    [[0,0],[0,1],[0,3],[0,4],[1,1],[1,3],[1,4],[3,3],[3,4],[4,4],[0,5],[1,5],[3,5],[2,5]].forEach(([a, c]) => D.A.addMine(g, T(a, c)));
    D.A.start(g, 'opp'); D.A.play(g, 'opp', T(5, 6), 1); D.A.play(g, 'me', T(2, 5), 0);
    await p.addInitScript(gs => { if (!sessionStorage.getItem('pronto')) { sessionStorage.setItem('pronto', 1); localStorage.setItem('dom.games', gs); localStorage.setItem('dom.last', '"s14"'); } }, JSON.stringify({ s14: g }));
    await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
    if (await p.isVisible('text=Dominó 14 sem puxar')) await p.click('text=Dominó 14 sem puxar');
    await p.waitForTimeout(300);
    const st0 = await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('dom.games')).s14; return [g.L, g.R, g.turn]; });
    const id = Domino.ID[2][6];
    const n = await p.$$eval(`#panel .tb[data-t="${id}"]`, x => x.length);
    check(n === 1, `pontas ${st0[0]}|${st0[1]}: a 2-6 aparece uma vez só (${n})`);
    await p.click(`#panel .tb[data-t="${id}"]`, { force: true });
    await p.waitForSelector('#mSide', { state: 'visible' });
    const opts = await p.$$eval('#sideBtns button', x => x.map(e => e.textContent));
    check(opts.length === 2, 'pergunta a ponta: ' + opts.join(' / '));
    await p.click(`#sideBtns button:has-text("${pick}")`); await p.waitForTimeout(150);
    const st = await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('dom.games')).s14; return [g.L, g.R, g.phase]; });
    check(st[0] === want[0] && st[1] === want[1], `${pick}: pontas ficaram ${st[0]} e ${st[1]} (${st[2]})`);
    await p.close();
  }
  await b.close();
})();
