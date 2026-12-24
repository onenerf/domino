// Compara duas versões nas mesmas mãos: node tests/compare.js <modo> <robô> <partidas> <ms> <varA> <varB>
const { execFileSync } = require('child_process');
const [mode, bot, N, T, a, b] = process.argv.slice(2);
const run = v => { const f = `/tmp/cmp_${process.pid}_${v}.json`; const out = execFileSync(process.execPath, [__dirname + '/arena.js', mode, bot, N, T, v], { env: Object.assign({}, process.env, { DUMP: f }) }).toString().trim(); console.log(out); return JSON.parse(require('fs').readFileSync(f)); };
const A = run(a), B = run(b);
let d = 0, dd = 0; const n = A.length;
for (let i = 0; i < n; i++) { const x = (B[i] > 0) - (A[i] > 0); d += x; dd += x * x; }
const mean = d / n, se = Math.sqrt((dd / n - mean * mean) / n);
console.log(`→ ${b} − ${a}: ${(100 * mean).toFixed(1)} pontos de % (±${(100 * se).toFixed(1)}); mudou o resultado em ${A.filter((x, i) => (x > 0) !== (B[i] > 0)).length} de ${n} partidas`);
