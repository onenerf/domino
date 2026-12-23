# Dominó — melhor jogada por voz

App de dominó (duplo-6) para celular: **https://onenerf.github.io/domino/**

Tudo por toque: você toca nas suas pedras, e a cada jogada do adversário (ex.: um robô em outro app) toca na pedra dele —
o app só mostra as pedras que podem ter sido jogadas. A melhor pedra para você jogar fica **pulsando e com contorno dourado**.
A tela se ajusta ao espaço: funciona em tela dividida, mesmo bem pequena. Microfone opcional (segure 🎤 para falar).

- Jogos: **7 puxando** (monte de 14), **7 sem puxar** (14 dormem), **14 sem puxar** (sem monte), **3 puxando** (monte de 22).
  Cada jogo guarda a sua partida: dá para trocar de jogo e voltar depois.
- Voz (opcional, português do Brasil): “seis e seis, cinco e três…”, “eu começo” / “ele começa”, “cinco e dois”,
  “passou”, “comprou dois e jogou quatro e um”, “comprei seis e dois”, “desfazer”. Também entende
  “carroça de cinco”, “bucha de branco”, “53”, “sena e quina”, “meia” (= 6) e “no cinco” / “na esquerda” para escolher a ponta.
- Motor: sorteia centenas de mãos possíveis do adversário (respeitando os números em que ele passou ou comprou)
  e calcula cada uma até o fim da partida; no 14 sem puxar o app sabe as pedras dele e calcula exato.
- Memória: partidas, histórico e jogadas já calculadas ficam guardados no aparelho.

## Instalar no celular
- **Android (Chrome):** abra o endereço acima → menu ⋮ → “Instalar app”.
- **Samsung Internet:** menu ≡ → “Adicionar página a” → “Tela inicial”.
- **iPhone (Safari):** Compartilhar → “Adicionar à Tela de Início”.

## Código
`index.html` (app gerado, arquivo único) · `engine.js` (motor) · `src/index.src.html` (interface) · `tests/`.
Gerar: `node build.js`. Testes: `node tests/parse.js` · `node tests/rules.js` · `node tests/ui.js` (Playwright) ·
`node tests/selfplay.js 100 300` (motor contra jogador guloso).
