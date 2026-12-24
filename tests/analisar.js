// Analisa partidas copiadas do app (menu → "Copiar partidas"): node tests/analisar.js arquivo.txt
// No 14 sem puxar (todo mundo sabe tudo) calcula o resultado exato antes e depois de cada jogada:
// mostra se a mão já nasceu perdida, se o robô errou, e se alguma jogada sua (ou sugestão) mudou o resultado.
const D = require('../engine.js'), { A } = D;
const fs = require('fs');
const txt = fs.readFileSync(process.argv[2] || 0, 'utf8');
const maxMs = +(process.env.MS || 8000);

function exactValue(h0, h1, L, R, deadline) { // valor (de quem joga h0) ganhar/perder, exato
  const s = new D.Solver([], false, true); s.deadline = deadline;
  const mv = D.genMoves(h0, L, R);
  if (!mv.length) { // passa
    if (!D.genMoves(h1, L, R).length) return Math.sign(D.pipsOf(h1) - D.pipsOf(h0));
    const v = exactValue(h1, h0, L, R, deadline); return v == null ? null : -v;
  }
  const r = s.root(h0, h1, L, R, mv, false);
  if (!r.vals || !r.exact) return null;
  return Math.sign(Math.max(...r.vals));
}
function movesValues(h0, h1, L, R, deadline) {
  const s = new D.Solver([], false, true); s.deadline = deadline;
  const mv = D.genMoves(h0, L, R); const r = s.root(h0, h1, L, R, mv, false);
  if (!r.vals || !r.exact) return null;
  return new Map(r.order.map((m, i) => [m, Math.sign(r.vals[i])]));
}
const word = v => v > 0 ? 'ganha' : v < 0 ? 'perde' : 'empata';
let tot = { games: 0, s14: 0, lostAtStart: 0, robotErr: 0, myErr: 0, followErr: 0, bad: 0 };
for (const line of txt.split(/\r?\n/)) {
  const m = line.trim().match(/^(?:atual |ultima )?(p7|s7|s14|p3);([mo]);([0-9a-z]+);([^;]*);(\S+)$/);
  if (!m) { if (/^(DOMINO|estilo|placar)/.test(line)) console.log(line); continue; }
  const [, mode, st, myS, evS, res] = m;
  tot.games++;
  const g = D.newGame(mode, true); const my0 = parseInt(myS, 36);
  D.ids(my0).forEach(t => A.addMine(g, t)); A.start(g, st === 'm' ? 'me' : 'opp');
  const perfect = mode === 's14';
  const out = []; let err = null;
  let opp = perfect ? D.ALL & ~my0 : null; // no 14 sei a mão dele
  const evs = evS.trim() ? evS.trim().split(/\s+/) : [];
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i], who = e[0] === 'm' ? 'me' : 'opp', body = e.slice(1).replace(/\*$/, '');
    const dl = () => Date.now() + maxMs;
    if (body === 'P') { const r = A.pass(g, who); if (r.err) { err = `jogada ${i + 1} (${e}): ${r.err}`; break; } continue; }
    if (body[0] === 'D') { const r = A.draw(g, who, who === 'me' ? parseInt(body.slice(1), 36) : +body.slice(1)); if (r.err) { err = `jogada ${i + 1}: ${r.err}`; break; } continue; }
    const mm = body.match(/^([0-9a-r])([01])(!|\?([0-9a-r])([01]))?$/);
    if (!mm) { err = 'não entendi ' + e; break; }
    const t = parseInt(mm[1], 36), side = +mm[2], mv = t * 2 + side;
    let note = '';
    if (perfect && g.L >= 0) {
      const h0 = who === 'me' ? g.my : opp, h1 = who === 'me' ? opp : g.my;
      const vals = movesValues(h0, h1, g.L, g.R, dl());
      if (vals) {
        const best = Math.max(...vals.values()), got = vals.get(mv) != null ? vals.get(mv) : vals.get(t * 2 + (1 - side));
        if (got < best) {
          note = `  ← ${who === 'me' ? 'VOCÊ' : 'ROBÔ'} ERROU: ${who === 'me' ? 'você' : 'ele'} ${word(best)} e passou a ${word(got)}`;
          if (who === 'opp') tot.robotErr++; else { tot.myErr++; if (mm[3] === '!') tot.followErr++; }
        }
        if (i === 0 || (i === 1 && evs[0][0] !== e[0])) { /* início */ }
      }
    }
    if (who === 'me' && mm[3] && mm[3] !== '!') note += ` (sugestão era ${D.name(parseInt(mm[4], 36))})`;
    const r = A.play(g, who, t, side); if (r.err) { err = `jogada ${i + 1} (${D.name(t)}): ${r.err}`; break; }
    if (perfect && who === 'opp') opp &= ~(1 << t);
    out.push(`${who === 'me' ? 'Você' : 'Ele '} ${D.name(t)}${note}`);
  }
  let head = `\n== ${mode} · ${st === 'm' ? 'você começou' : 'ele começou'} · resultado ${res}`;
  if (perfect) {
    tot.s14++;
    // valor no começo, logo depois da saída (a saída é obrigatória pela regra)
    const g0 = D.newGame(mode, true); D.ids(my0).forEach(t => A.addMine(g0, t)); A.start(g0, st === 'm' ? 'me' : 'opp');
    const first = evs.find(e => /^[mo][0-9a-r][01]/.test(e));
    if (first) {
      const who = first[0] === 'm' ? 'me' : 'opp', t = parseInt(first[1], 36);
      A.play(g0, who, t, 1);
      const o0 = (D.ALL & ~my0) & ~(1 << t) | 0, me0 = g0.my;
      const v = g0.turn === 'me' ? exactValue(me0, o0, g0.L, g0.R, Date.now() + maxMs * 3) : (() => { const x = exactValue(o0, me0, g0.L, g0.R, Date.now() + maxMs * 3); return x == null ? null : -x; })();
      head += ` · depois da saída, com os dois jogando perfeito, você ${v == null ? '? (não deu tempo)' : word(v)}`;
      if (v != null && v < 0) tot.lostAtStart++;
    }
  }
  console.log(head);
  out.forEach(x => console.log('  ' + x));
  if (err) { console.log('  !! não bate: ' + err + ' (provável marcação errada)'); tot.bad++; }
}
console.log(`\nResumo: ${tot.games} partidas; 14 sem puxar: ${tot.s14}, já perdidas depois da saída: ${tot.lostAtStart}; erros do robô: ${tot.robotErr}; seus erros: ${tot.myErr} (seguindo a sugestão: ${tot.followErr}); partidas que não batem: ${tot.bad}`);
