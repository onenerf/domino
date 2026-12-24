// Leitor de print: confere a leitura das pedras em prints reais (tests/prints/*.jpg + gabarito).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const CASES = {
  'so_app.jpg': [],
  'salapix_14.jpg': [[0,0],[1,3],[1,6],[0,4],[0,3],[2,6],[0,6],[3,6],[2,3],[4,6],[0,2],[3,3]],
};
const check = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok:', m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.setContent('<canvas id=c></canvas>');
  await p.addScriptTag({ path: path.join(__dirname, '..', 'reader.js') });
  for (const [f, want] of Object.entries(CASES)) for (const width of [1080, 720]) {
    const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'prints', f)).toString('base64');
    const r = await p.evaluate(async ([src, width]) => {
      const im = new Image(); im.src = src; await im.decode();
      const sc = Math.min(1, width / im.width), c = document.getElementById('c');
      c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
      const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
      const t0 = performance.now(); const res = DominoReader.readHand(x.getImageData(0, 0, c.width, c.height)); res.ms = performance.now() - t0; return res;
    }, [src, width]);
    const got = JSON.stringify(r.tiles), exp = JSON.stringify(want);
    check(got === exp, `${f} @${width}px: ${r.tiles.map(t => t.join('-')).join(' ')} (${r.ms.toFixed(0)} ms)${got === exp ? '' : ' esperado ' + want.map(t => t.join('-')).join(' ')}`);
  }
  await b.close();
})();
