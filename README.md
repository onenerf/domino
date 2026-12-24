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
- Estilo do adversário: as mãos possíveis ganham peso pelo quanto explicam as escolhas dele, e o app aprende
  entre partidas se ele joga a pedra mais pesada, carroça primeiro ou sem padrão. Com um estilo previsível
  (acima de 60%), a busca conta com os erros dele; sem padrão, supõe que ele joga o melhor.
- Saída pela maior carroça (regra do site), com opção no menu.
- 📷 Ler print: na preparação, escolha um print com suas pedras em pé e o app marca todas, na ordem
  (leitura no próprio aparelho, `reader.js`; a imagem não é enviada a lugar nenhum).
- Memória: partidas, histórico e jogadas já calculadas ficam guardados no aparelho.

## Instalar no celular
- **Android (Chrome):** abra o endereço acima → menu ⋮ → “Instalar app”.
- **Samsung Internet:** menu ≡ → “Adicionar página a” → “Tela inicial”.
- **iPhone (Safari):** Compartilhar → “Adicionar à Tela de Início”.

## Código
`index.html` (app gerado, arquivo único) · `engine.js` (motor) · `src/index.src.html` (interface) · `tests/`.
Gerar: `node build.js`. Testes: `node tests/parse.js` · `node tests/rules.js` · `node tests/ui.js` (Playwright) ·
`node tests/selfplay.js 100 300` (motor contra jogador guloso) ·
`node tests/arena.js s7 pesada 400 100` (motor contra robôs de estilos diferentes, em 4 processos) ·
`node tests/reader.js` e `node tests/reader_synth.js` (leitor de print) · `node tests/compare.js s7 pesada 1200 100 base aprende` (duas versões nas mesmas mãos).
