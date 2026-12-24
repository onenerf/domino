// Prints sintéticos no estilo do site (pedras em pé, cinza em cima, branco embaixo, pontos pretos),
// com mesa, versos do adversário e fundo colorido: o leitor tem que achar a mão certa.
const { chromium } = require('playwright');
const path = require('path');
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
const PP = { 0: [], 1: [[1,1]], 2: [[0,0],[2,2]], 3: [[0,0],[1,1],[2,2]], 4: [[0,0],[2,0],[0,2],[2,2]], 5: [[0,0],[2,0],[1,1],[0,2],[2,2]], 6: [[0,0],[0,1],[0,2],[2,0],[2,1],[2,2]] };
function tile(a, b, w, horiz) {
  const h = 2 * w, half = n => PP[n].map(([x, y]) => `<i style="left:${(0.2 + 0.3 * x) * 100}%;top:${(0.2 + 0.3 * y) * 100}%"></i>`).join('');
  return `<div class="t" style="width:${horiz ? h : w}px;height:${horiz ? w : h}px;flex-direction:${horiz ? 'row' : 'column'}"><div class="h top">${half(a)}</div><div class="h">${half(b)}</div></div>`;
}
(async () => {
  const br = await chromium.launch();
  const all = []; for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) all.push([a, b]);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cases = [];
  for (let k = 0; k < 8; k++) { const d = all.slice().sort(() => rnd() - .5); cases.push(d.slice(0, k % 2 ? 7 : 14)); }
  cases.push(all.slice(0, 14), all.slice(14)); // todas as 28 aparecem
  let n = 0;
  for (const hand of cases) for (const [vw, w, bg] of [[1080, 120, '#5a1a20'], [720, 80, '#1d4f2e'], [1080, 96, '#202a44']]) {
    const p = await br.newPage({ viewport: { width: vw, height: Math.round(vw * 1.75) } });
    await p.setContent(`<style>body{margin:0;background:${bg};font-family:sans-serif}.t{display:flex;border-radius:${w * .1}px;overflow:hidden;box-shadow:0 ${w * .08}px 0 #a9abb0}.h{position:relative;flex:1;background:#f1f1ea}.h.top{background:#c6c6bf}
      .h i{position:absolute;width:${w * .2}px;height:${w * .2}px;margin:-${w * .1}px 0 0 -${w * .1}px;border-radius:50%;background:#28303a}
      .row{display:flex;gap:${w * .2}px;justify-content:center;margin:${w * .25}px 0}.back{width:${w * .4}px;height:${w * .8}px;background:#111;border:3px solid #999;border-radius:6px}
      .board .t .h i{width:${w * .06}px;height:${w * .06}px;margin:-${w * .03}px 0 0 -${w * .03}px}</style>
      <div class="row">${'<div class="back"></div>'.repeat(7)}</div>
      <div class="row board" style="gap:2px;margin:${w}px 0">${[[1,2],[2,5],[5,5],[5,3]].map(([a, b]) => tile(a, b, w * .3, a !== b)).join('')}</div>
      <div style="color:#fff;text-align:center;font-size:${w * .3}px">Sua vez</div>
      <div class="row">${hand.slice(0, 7).map(([a, b]) => tile(a, b, w)).join('')}</div>
      <div class="row">${hand.slice(7).map(([a, b]) => tile(a, b, w)).join('')}</div>`);
    const shot = await p.screenshot({ type: 'jpeg', quality: 85 }); if (n === 0) require('fs').writeFileSync('/tmp/claude-0/s/040131101350/scratchpad/synth.jpg', shot);
    await p.setContent('<canvas id=c></canvas>'); await p.addScriptTag({ path: path.join(__dirname, '..', 'reader.js') });
    const r = await p.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = document.getElementById('c'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return DominoReader.readHand(x.getImageData(0, 0, c.width, c.height)); }, 'data:image/jpeg;base64,' + shot.toString('base64'));
    const got = r.tiles.map(t => t.join('-')).join(' '), exp = hand.map(t => t.join('-')).join(' ');
    check(got === exp, `print ${++n} (${hand.length} pedras, ${vw}px, pedra ${w}px): ${got === exp ? 'certo' : 'leu ' + got + ' | esperado ' + exp}`);
    await p.close();
  }
  await br.close();
})();
