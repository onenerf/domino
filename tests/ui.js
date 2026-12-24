// Teste de interface: partidas inteiras só por toque, em tela cheia, meia tela e 1/3 de tela.
const Domino = require('../engine.js');
// O "robô" joga uma pedra real que encaixa (mão sorteada); o teste toca nas pedras como uma pessoa.
const { chromium } = require('playwright');
const path = require('path');
const shots = process.argv[2] || null;
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
(async () => {
  const b = await chromium.launch();
  for (const [vw, vh, tag] of [[390, 844, 'cheia'], [390, 400, 'meia'], [390, 290, 'terco']]) {
    for (const mode of ['p7', 's7', 's14', 'p3']) {
      const p = await b.newPage({ viewport: { width: vw, height: vh } });
      const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
      await p.click(`text=${ {p7:'Dominó 7 puxando',s7:'Dominó 7 sem puxar',s14:'Dominó 14 sem puxar',p3:'Dominó 3 puxando'}[mode] }`);
      // sorteia as mãos
      const deal = await p.evaluate(m => { const M = Domino.MODES[m]; const d = [...Array(28).keys()].sort(() => Math.random() - .5); return { my: d.slice(0, M.hand), op: d.slice(M.hand, 2 * M.hand), bone: d.slice(2 * M.hand) }; }, mode);
      // toca nas minhas pedras (o painel mostra as 28 em ordem)
      await p.waitForFunction(() => document.querySelectorAll('#panel .key').length === 8); await p.waitForTimeout(80);
      const keysVisible = await p.$$eval('#panel .key', els => els.every(e => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0 && r.width >= 28; }));
      check(keysVisible, `[${tag} ${mode}] teclado cabe na tela`);
      if (shots && mode === 'p7') await p.screenshot({ path: `${shots}/${tag}_0_teclado.png` });
      for (const t of deal.my) { const [a, c] = Domino.TILES[t]; await p.click(`#panel .key >> nth=${a}`); await p.waitForTimeout(20); await p.click(`#panel .key >> nth=${c}`); await p.waitForTimeout(20); }
      const slots = await p.$$eval('#panel .slots .slot', x => x.length);
      const sel = await p.evaluate(() => Domino.pc(JSON.parse(localStorage.getItem('dom.games'))[localStorage.getItem('dom.last').replace(/"/g, '')].my));
      check(sel === deal.my.length, `[${tag} ${mode}] marquei ${deal.my.length} pedras no teclado`);
      if (shots && mode === 'p7') await p.screenshot({ path: `${shots}/${tag}_1_pedras.png` });
      // regra do site: quem tem a maior carroça começa (com ela)
      const maxD = h => { for (let n = 6; n >= 0; n--) if (h.includes(Domino.ID[n][n])) return n; return -1; };
      const mD = maxD(deal.my), oD = maxD(deal.op);
      const who = mD < 0 && oD < 0 ? (deal.my.length % 2 ? 'me' : 'opp') : mD > oD ? 'me' : 'opp';
      await p.waitForTimeout(80);
      const auto = await p.evaluate(() => JSON.parse(localStorage.getItem('dom.games'))[localStorage.getItem('dom.last').replace(/"/g, '')].phase === 'play');
      if (!auto) await p.click(`#actions button >> text=${who === 'me' ? 'Eu começo' : 'Ele começa'}`);
      else check(mD === 6 || mode === 's14', `[${tag} ${mode}] começou sozinho pela regra da maior carroça`);
      let op = new Set(deal.op), bone = deal.bone.slice(), taps = 0, followed = 0, guard = 0, shot2 = false, shot3 = false;
      if (who === 'me' && mD >= 0) { await p.waitForSelector('#panel .tb.best', { timeout: 8000 }); const pt = await p.textContent('#prompt'); check(pt.includes(`Jogue ${mD}-${mD} de saída`), `[${tag} ${mode}] saída sugerida = minha maior carroça ${mD}-${mD} → ${pt.trim()}`); }
      while (guard++ < 120) {
        await p.waitForTimeout(60);
        const st = await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('dom.games'))[localStorage.getItem('dom.last').replace(/"/g, '')]; return { phase: g.phase, turn: g.turn, L: g.L, R: g.R, my: g.my, table: g.table, opp: g.oppCount }; });
        for (const t of [...op]) if (st.table & (1 << t)) op.delete(t); // o app jogou sozinho a única pedra possível dele
        if (st.phase !== 'play') break;
        if (process.env.DBG) console.log(tag, mode, st.turn, st.L, st.R, (await p.textContent('#prompt')).slice(0, 60), '| acts:', await p.textContent('#actions'));
        if (st.turn === 'me') {
          await p.waitForFunction(() => document.querySelector('#panel .tb.best') || /Sem pedra/.test(document.querySelector('#prompt').textContent), null, { timeout: 8000 });
          if (await p.$('#panel .tb.best')) {
            if (shots && mode === 'p7' && !shot2) { shot2 = true; await p.screenshot({ path: `${shots}/${tag}_2_minhavez.png` }); }
            await p.click('#panel .tb.best', { force: true }); followed++;
          } else if (await p.$('#actions button:has-text("Passei")')) await p.click('#actions button:has-text("Passei")');
          else { await p.waitForFunction(() => /compre/.test(document.querySelector('#prompt').textContent)); const t = bone.shift(); const [a, c] = Domino.TILES[t]; await p.click(`#panel .key >> nth=${a}`); await p.waitForTimeout(20); await p.click(`#panel .key >> nth=${c}`); }
        } else {
          // robô: joga a primeira pedra real que encaixa; senão compra/passa
          const fit = st.L < 0 && oD >= 0 ? Domino.ID[oD][oD] : [...op].find(t => st.L < 0 || [st.L, st.R].some(n => Domino.TILES[t].includes(n)));
          if (fit == null) {
            if (bone.length && (mode === 'p7' || mode === 'p3')) { await p.waitForFunction(() => /ele jogou|pedra dele/.test(document.querySelector('#prompt').textContent)); op.add(bone.shift()); await p.click('#actions button:has-text("Comprou")'); }
            else { await p.waitForFunction(() => /ele jogou|pedra dele/.test(document.querySelector('#prompt').textContent)); await p.click('#actions button:has-text("Passou")'); }
            continue;
          }
          await p.waitForFunction(() => /ele jogou|pedra dele/.test(document.querySelector('#prompt').textContent)); await p.waitForTimeout(40);
          op.delete(fit);
          if (shots && mode === 'p7' && !shot3) { shot3 = true; await p.screenshot({ path: `${shots}/${tag}_3_vezdele.png` }); }
          // acha o botão: pedra mostrada virada para a ponta; tenta as duas orientações
          const [a, c] = Domino.TILES[fit];
          const idx = await p.evaluate(([a, c]) => { const tiles = [...document.querySelectorAll('#panel .tb')]; return tiles.findIndex(el => el.dataset.t == Domino.ID[a][c]); }, [a, c]);
          if (idx < 0) { check(false, `[${tag} ${mode}] pedra do robô ${a}-${c} não apareceu nas opções`); break; }
          await p.click(`#panel .tb >> nth=${idx}`, { force: true });
          if (await p.isVisible('#mSide')) await p.click('#sideBtns button >> nth=0');
        }
        taps++; await p.waitForTimeout(40);
      }
      await p.waitForTimeout(150);
      const end = await p.evaluate(() => document.querySelector('#prompt').textContent);
      check(/bateu|Trancado/.test(end), `[${tag} ${mode}] partida terminou só com toques (${taps} toques) → ${end.trim()}`);
      check(!errs.length, `[${tag} ${mode}] sem erros ${errs.join('|')}`);
      await p.close();
    }
  }
  await b.close();
})();
