/* Motor de dominó duplo-6 (28 pedras), 2 jogadores, 2 pontas.
   Puro JS: roda no navegador (página e Web Worker) e no Node (testes).
   - Regras dos 4 modos (7 puxando, 7 sem puxar, 14 sem puxar, 3 puxando)
   - Estado da partida (o que o app sabe: minhas pedras, mesa, nº de pedras do adversário, monte)
   - Leitura da fala em português ("cinco e três", "carroça de seis", "comprou dois", "passou"...)
   - Melhor jogada: amostra mãos possíveis do adversário (respeitando os números que ele já
     mostrou não ter) e resolve cada uma com alfa-beta + tabela de transposição. */
(function (G) {
'use strict';

// ---------- pedras ----------
const TILES = [], ID = [];
for (let a = 0; a < 7; a++) ID.push(new Array(7).fill(-1));
for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) { ID[a][b] = ID[b][a] = TILES.length; TILES.push([a, b]); }
const PIPS = TILES.map(t => t[0] + t[1]);
const NUM = []; for (let n = 0; n < 7; n++) { let m = 0; TILES.forEach((t, i) => { if (t[0] === n || t[1] === n) m |= 1 << i; }); NUM.push(m); }
const ALL = (1 << 28) - 1;
const bit = t => 1 << t;
function pc(m) { m = m - ((m >>> 1) & 0x55555555); m = (m & 0x33333333) + ((m >>> 2) & 0x33333333); return (((m + (m >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; }
function ids(m) { const r = []; while (m) { const b = m & -m; r.push(31 - Math.clz32(b)); m ^= b; } return r; }
function pipsOf(m) { let s = 0; while (m) { const b = m & -m; s += PIPS[31 - Math.clz32(b)]; m ^= b; } return s; }
const other = (t, n) => TILES[t][0] === n ? TILES[t][1] : TILES[t][0];
const has = (t, n) => TILES[t][0] === n || TILES[t][1] === n;
const isDouble = t => TILES[t][0] === TILES[t][1];
const fits = (t, L, R) => L < 0 || has(t, L) || has(t, R);
const name = t => TILES[t][0] + '-' + TILES[t][1];

const MODES = {
  p7:  { id: 'p7',  title: 'Dominó 7 puxando',    short: '7 puxando',    hand: 7,  draw: true,  desc: '7 pedras cada · compra do monte (14)' },
  s7:  { id: 's7',  title: 'Dominó 7 sem puxar',  short: '7 sem puxar',  hand: 7,  draw: false, desc: '7 pedras cada · 14 dormem' },
  s14: { id: 's14', title: 'Dominó 14 sem puxar', short: '14 sem puxar', hand: 14, draw: false, desc: '14 pedras cada · sem monte' },
  p3:  { id: 'p3',  title: 'Dominó 3 puxando',    short: '3 puxando',    hand: 3,  draw: true,  desc: '3 pedras cada · monte de 22' },
};

// ---------- lances ----------
// lance = t*2 + lado (0 = ponta esquerda, 1 = ponta direita). Mesa vazia: lado 1.
function genMoves(h, L, R) {
  const out = [];
  if (L < 0) { for (const t of ids(h)) out.push(t * 2 + 1); return out; }
  for (const t of ids(h & (NUM[L] | NUM[R]))) {
    if (has(t, L)) out.push(t * 2);
    if (L !== R && has(t, R)) out.push(t * 2 + 1);
  }
  return out;
}
function applyEnds(L, R, mv) {
  const t = mv >> 1;
  if (L < 0) return [TILES[t][0], TILES[t][1]];
  return (mv & 1) ? [L, other(t, R)] : [other(t, L), R];
}

// ---------- busca (informação perfeita, uma "mão possível") ----------
const WIN = 100, INF = 1e9;
// Tabela de transposição em arrays tipados (rápida, sem lixo), compartilhada entre buscas.
// A chave inclui um número de "mundo" porque cada amostra tem um monte em ordem diferente.
const TTN = 1 << 20, TTM = TTN - 1;
const TT = { k1: new Int32Array(TTN), k2: new Int32Array(TTN), k3: new Int32Array(TTN), v: new Float32Array(TTN), d: new Int8Array(TTN), f: new Int8Array(TTN), b: new Int16Array(TTN) };
TT.k3.fill(-1);
let worldId = 0;
function Solver(bone, draw, coarse) {
  this.bone = bone || []; this.draw = !!draw; this.coarse = !!coarse; this.nodes = 0; this.deadline = Infinity; this.aborted = false; this.cut = false;
  this.world = (worldId = (worldId + 1) & 0xFFFFF) * 64 + (coarse ? 32 : 0);
  this.hw = 7; this.hp = draw ? 1 : 0.5; // com monte, pontos na mão pesam mais (testado: +3,5% no 7 puxando)
  this.chance = 0; this.bp0 = 0;
  this.jump = !draw; // sem monte: depois de 3 níveis rasos vai direto até o fim (mesmos valores, 3 a 8x mais rápido) // chance > 0: monte é um conjunto (máscara em bp) e a compra é sorte (média de 'chance' compras)
}
// compra com sorte: ninguém sabe a ordem do monte. Média de K compras sorteadas (exata se nenhuma pedra serve)
Solver.prototype.chanceDraw = function (h0, h1, L, R, ps, bm, depth, o) {
  const fitM = bm & (NUM[L] | NUM[R]);
  const tiles = []; for (let m = bm; m; m &= m - 1) tiles.push(31 - Math.clz32(m & -m));
  const nFit = pc(fitM), K = Math.min(this.chance, nFit === tiles.length ? nFit : this.chance);
  let sum = 0, seed = (Math.imul(bm ^ 0x5bd1e995, 0x9E3779B1) ^ Math.imul(h0 | 0, 0x85EBCA6B)) >>> 0 || 1;
  for (let k = 0; k < K; k++) {
    // ordem sorteada (determinística por posição e k)
    const a = tiles.slice(); let x = (seed + Math.imul(k + 1, 0x27D4EB2F)) >>> 0 || 7;
    let hh = h0, rest = bm;
    for (let i = a.length - 1; i >= 0; i--) {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      const j = x % (i + 1); const t = a[j]; a[j] = a[i]; a[i] = t;
      hh |= bit(t); rest &= ~bit(t);
      if ((fitM >>> t) & 1) break;
    }
    sum += this.search(hh, h1, L, R, ps, rest, -INF, INF, depth, o);
    if (this.aborted) return 0;
  }
  return sum / K;
};
// valor final: vitória vale 100 + pontos na mão do perdedor (no modo "grosso" só ganhar/perder conta)
Solver.prototype.won = function (loserPips) { return this.coarse ? WIN : WIN + loserPips; };
Solver.prototype.blocked = function (h0, h1) { const a = pipsOf(h0), b = pipsOf(h1); return a < b ? this.won(b) : a > b ? -this.won(a) : 0; };
Solver.prototype.heur = function (h0, h1) {
  let v = this.hw * (pc(h1) - pc(h0)) + this.hp * (pipsOf(h1) - pipsOf(h0));
  if (this.coarse) v *= 0.3;
  return v > 90 ? 90 : v < -90 ? -90 : v;
};
Solver.prototype.order = function (moves, h0, h1, L, R, best) {
  const sc = moves.map(mv => {
    if (mv === best) return 1e6;
    const t = mv >> 1, e = applyEnds(L, R, mv), rest = h0 & ~bit(t), ends = NUM[e[0]] | NUM[e[1]];
    // pedra pesada / carroça, deixar pontas que eu tenho e que ele não tem
    return PIPS[t] * 2 + (isDouble(t) ? 8 : 0) + 3 * pc(rest & ends) - 4 * pc(h1 & ends);
  });
  const idx = moves.map((_, i) => i).sort((a, b) => sc[b] - sc[a]);
  return idx.map(i => moves[i]);
};
// valor do ponto de vista de quem joga (h0); busca com janela nula nos lances seguintes (PVS)
Solver.prototype.search = function (h0, h1, L, R, ps, bp, alpha, beta, depth, o) {
  if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.aborted = true;
  if (this.aborted) return 0;
  let moves = genMoves(h0, L, R);
  if (!moves.length) {
    if (this.chance) {
      if (this.draw && bp) {
        if (bp & (NUM[L] | NUM[R])) return this.chanceDraw(h0, h1, L, R, ps, bp, depth, o);
        h0 |= bp; bp = 0; // nenhuma serve: compra todas
      }
    } else if (this.draw && bp < this.bone.length) {
      while (bp < this.bone.length) { const t = this.bone[bp++]; h0 |= bit(t); if (fits(t, L, R)) break; }
      moves = genMoves(h0, L, R);
    }
    if (!moves.length) {
      if (ps >= 1) return this.blocked(h0, h1);
      return -this.search(h1, h0, L, R, ps + 1, bp, -beta, -alpha, depth, o ^ 1);
    }
  }
  if (moves.length === 1 && depth > 0) { // lance forçado: não gasta profundidade
    const mv = moves[0], nh = h0 & ~bit(mv >> 1);
    if (!nh) return this.won(pipsOf(h1));
    const en = applyEnds(L, R, mv);
    return -this.search(h1, nh, en[0], en[1], 0, bp, -beta, -alpha, depth, o ^ 1);
  }
  if (depth <= 0) { this.cut = true; return this.heur(h0, h1); }
  const lo = L < R ? L : R, hi = L < R ? R : L;
  const k1 = h0 | (lo << 28), k2 = h1 | (hi << 28), k3 = this.chance ? (this.world ^ Math.imul(bp, 0x9E3779B1)) | 0 : this.world + bp;
  const slot = (Math.imul(k1 ^ Math.imul(k2, 0x9E3779B1), 0x85EBCA6B) ^ k3 * 0x27D4EB2F) >>> 13 & TTM;
  let best = -1;
  if (TT.k1[slot] === k1 && TT.k2[slot] === k2 && TT.k3[slot] === k3) {
    const v = TT.v[slot], f = TT.f[slot];
    if (TT.d[slot] >= depth) {
      if (f === 0) return v;
      if (f === 1 && v >= beta) return v;
      if (f === 2 && v <= alpha) return v;
    }
    best = TT.b[slot];
  }
  if (this.eps && o === 1) { // armadilha: ele joga o melhor, mas erra (jogada qualquer) com chance eps
    let mx = -INF, sum = 0;
    for (const mv of moves) {
      const t = mv >> 1, nh = h0 & ~bit(t);
      let v;
      if (!nh) v = this.won(pipsOf(h1));
      else { const en = applyEnds(L, R, mv); v = -this.search(h1, nh, en[0], en[1], 0, bp, -INF, INF, depth - 1, 0); }
      if (this.aborted) return 0;
      if (v > mx) mx = v; sum += v;
    }
    const bv = (1 - this.eps) * mx + this.eps * sum / moves.length;
    TT.k1[slot] = k1; TT.k2[slot] = k2; TT.k3[slot] = k3; TT.v[slot] = bv; TT.d[slot] = depth > 127 ? 127 : depth; TT.f[slot] = 0; TT.b[slot] = -1;
    return bv;
  }
  if (this.pw && o === 1) { // vez dele, com estilo conhecido: mistura "joga o melhor" com o estilo dele
    let mx = -INF, b1 = -INF, s1 = -INF, b2 = -INF, s2 = -INF;
    let list = moves;
    if (this.pw[0] < 0.05) { // estilo quase certo: só as jogadas que o estilo faria (empates: todas)
      let m1 = -INF, m2 = -INF;
      for (const mv of moves) { const t = mv >> 1; m1 = Math.max(m1, polScore(1, t)); m2 = Math.max(m2, polScore(2, t)); }
      list = moves.filter(mv => (this.pw[1] >= 0.05 && polScore(1, mv >> 1) === m1) || (this.pw[2] >= 0.05 && polScore(2, mv >> 1) === m2));
    }
    for (const mv of list) {
      const t = mv >> 1, nh = h0 & ~bit(t);
      let v;
      if (!nh) v = this.won(pipsOf(h1));
      else { const en = applyEnds(L, R, mv); v = -this.search(h1, nh, en[0], en[1], 0, bp, -INF, INF, depth - 1, 0); }
      if (this.aborted) return 0;
      if (v > mx) mx = v;
      const p1 = polScore(1, t), p2 = polScore(2, t);
      if (p1 > s1 || (p1 === s1 && v > b1)) { s1 = p1; b1 = v; }
      if (p2 > s2 || (p2 === s2 && v > b2)) { s2 = p2; b2 = v; }
    }
    const pw = this.pw;
    // jogada que o estilo faria (empate: a melhor para ele); estilo fora da lista conta como "joga bem"
    if (b1 === -INF) b1 = mx; if (b2 === -INF) b2 = mx;
    const bv = list === moves ? pw[0] * mx + pw[1] * b1 + pw[2] * b2 : (pw[1] * b1 + pw[2] * b2 + pw[0] * mx) / (pw[0] + pw[1] + pw[2]);
    TT.k1[slot] = k1; TT.k2[slot] = k2; TT.k3[slot] = k3; TT.v[slot] = bv; TT.d[slot] = depth > 127 ? 127 : depth; TT.f[slot] = 0; TT.b[slot] = -1;
    return bv;
  }
  const a0 = alpha;
  let bv = -INF, bm = -1, first = true;
  for (const mv of this.order(moves, h0, h1, L, R, best)) {
    const t = mv >> 1, nh = h0 & ~bit(t);
    let v;
    if (!nh) v = this.won(pipsOf(h1));
    else {
      const en = applyEnds(L, R, mv);
      if (first) v = -this.search(h1, nh, en[0], en[1], 0, bp, -beta, -alpha, depth - 1, o ^ 1);
      else {
        v = -this.search(h1, nh, en[0], en[1], 0, bp, -alpha - 0.25, -alpha, depth - 1, o ^ 1);
        if (v > alpha && v < beta && !this.aborted) v = -this.search(h1, nh, en[0], en[1], 0, bp, -beta, -alpha, depth - 1, o ^ 1);
      }
    }
    if (this.aborted) return 0;
    first = false;
    if (v > bv) { bv = v; bm = mv; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  TT.k1[slot] = k1; TT.k2[slot] = k2; TT.k3[slot] = k3; TT.v[slot] = bv; TT.d[slot] = depth > 127 ? 127 : depth;
  TT.f[slot] = bv <= a0 ? 2 : bv >= beta ? 1 : 0; TT.b[slot] = bm;
  return bv;
};
// valor de cada lance da raiz. Aprofunda aos poucos até resolver o jogo até o fim (exato) ou acabar o tempo.
// onlyBest: os outros lances só precisam provar que não são melhores (mais rápido; o valor deles vira um limite).
Solver.prototype.root = function (h0, h1, L, R, moves, onlyBest) {
  let last = null, exact = false;
  moves = moves.slice();
  for (let d = this.startD || 2; d <= 64; d = this.jump && d >= 6 && d < 64 ? 64 : d + 2) { // jump: depois de 3 níveis rasos (reserva), vai direto até o fim
    this.cut = false;
    const vals = [], ex = [];
    let alpha = -INF;
    for (const mv of moves) {
      const t = mv >> 1, nh = h0 & ~bit(t);
      let v, e = true;
      if (!nh) v = this.won(pipsOf(h1));
      else {
        const en = applyEnds(L, R, mv);
        if (onlyBest && alpha > -INF) {
          v = -this.search(h1, nh, en[0], en[1], 0, this.bp0, -alpha - 0.25, -alpha, d - 1, 1);
          if (v > alpha && !this.aborted) v = -this.search(h1, nh, en[0], en[1], 0, this.bp0, -INF, -alpha, d - 1, 1);
          else e = false; // só um teto
        } else v = -this.search(h1, nh, en[0], en[1], 0, this.bp0, -INF, INF, d - 1, 1);
      }
      if (this.aborted) break;
      vals.push(v); ex.push(e); if (v > alpha) alpha = v;
    }
    if (this.aborted) break;
    last = { order: moves.slice(), vals, ex };
    if (!this.cut) { exact = true; break; }
    if (onlyBest) { // próximo nível: melhores primeiro
      const o = moves.map((m, i) => [m, vals[i]]).sort((x, y) => y[1] - x[1]);
      moves = o.map(x => x[0]);
    }
  }
  return last ? { order: last.order, vals: last.vals, ex: last.ex, exact } : { order: moves, vals: null, exact: false };
};

// ---------- sorteio de mãos possíveis do adversário ----------
function rngFrom(seed) {
  if (seed == null) return Math.random;
  let s = Math.imul((seed >>> 0) ^ 0x9E3779B9, 0x85EBCA6B) >>> 0 || 1;
  for (let i = 0; i < 8; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; }
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
// events: [{m: máscara de pedras proibidas, d: quantas dessas ele pode ter (pedras compradas depois)}]
function sampleWorld(U, oppCount, boneCount, events, rnd) {
  let ev = events.slice();
  for (;;) {
    for (let at = 0; at < 40; at++) {
      const arr = shuffle(U.slice(), rnd), cnt = ev.map(() => 0), hand = [], rest = [];
      for (const t of arr) {
        let ok = hand.length < oppCount;
        if (ok) for (let k = 0; k < ev.length; k++) if ((ev[k].m >>> t) & 1 && cnt[k] >= ev[k].d) { ok = false; break; }
        if (ok) { hand.push(t); for (let k = 0; k < ev.length; k++) if ((ev[k].m >>> t) & 1) cnt[k]++; }
        else rest.push(t);
      }
      if (hand.length === oppCount) return { hand, bone: rest.slice(0, boneCount), relaxed: ev.length < events.length };
    }
    if (!ev.length) return null;
    ev = ev.slice(1); // informação contraditória: esquece a restrição mais antiga
  }
}

// Informação perfeita (14 sem puxar, ou monte vazio sem pedras dormindo): o app sabe tudo.
// 1º resolve só ganhar/perder (rápido); 2º, com o tempo que sobra, a maior vitória (ou menor derrota).
function solvePerfect(inp, hm, moves, deadline, pw) {
  const c = new Solver([], false, true); c.pw = pw;
  c.deadline = Math.min(deadline, Date.now() + Math.max(50, (deadline - Date.now()) * 0.6));
  const rc = c.root(inp.my, hm, inp.L, inp.R, moves, false);
  if (!rc.vals) return rc;
  const f = new Solver([], false, false); f.deadline = deadline; f.pw = pw;
  // melhores (pelo grosso) primeiro
  const ord = rc.order.map((m, i) => [m, rc.vals[i]]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const rf = f.root(inp.my, hm, inp.L, inp.R, ord, true);
  if (rf.vals && rf.exact) {
    // no passo fino só o 1º lance tem valor exato; os outros são só um teto (podem estar empatados com o
    // melhor e ainda assim perder). O resultado ganhar/perder de cada um vem do passo grosso (exato).
    const cv = rc.exact ? new Map(rc.order.map((m, i) => [m, rc.vals[i]])) : null;
    const best = Math.max(...rf.vals);
    const vals = rf.vals.map((v, i) => {
      if (rf.ex[i]) return v; // valor exato (o 1º, e os que superaram o melhor até então)
      let x = Math.min(v, best - 0.5);
      const c = cv ? cv.get(rf.order[i]) : null;
      if (c != null) { if (c < 0) x = Math.min(x, -WIN); else if (c === 0) x = Math.min(x, 0); else x = Math.max(Math.min(x, best - 0.5), WIN); }
      return x;
    });
    return { order: rf.order, vals, exact: true, bound: true };
  }
  // não deu para afinar: usa o resultado ganhar/perder (com desempate pela profundidade alcançada)
  if (rc.exact) {
    const fv = rf.vals ? new Map(rf.order.map((m, i) => [m, rf.vals[i]])) : null;
    return { order: rc.order, vals: rc.vals.map((v, i) => v > 0 ? WIN + (fv ? Math.max(0, Math.min(60, fv.get(rc.order[i]) || 0)) / 10 : 0) : v < 0 ? -WIN : 0), exact: true };
  }
  return rc;
}

// ---------- modelo do adversário ----------
// Cada mão possível ganha um peso: o quanto ela explica as escolhas que ele já fez.
// Estilos: 0 = sem padrão (qualquer pedra que encaixa), 1 = joga a mais pesada, 2 = carroça primeiro.
// O peso mistura os estilos (pela chance de cada um), então serve para robô e para gente.
const POL = 3, POL_PRIOR = [0.5, 0.25, 0.25], POL_EPS = 0.06;
function polScore(k, t) { return 3 * (k === 1 ? PIPS[t] : PIPS[t] + (isDouble(t) ? 14 : 0)); }
// probabilidade de cada estilo ter feito exatamente essas escolhas, se a mão dele agora for hm
const DBL0_DEFAULT = 1; let DBL0 = 1; // estilo "joga bem": quanto ele prefere carroça (1 = sem preferência)
function polLik(obs, hm, out) {
  for (let k = 0; k < POL; k++) out[k] = 1;
  for (const o of obs) {
    const S = (hm | o.after | bit(o.t)) & o.fit;
    let n = 0, z1 = 0, z2 = 0, z0 = 0;
    for (let m = S; m; m &= m - 1) { const t = 31 - Math.clz32(m & -m); n++; z0 += isDouble(t) ? DBL0 : 1; z1 += Math.exp(polScore(1, t) - polScore(1, o.t)); z2 += Math.exp(polScore(2, t) - polScore(2, o.t)); }
    if (n <= 1) continue;
    const u = 1 / n;
    out[0] *= (isDouble(o.t) ? DBL0 : 1) / z0;
    out[1] *= (1 - POL_EPS) / z1 + POL_EPS * u;
    out[2] *= (1 - POL_EPS) / z2 + POL_EPS * u;
  }
}
// pesos de um conjunto de mundos sorteados + quanto cada estilo explica o que ele fez
function weighWorlds(pool, obs, prior) {
  const lk = new Float64Array(POL), ev = new Float64Array(POL), w = new Float64Array(pool.length);
  for (let i = 0; i < pool.length; i++) {
    polLik(obs, pool[i].hm, lk);
    let x = 0; for (let k = 0; k < POL; k++) { x += prior[k] * lk[k]; ev[k] += lk[k]; }
    w[i] = x;
  }
  const post = prior.map((p, k) => p * ev[k]); const z = post.reduce((a, b) => a + b, 0) || 1;
  return { w, post: post.map(x => x / z), logev: Array.from(ev, x => Math.log(x / pool.length || 1e-300)) };
}
// escolhas dele que dizem algo (inp.obs vem de engineInput)
function usableObs(inp) { return (inp.obs || []).filter(o => o.L >= 0).map(o => ({ t: o.t, after: o.after, fit: NUM[o.L] | NUM[o.R], L: o.L, R: o.R, myAt: o.myAt })); }
// "joga bem": em cada mundo, a jogada que ele fez estava entre as melhores (vendo as mãos daquele mundo)?
// devolve o fator de verossimilhança (comparado a jogar ao acaso) de cada mundo
const GOOD_EPS = 0.35;
function goodLik(pool, obs, deadline) {
  const use = obs.filter(o => o.myAt != null).slice(-4);
  if (!use.length) return null;
  const f = new Float64Array(pool.length).fill(1), cache = new Map();
  const sv = new Solver([], false, true);
  for (let i = 0; i < pool.length; i++) {
    for (let j = 0; j < use.length; j++) {
      const o = use[j], H = (pool[i].hm | o.after | bit(o.t)) >>> 0;
      const key = j * 4294967296 + H;
      let x = cache.get(key);
      if (x === undefined) {
        const mv = genMoves(H, o.L, o.R);
        if (mv.length <= 1) x = 1;
        else {
          if (Date.now() > deadline) return i > 50 ? { f, n: i } : null;
          sv.deadline = Date.now() + 30;
          const r = sv.root(H, o.myAt, o.L, o.R, mv, false);
          if (!r.vals) x = 1;
          else {
            const best = Math.max(...r.vals); let nb = 0, mine = -INF;
            r.order.forEach((m, k) => { if (r.vals[k] >= best - 0.01) nb++; if ((m >> 1) === o.t) mine = Math.max(mine, r.vals[k]); });
            const n = new Set(mv.map(m => m >> 1)).size;
            x = ((mine >= best - 0.01 ? (1 - GOOD_EPS) / nb : 0) + GOOD_EPS / n) * n; // relativo ao acaso
          }
        }
        cache.set(key, x);
      }
      f[i] *= x;
    }
  }
  return { f, n: pool.length };
}
// só a evidência (sem calcular jogadas): para o app aprender o estilo dele no fim da partida
function styleEvidence(inp, n, seed) {
  const obs = usableObs(inp); if (!obs.length) return null;
  const U = ids(inp.unknown), rnd = rngFrom(seed == null ? 1 : seed);
  const oc = Math.max(0, Math.min(inp.oppCount, U.length)), bc = inp.draw ? Math.max(0, Math.min(inp.boneCount, U.length - oc)) : 0;
  const pool = [];
  for (let i = 0; i < (n || 800); i++) { const w = sampleWorld(U, oc, bc, inp.events || [], rnd); if (!w) break; let hm = 0; for (const t of w.hand) hm |= bit(t); pool.push({ hm }); }
  if (!pool.length) return null;
  return weighWorlds(pool, obs, POL_PRIOR).logev;
}

// aprendizado entre partidas: soma a evidência de cada estilo (com esquecimento lento,
// caso o site troque de robô) e devolve a chance inicial de cada estilo para a próxima partida
function styleUpdate(state, logev) {
  const ev = state && state.ev ? state.ev : [0, 0, 0];
  if (!logev) return state || { ev, n: 0 };
  return { ev: ev.map((x, k) => Math.max(-60, Math.min(60, 0.95 * x + (logev[k] - logev[0])))), n: (state && state.n || 0) + 1 };
}
function stylePrior(state) {
  if (!state || !state.ev) return POL_PRIOR.slice();
  const w = POL_PRIOR.map((p, k) => p * Math.exp(state.ev[k] - Math.max(...state.ev)));
  const z = w.reduce((a, b) => a + b, 0);
  const q = w.map(x => Math.max(0.02, x / z)); const z2 = q.reduce((a, b) => a + b, 0);
  return q.map(x => x / z2);
}

// inp: {draw, my, unknown, oppCount, boneCount, L, R, events, obs, model}
function analyze(inp, opts) {
  opts = opts || {};
  const t0 = Date.now(), timeMs = opts.timeMs || 600, deadline = t0 + timeMs;
  DBL0 = opts.dbl0 != null ? opts.dbl0 : DBL0_DEFAULT;
  const rnd = rngFrom(opts.seed);
  const moves = genMoves(inp.my, inp.L, inp.R).filter(mv => !inp.only || (inp.only >>> (mv >> 1)) & 1);
  const res = { moves: [], samples: 0, exact: false, oppProb: new Array(28).fill(0), ms: 0, action: null };
  if (!moves.length) { res.action = inp.draw && inp.boneCount > 0 ? 'draw' : 'pass'; res.ms = Date.now() - t0; return res; }
  const U = ids(inp.unknown);
  let oc = Math.max(0, Math.min(inp.oppCount, U.length));
  const bc = inp.draw ? Math.max(0, Math.min(inp.boneCount, U.length - oc)) : 0;
  const perfect = U.length === oc; // adversário sem nenhuma pedra escondida em monte/dormindo
  const st = moves.map(mv => ({ mv, sum: 0, win: 0, lose: 0, tie: 0, n: 0 }));
  const maxS = perfect ? 1 : (opts.maxSamples || 600);
  let exactAll = true;
  // mundos: sorteia muitos (barato), pesa pelo estilo do adversário e reamostra pelos pesos;
  // mundo repetido não é recalculado (conta de novo o mesmo resultado)
  let pool = null, seq = null, cacheR = null;
  const obs = !perfect && !opts.noModel ? usableObs(inp) : [];
  if (obs.length) {
    pool = [];
    const PS = opts.pool || 2000;
    for (let i = 0; i < PS; i++) { const w = sampleWorld(U, oc, bc, inp.events || [], rnd); if (!w) break; let hm = 0; for (const t of w.hand) hm |= bit(t); w.hm = hm; pool.push(w); }
    if (pool.length) {
      const prior = inp.model && inp.model.length === POL ? inp.model : POL_PRIOR;
      const ww = weighWorlds(pool, obs, prior);
      if (opts.good) { // estilo "joga bem": pesa os mundos em que a jogada dele foi boa
        const gl = goodLik(pool, obs, t0 + timeMs * 0.35);
        if (gl) {
          if (gl.n < pool.length) for (let i = gl.n; i < pool.length; i++) ww.w[i] = 0;
          const p0 = ww.post[0];
          for (let i = 0; i < gl.n; i++) ww.w[i] = ww.w[i] * (1 - p0) + ww.w[i] * p0 * gl.f[i];
        }
      }
      res.style = ww.post; res.logev = ww.logev;
      let tot = 0; for (const x of ww.w) tot += x;
      seq = [];
      if (tot > 0) { // reamostragem sistemática
        const step = tot / maxS; let u = rnd() * step, acc = 0, i = 0;
        for (let k = 0; k < maxS; k++) { while (acc + ww.w[i] < u && i < pool.length - 1) { acc += ww.w[i]; i++; } seq.push(i); u += step; }
        shuffle(seq, rnd);
      } else for (let i = 0; i < pool.length; i++) seq.push(i);
      cacheR = new Map();
    } else pool = null;
  }
  // estilo do adversário para a busca: só quando há boa certeza de um estilo previsível
  let pw = null;
  if (!opts.noModel && !opts.noExploit) {
    let post = res.style;
    const ob = usableObs(inp);
    if (perfect && ob.length) { const lk = new Float64Array(POL), pr = inp.model && inp.model.length === POL ? inp.model : POL_PRIOR; polLik(ob, inp.unknown, lk); const z = pr.reduce((a, p, k) => a + p * lk[k], 0) || 1; post = pr.map((p, k) => p * lk[k] / z); res.style = post; }
    else if (!post && inp.model && inp.model.length === POL) post = inp.model;
    const thr = opts.exploitAt || 0.6;
    if (post && (post[1] > thr || post[2] > thr)) pw = post;
  }
  res.exploit = !!pw;
  while (res.samples < maxS) {
    let w, r, pi = -1;
    if (pool) { if (res.samples >= seq.length) break; pi = seq[res.samples]; w = pool[pi]; }
    else w = perfect ? { hand: U.slice(), bone: [] } : sampleWorld(U, oc, bc, inp.events || [], rnd);
    if (!w) break;
    let hm = 0; for (const t of w.hand) { hm |= bit(t); res.oppProb[t]++; }
    if (pi >= 0 && cacheR.has(pi)) r = cacheR.get(pi);
    else if (opts.rec && !inp.draw && !perfect) {
      const vv = recVals(inp, hm, moves, opts.rec, rnd, Date.now() + Math.max(15, (deadline - Date.now()) / 4));
      r = vv ? { order: moves, vals: vv, exact: true } : { order: moves, vals: null };
      if (pi >= 0 && r.vals) cacheR.set(pi, r);
    }
    else if (perfect) r = solvePerfect(inp, hm, moves, deadline, pw);
    else {
      const sv = new Solver(w.bone, inp.draw); sv.pw = pw; if (opts.oppEps) sv.eps = opts.oppEps;
      if (opts.hw != null) sv.hw = opts.hw; if (opts.hp != null) sv.hp = opts.hp;
      if (inp.draw && opts.chance && w.bone.length) { sv.chance = opts.chance; for (const t of w.bone) sv.bp0 |= bit(t); }
      sv.deadline = Date.now() + Math.max(8, Math.min(deadline - Date.now(), timeMs / (opts.div || 12)));
      r = sv.root(inp.my, hm, inp.L, inp.R, moves);
      if (pi >= 0 && r.vals) cacheR.set(pi, r);
    }
    if (!r.vals) { for (const t of w.hand) res.oppProb[t]--; break; }
    if (!r.exact) exactAll = false;
    r.vals.forEach((v, i) => { const s = st[moves.indexOf(r.order[i])]; s.sum += v; s.n++; if (v > 0) s.win++; else if (v < 0) s.lose++; else s.tie++; if (r.bound && i > 0) s.bound = true; });
    res.samples++;
    if (Date.now() > deadline && res.samples >= 6) break;
  }
  res.exact = perfect && exactAll;
  if (res.samples) for (let t = 0; t < 28; t++) res.oppProb[t] /= res.samples;
  res.moves = st.map(s => ({ mv: s.mv, tile: s.mv >> 1, side: s.mv & 1, bound: !!s.bound, mean: s.n ? s.sum / s.n : 0, win: s.n ? s.win / s.n : 0, lose: s.n ? s.lose / s.n : 0, n: s.n }))
    .sort(opts.byWin ? (a, b) => (b.win - b.lose) - (a.win - a.lose) || b.mean - a.mean || PIPS[b.tile] - PIPS[a.tile]
                     : (a, b) => b.mean - a.mean || b.win - a.win || PIPS[b.tile] - PIPS[a.tile]);
  // modo armadilha: mão perdida (ou empatada) com cálculo exato → entre as jogadas de melhor resultado,
  // escolhe a que deixa mais respostas erradas para ele (respostas que dão vitória/empate para mim)
  if (perfect && res.exact && !opts.noTrap && res.moves.length > 1 && res.moves[0].mean <= 0) {
    const dl = Date.now() + (opts.trapMs || Math.max(600, timeMs));
    const tr = trapSearch(inp, inp.unknown, res.moves, dl, opts.trapEps || 0.05) || trapRank(inp, inp.unknown, res.moves, dl);
    if (tr) res.trap = tr;
  }
  res.ms = Date.now() - t0;
  return res;
}
// ---------- resposta dele sem ver minhas pedras (7 sem puxar) ----------
// valor exato (pontos) para quem joga h0, sem monte
function valueOf(sv, h0, h1, L, R, ps) {
  const mv = genMoves(h0, L, R);
  if (!mv.length) {
    if (ps) return sv.blocked(h0, h1);
    return -valueOf(sv, h1, h0, L, R, 1);
  }
  const r = sv.root(h0, h1, L, R, mv, true);
  if (!r.vals) return null;
  return Math.max(...r.vals);
}
function sampleHand(pool, n, rnd) { const a = shuffle(ids(pool), rnd); let m = 0; for (let i = 0; i < n; i++) m |= bit(a[i]); return m; }
// vals de cada lance meu neste mundo, com ele escolhendo a resposta por sorteio das MINHAS pedras (K mãos)
function recVals(inp, hm, moves, K, rnd, deadline) {
  const sv = new Solver([], false, false); sv.deadline = deadline;
  const out = [];
  for (const m of moves) {
    const t = m >> 1, myH = inp.my & ~bit(t);
    if (!myH) { out.push(sv.won(pipsOf(hm))); continue; }
    const en = applyEnds(inp.L, inp.R, m);
    const rep = genMoves(hm, en[0], en[1]);
    if (rep.length <= 1) { const v = valueOf(sv, hm, myH, en[0], en[1], 0); if (v == null) return null; out.push(-v); continue; }
    // o que ele não vê: minhas pedras + as que dormem
    const hidden = (inp.unknown & ~hm) | myH, n = pc(myH);
    const hands = []; for (let k = 0; k < K; k++) hands.push(sampleHand(hidden, n, rnd));
    let bestR = null, bestS = -INF, myVal = null;
    const real = [];
    for (const r of rep) {
      const nh = hm & ~bit(r >> 1), e2 = applyEnds(en[0], en[1], r);
      let sc = 0;
      for (const h of hands) {
        let v;
        if (!nh) v = sv.won(pipsOf(h)); else { v = valueOf(sv, h, nh, e2[0], e2[1], 0); if (v == null) return null; v = -v; }
        sc += v; // do ponto de vista dele
      }
      sc += 0.001 * PIPS[r >> 1];
      let rv;
      if (!nh) rv = -sv.won(pipsOf(myH)); else { rv = valueOf(sv, myH, nh, e2[0], e2[1], 0); if (rv == null) return null; }
      real.push(rv);
      if (sc > bestS) { bestS = sc; bestR = real.length - 1; }
    }
    out.push(real[bestR]);
  }
  return out;
}
function signOf(v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
// resultado exato (ganhar 1 / empatar 0 / perder -1) para quem joga com h0
function exactSign(h0, h1, L, R, deadline, ps) {
  const mv = genMoves(h0, L, R);
  if (!mv.length) {
    if (ps) { const a = pipsOf(h0), b = pipsOf(h1); return a < b ? 1 : a > b ? -1 : 0; }
    const v = exactSign(h1, h0, L, R, deadline, 1); return v == null ? null : -v;
  }
  const c = new Solver([], false, true); c.deadline = deadline;
  const r = c.root(h0, h1, L, R, mv, false);
  if (!r.vals || !r.exact) return null;
  return signOf(Math.max(...r.vals));
}
// armadilha olhando a partida inteira: chance de virar o resultado se ele errar em qualquer vez dele
function trapSearch(inp, hm, moves, deadline, eps) {
  const bestS = signOf(moves[0].mean);
  const cand = moves.filter(m => signOf(m.mean) === bestS);
  if (cand.length < 2) return null;
  const sv = new Solver([], false, true); sv.eps = eps; sv.deadline = deadline;
  const r = sv.root(inp.my, hm, inp.L, inp.R, cand.map(m => m.mv), false);
  if (!r.vals || !r.exact) return null;
  const ev = new Map(r.order.map((m, i) => [m, r.vals[i]]));
  const ord = cand.slice().sort((a, b) => ev.get(b.mv) - ev.get(a.mv) || b.mean - a.mean);
  const base = WIN * bestS; // valor sem erro dele
  const gain = (ev.get(ord[0].mv) - base) / (2 * WIN); // ~ chance a mais de virar o resultado
  if (gain <= 0.001) return null;
  ord.forEach(m => m.trapEv = ev.get(m.mv));
  const rest = moves.filter(m => !cand.includes(m));
  moves.splice(0, moves.length, ...ord, ...rest);
  return { chance: Math.min(1, Math.max(0, (ev.get(ord[0].mv) + WIN) / (2 * WIN))), full: true };
}
function trapRank(inp, hm, moves, deadline) {
  const bestS = signOf(moves[0].mean);
  const cand = moves.filter(m => signOf(m.mean) === bestS);
  if (cand.length < 2 && bestS === 0) return null;
  for (const m of cand) {
    const t = m.tile, nh = inp.my & ~bit(t), en = applyEnds(inp.L, inp.R, m.mv);
    const rep = genMoves(hm, en[0], en[1]);
    let good = 0, n = 0;
    if (!rep.length) { m.trap = { good: 0, n: 0 }; continue; } // ele passa: sem chance de erro agora
    for (const r of rep) {
      const ht = hm & ~bit(r >> 1); let v;
      if (!ht) v = -1; // ele bate
      else { const e2 = applyEnds(en[0], en[1], r); v = exactSign(nh, ht, e2[0], e2[1], deadline, 0); }
      if (v == null) return null; // sem tempo: fica com a escolha normal
      n++; if (v > bestS) good++;
    }
    m.trap = { good, n };
  }
  const sc = m => m.trap && m.trap.n ? m.trap.good / m.trap.n : 0;
  const ord = cand.slice().sort((a, b) => sc(b) - sc(a) || (b.trap ? b.trap.good : 0) - (a.trap ? a.trap.good : 0) || b.mean - a.mean);
  if (sc(ord[0]) === 0) return null; // nenhuma armadilha: fica com a escolha normal (perder por menos)
  const rest = moves.filter(m => !cand.includes(m));
  moves.splice(0, moves.length, ...ord, ...rest);
  return { good: ord[0].trap.good, n: ord[0].trap.n };
}

// ---------- partida (o que o app sabe) ----------
// Regra de saída "maior carroça": quem tem a maior carroça começa, jogando ela.
const DOUBLES = [0, 1, 2, 3, 4, 5, 6].map(n => ID[n][n]);
function maxDouble(m) { for (let n = 6; n >= 0; n--) if (m & bit(ID[n][n])) return n; return -1; }
function doublesAbove(n) { let m = 0; for (let k = n + 1; k <= 6; k++) m |= bit(ID[k][k]); return m; }
// pedras com que cada um pode sair (mesa vazia)
function openingMask(g, who) {
  if (!g.startDouble || g.L >= 0) return ALL;
  const md = maxDouble(g.my);
  if (who === 'me') return md >= 0 ? bit(ID[md][md]) : ALL;
  return md >= 0 ? doublesAbove(md) : ALL; // ele só sai antes de mim se tiver carroça maior
}
function newGame(mode, startDouble) {
  const M = MODES[mode];
  return { v: 1, mode, startDouble: !!startDouble, phase: 'setup', my: 0, myInit: 0, table: 0, chain: [], L: -1, R: -1,
    oppCount: M.hand, boneCount: M.draw ? 28 - 2 * M.hand : 0, turn: null, starter: null,
    passes: 0, events: [], pend: -1, log: [], result: null, started: Date.now() };
}
const clone = g => JSON.parse(JSON.stringify(g));
const unknownOf = g => ALL & ~g.my & ~g.table;
function canPlay(g, h) { return genMoves(h, g.L, g.R).length > 0; }
// opções de encaixe: [{side, ends}] sem repetir resultado
function sideOptions(g, t) {
  if (g.L < 0) return [{ side: 1, ends: [TILES[t][0], TILES[t][1]] }];
  const o = [];
  if (has(t, g.L)) o.push({ side: 0, ends: applyEnds(g.L, g.R, t * 2) });
  if (has(t, g.R) && !(g.L === g.R && o.length)) o.push({ side: 1, ends: applyEnds(g.L, g.R, t * 2 + 1) });
  if (o.length === 2 && o[0].ends[0] === o[1].ends[1] && o[0].ends[1] === o[1].ends[0]) o.pop();
  return o;
}
function checkEnd(g) {
  if (!g.my) g.result = { winner: 'me', how: 'bateu', pts: g.mode === 's14' ? pipsOf(unknownOf(g)) : null };
  else if (g.oppCount <= 0) g.result = { winner: 'opp', how: 'bateu', pts: pipsOf(g.my) };
  if (g.result) { g.phase = 'over'; g.turn = null; }
}
function blockedEnd(g) {
  const mine = pipsOf(g.my);
  const U = unknownOf(g);
  const known = g.boneCount === 0 && pc(U) === g.oppCount; // sabemos as pedras dele
  const his = known ? pipsOf(U) : null;
  g.result = { winner: his == null ? '?' : mine < his ? 'me' : mine > his ? 'opp' : 'tie', how: 'trancado', mine, his };
  g.phase = 'over'; g.turn = null;
}
// Cada ação devolve {ok:true} ou {err:'mensagem'} ou {need:'side', options}
const A = {
  addMine(g, t) {
    const M = MODES[g.mode];
    if (g.phase !== 'setup') return { err: 'A partida já começou' };
    if (g.my & bit(t)) return { ok: true, dup: true };
    if (pc(g.my) >= M.hand) return { err: 'Você já tem ' + M.hand + ' pedras' };
    g.my |= bit(t); return { ok: true };
  },
  removeMine(g, t) { if (g.phase !== 'setup') return { err: 'A partida já começou' }; g.my &= ~bit(t); return { ok: true }; },
  clearMine(g) { if (g.phase !== 'setup') return { err: 'A partida já começou' }; g.my = 0; return { ok: true }; },
  start(g, who) {
    const M = MODES[g.mode];
    if (g.phase !== 'setup') return { err: 'A partida já começou' };
    if (pc(g.my) !== M.hand) return { err: 'Faltam ' + (M.hand - pc(g.my)) + ' pedras suas' };
    g.phase = 'play'; g.turn = who; g.starter = who; g.myInit = g.my;
    g.log.push({ k: 'start', who }); return { ok: true };
  },
  play(g, who, t, side, extra) {
    if (g.phase !== 'play') return { err: g.phase === 'setup' ? 'Diga primeiro suas pedras e quem começa' : 'A partida acabou' };
    if (who === 'me') {
      if (g.turn !== 'me') return { err: 'É a vez do adversário' };
      if (!(g.my & bit(t))) return { err: 'Você não tem a ' + name(t) };
    } else {
      if (g.turn !== 'opp') {
        if (g.my & bit(t)) return { err: 'É a sua vez: jogue a ' + name(t) + ' tocando nela' };
        return { err: 'É a sua vez. Diga ou toque a pedra que você jogou' };
      }
      if (g.my & bit(t)) return { err: 'A ' + name(t) + ' é sua' };
      if (g.table & bit(t)) return { err: 'A ' + name(t) + ' já está na mesa' };
      if (g.oppCount <= 0) return { err: 'O adversário não tem pedras' };
    }
    if (!fits(t, g.L, g.R)) return { err: 'A ' + name(t) + ' não encaixa (pontas ' + g.L + ' e ' + g.R + ')' };
    if (g.L < 0 && !(openingMask(g, who) & bit(t))) {
      const md = maxDouble(g.my);
      return { err: who === 'me' ? 'Pela regra, você sai com a sua maior carroça (' + md + '-' + md + ')' : 'Pela regra, ele sai com uma carroça maior que a sua ' + md + '-' + md };
    }
    const opening = g.L < 0;
    const opts = sideOptions(g, t);
    let o = opts[0];
    if (opts.length > 1) {
      o = side == null ? null : opts.find(x => x.side === side);
      if (!o) return { need: 'side', options: opts, t };
    }
    // corrente da mesa (esquerda -> direita)
    const [a, b] = TILES[t];
    if (g.L < 0) g.chain.push([a, b]);
    else if (o.side === 0) g.chain.unshift(a === g.L ? [b, a] : [a, b]);
    else g.chain.push(a === g.R ? [a, b] : [b, a]);
    [g.L, g.R] = o.ends;
    g.table |= bit(t);
    if (who === 'me') g.my &= ~bit(t);
    else {
      g.oppCount--;
      if (g.pend >= 0) { // a última comprada foi jogada
        const ev = g.events[g.pend]; ev.d = 0;
        for (let k = 0; k < g.pend; k++) g.events[k].d = Math.max(0, g.events[k].d - 1);
        g.pend = -1;
      }
    }
    g.passes = 0;
    // saiu com a maior carroça d: o outro não tinha carroça maior (o adversário, até comprar)
    if (opening && g.startDouble) {
      const dm = isDouble(t) ? doublesAbove(TILES[t][0]) : DOUBLES.reduce((m, x) => m | bit(x), 0); // saiu sem carroça: ninguém tinha
      if (dm) g.events.push({ m: dm, d: 0 });
    }
    g.log.push(Object.assign({ k: 'play', who, t, side: o.side, L: g.L, R: g.R }, extra || {}));
    g.turn = who === 'me' ? 'opp' : 'me';
    checkEnd(g);
    return { ok: true };
  },
  draw(g, who, arg) { // me: arg = pedra comprada; opp: arg = quantidade
    if (g.phase !== 'play') return { err: 'A partida não está em andamento' };
    if (!MODES[g.mode].draw) return { err: 'Neste jogo não se compra' };
    if (who === 'me') {
      const t = arg;
      if (g.turn !== 'me') return { err: 'É a vez do adversário' };
      if (g.boneCount <= 0) return { err: 'O monte acabou' };
      if (g.my & bit(t)) return { err: 'A ' + name(t) + ' já é sua' };
      if (g.table & bit(t)) return { err: 'A ' + name(t) + ' já está na mesa' };
      if (canPlay(g, g.my)) return { err: 'Você tem pedra para jogar, não precisa comprar' };
      g.my |= bit(t); g.boneCount--;
      g.log.push({ k: 'draw', who, t }); return { ok: true };
    }
    if (g.turn !== 'opp') return { err: 'É a sua vez' };
    if (g.boneCount <= 0) return { err: 'O monte acabou' };
    const k = Math.max(1, Math.min(arg || 1, g.boneCount));
    g.boneCount -= k; g.oppCount += k;
    const m = g.L < 0 ? 0 : (NUM[g.L] | NUM[g.R]);
    if (g.pend >= 0 && g.events[g.pend]) { // continua a mesma compra
      g.events[g.pend].d += k;
      for (let i = 0; i < g.pend; i++) g.events[i].d += k;
    } else if (m) {
      for (const ev of g.events) ev.d += k;
      g.events.push({ m, d: k }); g.pend = g.events.length - 1;
    }
    g.log.push({ k: 'draw', who, n: k }); return { ok: true };
  },
  pass(g, who) {
    if (g.phase !== 'play') return { err: 'A partida não está em andamento' };
    if (g.turn !== who) return { err: who === 'me' ? 'É a vez do adversário' : 'É a sua vez' };
    if (who === 'me') {
      if (canPlay(g, g.my)) return { err: 'Você tem pedra para jogar' };
      if (MODES[g.mode].draw && g.boneCount > 0) return { err: 'Ainda tem monte: compre (diga "comprei" e a pedra)' };
    } else if (g.L >= 0) {
      if (g.pend >= 0) { g.events[g.pend].d = 0; g.pend = -1; }
      else g.events.push({ m: NUM[g.L] | NUM[g.R], d: 0 });
    }
    g.passes++;
    g.log.push({ k: 'pass', who, L: g.L, R: g.R });
    g.turn = who === 'me' ? 'opp' : 'me';
    if (g.passes >= 2) blockedEnd(g);
    return { ok: true };
  },
};
function engineInput(g) {
  const only = g.L < 0 ? openingMask(g, 'me') : ALL;
  // escolhas do adversário desde a última compra dele (antes disso não sabemos a mão)
  let obs = [], L = -1, R = -1;
  for (const e of g.log) {
    if (e.k === 'play') { if (e.who === 'opp') obs.push({ t: e.t, L, R, after: 0, li: g.log.indexOf(e) }); L = e.L; R = e.R; }
    else if (e.k === 'draw' && e.who === 'opp') obs = [];
  }
  for (const o of obs) { // minha mão quando ele escolheu: a de agora + o que joguei depois − o que comprei depois
    let m = g.my;
    for (let i = o.li + 1; i < g.log.length; i++) { const e = g.log[i]; if (e.who !== 'me') continue; if (e.k === 'play') m |= bit(e.t); else if (e.k === 'draw' && e.t != null) m &= ~bit(e.t); }
    o.myAt = m; delete o.li;
  }
  for (let i = obs.length - 2, acc = 0; i >= 0; i--) { acc |= bit(obs[i + 1].t); obs[i].after = acc; }
  return { draw: MODES[g.mode].draw, my: g.my, unknown: unknownOf(g), oppCount: g.oppCount, boneCount: g.boneCount, L: g.L, R: g.R, events: g.events.map(e => ({ m: e.m, d: e.d })), only: only === ALL ? 0 : only, obs };
}
// números que o adversário com certeza não tem agora (restrições sem pedras compradas depois)
function voids(g) { const s = new Set(); for (const e of g.events) if (e.d === 0) for (let n = 0; n < 7; n++) if ((e.m & NUM[n]) === NUM[n]) s.add(n); return [...s].sort(); }

// ---------- fala ----------
function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)\s*[x×:\/\-–.]\s*(?=\d)/g, '$1 ').replace(/[^a-z0-9]+/g, ' ').trim();
}
const W = { zero: 0, branco: 0, branca: 0, brancos: 0, brancas: 0, branquinha: 0, branquinho: 0, nada: 0, vazio: 0, vazia: 0,
  um: 1, uma: 1, as: 1, az: 1, dois: 2, duas: 2, duque: 2, doiz: 2, tres: 3, terno: 3, treis: 3, quatro: 4, quadra: 4,
  cinco: 5, quina: 5, sinco: 5, seis: 6, sena: 6, meia: 6, ceis: 6, sei: 6 };
const TEEN = { dez: [1, 0], onze: [1, 1], doze: [1, 2], treze: [1, 3], quatorze: [1, 4], catorze: [1, 4], quinze: [1, 5], dezesseis: [1, 6], dezasseis: [1, 6] };
const TENS = { vinte: 2, trinta: 3, quarenta: 4, cinquenta: 5, cincoenta: 5, sessenta: 6 };
const DBL = new Set(['carroca', 'carrocao', 'carrossa', 'bucha', 'buxa', 'dobre', 'duplo', 'dupla', 'dobrada', 'dobrado']);
const SIDEPRE = new Set(['no', 'na', 'ponta', 'lado', 'pelo', 'pela', 'encosta', 'encostou']);
const LEFT = new Set(['esquerda', 'esquerdo', 'esquerdinha']), RIGHT = new Set(['direita', 'direito', 'direitinha']);
const KW = {
  draw: ['comprou', 'comprei', 'compra', 'compro', 'comprar', 'comprando', 'puxou', 'puxei', 'puxa', 'puxo', 'puxar', 'pescou', 'pesquei', 'cavou', 'cavei'],
  pass: ['passou', 'passei', 'passa', 'passo', 'passar', 'passe', 'tocou', 'toquei', 'toca', 'toco', 'tocar'],
  undo: ['desfazer', 'desfaz', 'desfaca', 'voltar', 'volta', 'errei', 'cancela', 'cancelar', 'corrigir'],
  clear: ['limpar', 'limpa', 'zerar'],
  remove: ['tira', 'tirar', 'remove', 'remover', 'retira', 'retirar'],
  start: ['comeco', 'comeca', 'comecar', 'saio', 'inicio', 'inicia', 'primeiro', 'primeira'],
};
const MEW = new Set(['eu', 'joguei', 'comprei', 'passei', 'puxei', 'toquei', 'pesquei', 'cavei', 'minha', 'minhas', 'meu', 'saio', 'comeco']);
const OPW = new Set(['ele', 'ela', 'adversario', 'adversaria', 'oponente', 'jogou', 'comprou', 'passou', 'puxou', 'tocou', 'pescou', 'cavou', 'saiu', 'dele', 'dela', 'comeca']);
const CNTW = new Set(['pedra', 'pedras', 'vez', 'vezes']);
function numAt(tk, i) { // -> {nums, used} ou null
  const w = tk[i];
  if (/^\d+$/.test(w)) {
    if (w.length === 1) return +w <= 6 ? { nums: [+w], used: 1 } : null;
    if (w.length === 2 && +w[0] <= 6 && +w[1] <= 6) return { nums: [+w[0], +w[1]], used: 1, pair: true };
    return null;
  }
  if (w in TEEN) return { nums: TEEN[w].slice(), used: 1, pair: true };
  if (w in TENS) {
    if (tk[i + 1] === 'e' && tk[i + 2] in W && W[tk[i + 2]] <= 6) return { nums: [TENS[w], W[tk[i + 2]]], used: 3, pair: true };
    return { nums: [TENS[w], 0], used: 1, pair: true };
  }
  if (w in W) {
    if (w === 'as' || w === 'az') { const p = tk[i - 1], n = tk[i + 1]; const isN = x => x != null && (x in W || /^\d$/.test(x)); if (!(isN(p) || isN(n) || p === 'e' || n === 'e' || DBL.has(p) || p === 'de')) return null; }
    if (w === 'sei' && !(tk[i - 1] === 'e' || tk[i + 1] === 'e')) return null;
    if (w === 'um' || w === 'uma') { const n = tk[i + 1], p = tk[i - 1]; if (!(p === 'e' || (p != null && (p in W || /^\d$/.test(p)))) && n && !(n in W) && !/^\d/.test(n) && n !== 'e' && !CNTW.has(n) && !SIDEPRE.has(n)) return null; }
    return { nums: [W[w]], used: 1 };
  }
  return null;
}
function parseSpeech(text) {
  const tk = norm(text).split(' ').filter(Boolean);
  const r = { text, tiles: [], nums: [], count: null, who: null, side: null, sideNum: null, draw: false, pass: false, undo: false, clear: false, remove: false, start: false, newgame: false, incomplete: false };
  const stream = []; // {n, afterDraw, cnt}
  let sideMode = false, dblMode = false, drawSeen = false;
  for (let i = 0; i < tk.length; i++) {
    const w = tk[i];
    if (MEW.has(w) && !r.who) r.who = 'me';
    if (OPW.has(w) && !r.who) r.who = 'opp';
    if (KW.draw.includes(w)) { r.draw = true; drawSeen = true; if (/ei$/.test(w)) r.who = r.who || 'me'; continue; }
    if (KW.pass.includes(w)) { r.pass = true; continue; }
    if (KW.undo.includes(w)) { r.undo = true; continue; }
    if (KW.clear.includes(w)) { r.clear = true; continue; }
    if (KW.remove.includes(w)) { r.remove = true; continue; }
    if (KW.start.includes(w)) { r.start = true; continue; }
    if ((w === 'nova' || w === 'novo') && /^(partida|jogo|rodada|mao)$/.test(tk[i + 1] || '')) { r.newgame = true; i++; continue; }
    if (LEFT.has(w)) { r.side = 0; continue; }
    if (RIGHT.has(w)) { r.side = 1; continue; }
    if (DBL.has(w)) { dblMode = true; continue; }
    if (SIDEPRE.has(w)) { sideMode = true; continue; }
    const nm = numAt(tk, i);
    if (nm) {
      i += nm.used - 1;
      if (dblMode) { const n = nm.nums[0]; stream.push({ n, pair: true }, { n, pair: true }); dblMode = false; continue; }
      if (sideMode && !nm.pair) { r.sideNum = nm.nums[0]; sideMode = false; continue; }
      sideMode = false;
      const cnt = !nm.pair && CNTW.has(tk[i + 1] || '');
      for (const n of nm.nums) stream.push({ n, afterDraw: drawSeen, cnt, pair: !!nm.pair });
      continue;
    }
    if (w !== 'e' && w !== 'de' && w !== 'do' && w !== 'da' && w !== 'com' && w !== 'por' && w !== 'x' && w !== 'a' && w !== 'o') sideMode = sideMode && (w === 'em' || w === 'cima');
  }
  // quantidade comprada
  const ci = stream.findIndex(s => s.cnt);
  if (ci >= 0) { r.count = stream[ci].n; stream.splice(ci, 1); }
  else if (r.draw && r.who !== 'me') {
    const after = stream.filter(s => s.afterDraw);
    if (after.length % 2 === 1 && !after[0].pair) { r.count = after[0].n; stream.splice(stream.indexOf(after[0]), 1); }
  }
  for (const s of stream) r.nums.push(s.n);
  for (let i = 0; i + 1 < r.nums.length; i += 2) r.tiles.push(ID[r.nums[i]][r.nums[i + 1]]);
  if (r.nums.length % 2) r.incomplete = true;
  return r;
}

G.Domino = { TILES, ID, PIPS, NUM, ALL, MODES, pc, ids, pipsOf, other, has, fits, isDouble, name, genMoves, applyEnds,
  Solver, sampleWorld, analyze, styleEvidence, styleUpdate, stylePrior, POL_PRIOR, newGame, maxDouble, doublesAbove, openingMask, clone, unknownOf, canPlay, sideOptions, A, engineInput, voids, parseSpeech, norm };
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
if (typeof module !== 'undefined') module.exports = (typeof self !== 'undefined' ? self : globalThis).Domino;
