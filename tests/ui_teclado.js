// Teclado de números: nada se sobrepõe em telas pequenas, e marcar/tirar/desfazer não repete pedras.
const { chromium } = require('playwright');
const path = require('path');
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
const shots = process.argv[2];
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[300, 440], [390, 290], [670, 300], [500, 230], [360, 200], [390, 844], [385, 235]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
    await p.click('text=Dominó 7 sem puxar');
    const key = async n => { await p.click(`#panel .key >> nth=${n}`); await p.waitForTimeout(25); };
    await key(6); await key(6); await key(3); await key(3); await key(5); await key(2);
    const strip = () => p.$$eval('#panel .slots .slot:not(.empty)', x => x.length);
    const mine = () => p.evaluate(() => Domino.pc(JSON.parse(localStorage.getItem('dom.games')).s7.my));
    check(await strip() === 3 && await mine() === 3, `[${w}x${h}] 3 pedras marcadas, 3 na faixa`);
    // tira a 6-6 tocando na faixa e marca de novo; tenta marcar repetida; desfaz
    await p.click('#panel .slots .slot:not(.empty) >> nth=0'); await p.waitForTimeout(25);
    await key(6); await key(6); await key(6); await key(6);
    await p.click('#btnUndo'); await p.waitForTimeout(25); await p.click('#btnUndo'); await p.waitForTimeout(25);
    await key(6); await key(6);
    const s = await strip(), m = await mine();
    check(s === m, `[${w}x${h}] tirar/remarcar/desfazer: faixa ${s} = pedras ${m} (sem repetição)`);
    const r = await p.evaluate(() => {
      const box = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const pr = box('#prompt'), ch = box('#panel .slots'), kp = box('#panel .kp'), pn = box('#panel');
      const sideBySide = ch.right <= kp.left + 1;
      return { ok: pr.bottom <= ch.top + 1 && pr.bottom <= kp.top + 1 && (sideBySide || ch.bottom <= kp.top + 1) && kp.bottom <= pn.bottom + 1 && ch.right <= innerWidth + 1 && kp.right <= innerWidth + 1, pr, ch, kp };
    });
    check(r.ok, `[${w}x${h}] texto, faixa e teclado sem se sobrepor e dentro da tela`);
    if (shots) await p.screenshot({ path: `${shots}/tec_${w}x${h}.png` });
    await p.close();
  }
  await b.close();
})();
