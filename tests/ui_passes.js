// Você sem pedra: o app passa sozinho, avisa que ele joga de novo e mostra o que mudou.
const { chromium } = require('playwright');
const path = require('path');
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
const shots = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 360 } });
  await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await p.click('text=Dominó 7 sem puxar');
  const key = async n => { await p.click(`#panel .key >> nth=${n}`); await p.waitForTimeout(25); };
  for (const [a, c] of [[0,0],[0,1],[1,1],[0,2],[1,2],[2,2],[0,3]]) { await p.click(`#panel .tc[data-t="${await p.evaluate(([a, c]) => Domino.ID[a][c], [a, c])}"]`); await p.waitForTimeout(25); }
  await p.click('#actions button:has-text("Ele começa")'); await p.waitForTimeout(60);
  const tapHis = async (a, c) => { await p.waitForTimeout(60); await p.click(`#panel .tb[data-t="${await p.evaluate(([a, c]) => Domino.ID[a][c], [a, c])}"]`); await p.waitForTimeout(80); };
  await tapHis(6, 6);
  let pr = await p.textContent('#prompt');
  check(/Ele joga de novo/.test(pr), 'sem 6: passei sozinho e o app avisa que ele joga de novo → ' + pr.trim());
  await tapHis(6, 5);
  await tapHis(5, 4);
  pr = await p.textContent('#prompt');
  const rc = await p.textContent('#recent');
  check(/joga de novo/.test(pr), 'passei de novo sozinho (2ª e 3ª vez)');
  check(/Ele 4-5/.test(rc) && /Você passou/.test(rc), 'linha do que mudou: ' + rc.replace(/\s+/g, ' '));
  check(await p.$('#chain .last.opp') != null, 'última pedra dele com contorno na mesa');
  if (shots) await p.screenshot({ path: shots + '/passes.png' });
  // agora ele joga uma pedra que eu tenho: minha vez com a jogada dele no texto
  await tapHis(4, 2);
  await p.waitForSelector('#panel .tb.best', { timeout: 8000 });
  pr = await p.textContent('#prompt');
  check(/^Ele: 2-4/.test(pr.trim()), 'na minha vez o texto diz o que ele jogou → ' + pr.trim());
  if (shots) await p.screenshot({ path: shots + '/passes2.png' });
  await b.close();
})();
