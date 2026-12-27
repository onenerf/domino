// Arena: o motor ("eu") contra robôs de estilos diferentes, nas MESMAS mãos, para comparar versões.
// Uso: node tests/arena.js <modo> <robô> <partidas> [ms por jogada] [variante]
//   robôs: pesada (joga a pedra mais pesada), carroca (carroças primeiro, depois a mais pesada),
//          aleatorio, motor (o próprio motor, sem modelo, do lado dele), misto (sorteia um estilo por partida)
//   variante: "base" (sem modelo do adversário) ou "nova" (padrão)
// Roda em 4 processos e soma. Regra de saída: maior carroça começa (como no site).
const D = require('../engine.js'), { A } = D;
const { spawnSync, spawn } = require('child_process');

function rnd(seed) { let s = Math.imul((seed >>> 0) ^ 0x9E3779B9, 0x85EBCA6B) >>> 0 || 1; for (let i = 0; i < 8; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; } return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const maxD = h => { for (let n = 6; n >= 0; n--) if (h.has(D.ID[n][n])) return n; return -1; };

function botMove(style, hand, L, R, r) {
  let hm = 0; hand.forEach(t => hm |= 1 << t);
  const mv = D.genMoves(hm, L, R);
  if (!mv.length) return null;
  if (style === 'aleatorio') return mv[(r() * mv.length) | 0];
  const sc = m => { const t = m >> 1; return D.PIPS[t] + (style === 'carroca' && D.isDouble(t) ? 20 : 0) + r() * 0.1; };
  return mv.sort((a, b) => sc(b) - sc(a))[0];
}

const learn = { state: null };
const ROBO_ERR = +(process.env.ROBO_ERR || 0.25);
const SITE_MARGIN = +(process.env.SITE_MARGIN || 15), siteStat = { av: 0, pl: 0 };
function playGame(mode, seed, bot, timeMs, variant, model) {
  const r = rnd(seed), M = D.MODES[mode];
  const deck = [...Array(28).keys()]; for (let i = 27; i > 0; i--) { const j = (r() * (i + 1)) | 0; [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const my = deck.slice(0, M.hand), op = new Set(deck.slice(M.hand, 2 * M.hand)), bone = M.draw ? deck.slice(2 * M.hand) : [];
  const style = bot === 'misto' ? ['pesada', 'carroca', 'aleatorio'][seed % 3] : bot;
  const g = D.newGame(mode, true); my.forEach(t => A.addMine(g, t));
  // visão do adversário (para o robô "motor")
  const g2 = D.newGame(mode, true); op.forEach(t => A.addMine(g2, t));
  const mD = maxD(new Set(my)), oD = maxD(op);
  const who0 = mD < 0 && oD < 0 ? (seed % 2 ? 'me' : 'opp') : mD > oD ? 'me' : 'opp';
  A.start(g, who0); A.start(g2, who0 === 'me' ? 'opp' : 'me');
  const br = rnd(seed * 31 + 7);
  let n = 0, ms = 0;
  const opts = { timeMs, seed: seed * 7 + 1 };
  if (variant === 'base' || variant === 'base500' || variant === 'semtrap') opts.noModel = true;
  if (variant === 'semtrap') opts.noTrap = true;
  if (/^eps/.test(variant)) opts.oppEps = +variant.slice(3) / 100;
  if (variant === 'good') opts.good = true;
  if (/^chance/.test(variant)) opts.chance = +variant.slice(6);
  if (/^rec/.test(variant)) opts.rec = +variant.slice(3);
  if (/^dbl/.test(variant)) opts.dbl0 = +variant.slice(3) / 10;
  if (/^trap\d/.test(variant)) opts.trapEps = +variant.slice(4) / 100;
  if (/^muitas/.test(variant)) opts.maxSamples = +variant.slice(6) || 3000;
  { const m = variant.match(/^h(\d+)p(\d+)$/); if (m) { opts.hw = +m[1]; opts.hp = +m[2] / 10; } } if (variant === 'base500') opts.timeMs = 500; if (variant === 'vit') { opts.byWin = true; }
  while (g.phase === 'play') {
    if (g.turn === 'me') {
      const mv = D.genMoves(g.my, g.L, g.R).filter(m => g.L >= 0 || (D.openingMask(g, 'me') >> (m >> 1)) & 1);
      if (!mv.length) {
        if (M.draw && g.boneCount > 0) { const t = bone.shift(); A.draw(g, 'me', t); A.draw(g2, 'opp', 1); }
        else { A.pass(g, 'me'); A.pass(g2, 'opp'); }
        continue;
      }
      const inp = D.engineInput(g); if (model) inp.model = model;
      if (variant === 'oraculo') { let hm = 0; op.forEach(t => hm |= 1 << t); inp.unknown = hm; inp.oppCount = op.size; inp.boneCount = 0; inp.draw = false; inp.events = []; inp.obs = []; }
      if (variant === 'aprende' || variant === 'good' || /^eps|^chance|^h\d|^rec|^vit|^dbl|^muitas|^trap\d/.test(variant)) inp.model = D.stylePrior(learn.state);
      if (variant === 'sabe') inp.model = { pesada: [0.04, 0.92, 0.04], carroca: [0.04, 0.04, 0.92], aleatorio: [0.92, 0.04, 0.04], motor: [0.92, 0.04, 0.04] }[style];
      const t0 = Date.now(); const res = D.analyze(inp, Object.assign({}, opts, { seed: seed * 1000 + n })); ms += Date.now() - t0; n++;
      const m = res.moves[0].mv;
      const x = A.play(g, 'me', m >> 1, m & 1); if (!x.ok) throw new Error('me ' + JSON.stringify(x));
      A.play(g2, 'opp', m >> 1, m & 1);
    } else {
      let m;
      if (g.L < 0 && oD >= 0) m = D.ID[oD][oD] * 2 + 1;
      else if (style === 'robo' && br() < ROBO_ERR) { // como o robô do site: às vezes joga outra pedra, com preferência por carroça e por me bloquear
        const mv = D.genMoves(g2.my, g2.L, g2.R);
        if (mv.length) { const w = mv.map(x => { const en = D.applyEnds(g2.L, g2.R, x); return (D.isDouble(x >> 1) ? 2 : 1) * (D.pc(g.my & (D.NUM[en[0]] | D.NUM[en[1]])) === 0 ? 2 : 1); });
          let u = br() * w.reduce((a, c) => a + c, 0), i = 0; while (u > w[i]) { u -= w[i]; i++; } m = mv[Math.min(i, mv.length - 1)]; } else m = null;
      }
      else if (style === 'quase' && br() < 0.1) { // joga perfeito, mas erra (jogada qualquer) 1 em cada 10
        const mv = D.genMoves(g2.my, g2.L, g2.R); m = mv.length ? mv[(br() * mv.length) | 0] : null;
      }
      else if (style === 'motor' || style === 'quase' || style === 'site' || style === 'robo') {
        const mv = D.genMoves(g2.my, g2.L, g2.R);
        if (mv.length) { const inp2 = D.engineInput(g2); const res = D.analyze(inp2, { timeMs, seed: seed * 1000 + 500 + n, noModel: true, noTrap: true }); m = res.moves[0].mv;
          if (style === 'site') { // como o robô do site: joga bem, mas prefere carroça entre as jogadas quase tão boas
            const top = res.moves[0].mean, d = res.moves.find(x => D.isDouble(x.tile) && x.mean >= top - SITE_MARGIN);
            if (d) m = d.mv;
            if (mv.some(x => D.isDouble(x >> 1))) { siteStat.av++; if (D.isDouble(m >> 1)) siteStat.pl++; }
          }
        }
        else m = null;
      } else m = botMove(style, op, g.L, g.R, br);
      if (m == null) {
        if (M.draw && bone.length) { const t = bone.shift(); op.add(t); A.draw(g, 'opp', 1); A.draw(g2, 'me', t); continue; }
        A.pass(g, 'opp'); A.pass(g2, 'me'); continue;
      }
      op.delete(m >> 1);
      const x = A.play(g, 'opp', m >> 1, m & 1); if (!x.ok) throw new Error('opp ' + JSON.stringify(x) + ' ' + style);
      A.play(g2, 'me', m >> 1, m & 1);
    }
  }
  if (variant === 'aprende' || /^trap\d/.test(variant)) { const ev = D.styleEvidence(D.engineInput(g), 600, seed); learn.state = D.styleUpdate(learn.state, ev); }
  let myP = D.pipsOf(g.my), opP = 0; op.forEach(t => opP += D.PIPS[t]);
  let res;
  if (!g.my) res = 1; else if (!op.size) res = -1; else res = myP < opP ? 1 : myP > opP ? -1 : 0;
  return { res, pts: res > 0 ? opP : res < 0 ? -myP : 0, ms: n ? ms / n : 0, style, oppStats: g.oppStats };
}

const [mode = 's7', bot = 'pesada', N = '200', T = '150', variant = 'nova', from, to] = process.argv.slice(2);
if (from != null) { // processo filho
  const out = [];
  for (let s = +from; s < +to; s++) { out.push(playGame(mode, s + 1 + (+process.env.SEED0 || 0), bot, +T, variant)); if (process.env.SHOWLEARN && variant === 'aprende') process.stderr.write(`partida ${s + 1 - from}: ${D.stylePrior(learn.state).map(x => x.toFixed(2)).join(' ')}\n`); }
  if (process.env.SITESTAT) process.stderr.write(`carroça: ${siteStat.pl}/${siteStat.av}\n`);
  process.stdout.write(JSON.stringify(out));
} else {
  const n = +N, P = 4, kids = [];
  for (let i = 0; i < P; i++) {
    const a = Math.floor(n * i / P), b = Math.floor(n * (i + 1) / P);
    kids.push(new Promise(res => { let s = ''; const c = spawn(process.execPath, [__filename, mode, bot, N, T, variant, a, b]); c.stdout.on('data', d => s += d); c.stderr.on('data', d => process.stderr.write(d)); c.on('close', () => res(JSON.parse(s || '[]'))); }));
  }
  Promise.all(kids).then(parts => {
    const all = parts.flat();
    const w = all.filter(x => x.res > 0).length, l = all.filter(x => x.res < 0).length, t = all.length - w - l;
    const pts = all.reduce((s, x) => s + x.pts, 0) / all.length, ms = all.reduce((s, x) => s + x.ms, 0) / all.length;
    const se = Math.sqrt(0.25 / all.length) * 100;
    if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, JSON.stringify(all.map(x => x.res)));
    console.log(`${mode} vs ${bot} [${variant}] ${all.length} partidas: ${(100 * w / all.length).toFixed(1)}% vitórias (±${se.toFixed(1)}), ${l} derrotas, ${t} empates, saldo ${pts.toFixed(1)} pts/partida, ${ms.toFixed(0)} ms/jogada`);
  });
}
