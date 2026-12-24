/* Leitor de print: acha as pedras em pé (fundo claro, pontos escuros) numa imagem e conta os pontos.
   Roda no navegador, só com canvas (a imagem não sai do aparelho).
   readHand(imageData) → { tiles: [[cima, baixo], ...] na ordem da tela (linha a linha, da esquerda
   para a direita), boxes, warn }. Pega o grupo de pedras em pé MAIORES da imagem (a mão), ignorando a
   mesa (pedras menores/deitadas), o verso das pedras do adversário (escuro) e teclas quadradas. */
(function (G) {
'use strict';
function components(mask, W, H, x0, y0, x1, y1) {
  // componentes conexos (4 vizinhos) dentro do retângulo; devolve {n, minx, miny, maxx, maxy, touch}
  const lab = new Int32Array((x1 - x0) * (y1 - y0)).fill(-1), out = [], ww = x1 - x0;
  const st = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const li = (y - y0) * ww + (x - x0);
    if (!mask[y * W + x] || lab[li] >= 0) continue;
    const c = { n: 0, minx: x, miny: y, maxx: x, maxy: y, touch: false }, id = out.length; out.push(c);
    lab[li] = id; st.push(x, y);
    while (st.length) {
      const yy = st.pop(), xx = st.pop();
      c.n++; if (xx < c.minx) c.minx = xx; if (xx > c.maxx) c.maxx = xx; if (yy < c.miny) c.miny = yy; if (yy > c.maxy) c.maxy = yy;
      if (xx === x0 || yy === y0 || xx === x1 - 1 || yy === y1 - 1) c.touch = true;
      const nb = [xx - 1, yy, xx + 1, yy, xx, yy - 1, xx, yy + 1];
      for (let k = 0; k < 8; k += 2) {
        const nx = nb[k], ny = nb[k + 1];
        if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue;
        const nl = (ny - y0) * ww + (nx - x0);
        if (mask[ny * W + nx] && lab[nl] < 0) { lab[nl] = id; st.push(nx, ny); }
      }
    }
  }
  return out;
}
function readHand(img) {
  const { width: W, height: H, data } = img;
  const lum = new Uint8Array(W * H), face = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const l = (r * 299 + g * 587 + b * 114) / 1000; lum[i] = l;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    face[i] = l > 165 && mx - mn < 45 ? 1 : 0; // branco/cinza claro, sem cor
  }
  // pedras: blocos claros em pé (altura ~2x a largura), bem preenchidos
  let cand = components(face, W, H, 0, 0, W, H).filter(c => {
    const w = c.maxx - c.minx + 1, h = c.maxy - c.miny + 1;
    return w >= Math.max(12, W * 0.045) && h >= 24 && h > w * 1.4 && h < w * 2.7 && c.n / (w * h) > 0.6;
  });
  if (!cand.length) return { tiles: [], boxes: [], warn: 'Não achei pedras no print' };
  const hOf = c => c.maxy - c.miny + 1, wOf = c => c.maxx - c.minx + 1;
  const maxH = Math.max(...cand.map(hOf));
  cand = cand.filter(c => hOf(c) >= 0.78 * maxH);
  const medW = cand.map(wOf).sort((a, b) => a - b)[cand.length >> 1];
  cand = cand.filter(c => wOf(c) > 0.75 * medW && wOf(c) < 1.3 * medW);
  // ordem da tela: linhas (por altura) e, dentro da linha, da esquerda para a direita
  cand.sort((a, b) => a.miny - b.miny);
  const rows = [];
  for (const c of cand) { const r = rows.find(r => Math.abs(r.y - c.miny) < maxH * 0.5); if (r) r.items.push(c); else rows.push({ y: c.miny, items: [c] }); }
  const ordered = rows.flatMap(r => r.items.sort((a, b) => a.minx - b.minx));
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) dark[i] = lum[i] < 110 ? 1 : 0;
  const tiles = [], boxes = []; let warn = null;
  for (const c of ordered) {
    const w = wOf(c), h = hOf(c), half = h / 2, mx = Math.round(w * 0.06);
    const count = (ya, yb) => {
      const cs = components(dark, W, H, c.minx + mx, Math.round(ya), c.maxx + 1 - mx, Math.round(yb));
      const minA = w * w * 0.006, maxA = w * w * 0.09;
      return cs.filter(p => !p.touch && p.n >= minA && p.n <= maxA && (p.maxx - p.minx + 1) < w * 0.4 && (p.maxy - p.miny + 1) < w * 0.4).length;
    };
    let a = count(c.miny + h * 0.03, c.miny + half - h * 0.02), b = count(c.miny + half + h * 0.02, c.maxy + 1 - h * 0.03);
    if (a > 6 || b > 6) { warn = 'Alguma pedra ficou estranha: confira'; a = Math.min(6, a); b = Math.min(6, b); }
    tiles.push([a, b]); boxes.push([c.minx, c.miny, w, h]);
  }
  return { tiles, boxes, warn };
}
G.DominoReader = { readHand };
if (typeof module !== 'undefined') module.exports = G.DominoReader;
})(typeof self !== 'undefined' ? self : this);
