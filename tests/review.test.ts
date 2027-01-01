import assert from "node:assert/strict";
import test from "node:test";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { basic, example } from "../src/domain/base";
import type { Game } from "../src/domain/game";
import {
  accuracy, critical, decide, decidePosition, expectation, formatScore, sanLine,
  type Line, type Score,
} from "../src/domain/review";

function line(score: Score, pv: string[], depth = 12): Line {
  return { score, pv, depth, nodes: 12000 };
}

function gameWithMoves(fen: string, uci: string[]): Game {
  const board = new Chess(fen);
  return {
    ...example,
    initialFen: fen,
    moves: uci.map((move) => {
      const played = board.move(move);
      return { uci: played.lan, san: played.san, fen: played.after };
    }),
  };
}

test("avaliações em peões são simétricas e mates têm vencedor explícito", () => {
  for (const cp of [-3000, -250, 0, 250, 3000]) {
    const white = expectation({ cp }, "w");
    const black = expectation({ cp }, "b");
    assert.ok(Math.abs(white + black - 1) < 1e-12);
    assert.ok(white >= 0 && white <= 1);
  }
  assert.ok(expectation({ cp: 300 }, "w") > expectation({ cp: 200 }, "w"));
  assert.equal(expectation({ mate: 3 }, "w"), 1);
  assert.equal(expectation({ mate: 3 }, "b"), 0);
  assert.equal(expectation({ mate: -3 }, "w"), 0);
  assert.equal(expectation({ mate: -3 }, "b"), 1);
  assert.equal(expectation({ mate: 0 }, "b"), 0.5);
  assert.equal(formatScore({ cp: 75 }), "+0,75");
  assert.equal(formatScore({ cp: -125 }), "−1,25");
  assert.match(formatScore({ mate: -2 }), /Mate em 2 para as pretas/);
});

test("a comparação usa o turno do FEN quando o primeiro lance é das pretas", () => {
  const chess = new Chess();
  chess.move("e4");
  const game = gameWithMoves(chess.fen(), ["e7e5"]);
  const best = line({ cp: -160 }, ["c7c5"]);
  const played = line({ cp: 60 }, ["e7e5"]);
  const decision = decide(game, 1, [best], played);

  assert.equal(decision.side, "b");
  assert.equal(decision.reliable, true);
  assert.equal(decision.phase, "Abertura");
  assert.equal(decision.category, "Erro");
  assert.ok(decision.loss > 0.20 && decision.loss < 0.22);
  assert.deepEqual(decide(game, 1, [best], played), decision);
  const variation = decidePosition(chess.fen(), 2, "c7c5", [best], best);
  assert.equal(variation.side, "b");
  assert.equal(variation.category, "Melhor lance");
  assert.throws(() => decidePosition(chess.fen(), 2, "c7c5", [best], played));
});

test("inconsistência ou diferença de profundidade exclui a decisão da precisão", () => {
  const game = gameWithMoves(DEFAULT_POSITION, ["h2h3"]);
  const best = line({ cp: 50 }, ["g1f3"]);
  for (const played of [
    line({ cp: -260 }, ["h2h3"], 4),
    line({ cp: -260 }, ["h2h3"], 7),
    line({ cp: 400 }, ["h2h3"]),
    line({ mate: 0 }, ["h2h3"]),
  ]) {
    const decision = decide(game, 1, [best], played);
    assert.equal(decision.reliable, false);
    assert.equal(decision.category, "Análise inconclusiva");
    assert.equal(accuracy([decision]), null);
    assert.deepEqual(critical([decision]), []);
  }
});

test("um xeque-mate em 1 confirmado no tabuleiro pode ser detectado já na primeira profundidade", () => {
  const game = gameWithMoves(basic.fen, ["a1a7"]);
  const best = line({ mate: 1 }, [basic.solution], 1);
  const played = line({ cp: 0 }, ["a1a7"], 2);
  const decision = decide(game, 1, [best], played);

  assert.equal(decision.reliable, true);
  assert.equal(decision.loss, 0.5);
  assert.equal(decision.category, "Erro crítico");
  assert.equal(decision.theme, "Tática");
  assert.match(decision.explanation, /Ra8# dá xeque-mate/);
  assert.deepEqual(critical([decision]), [decision]);
});

test("jogadas forçadas ficam fora da amostra de precisão", () => {
  const fen = "k7/8/2K5/8/8/8/8/R7 b - - 0 1";
  const game = gameWithMoves(fen, ["a8b8"]);
  const only = line({ cp: 510 }, ["a8b8"]);
  const decision = decide(game, 1, [only], only);

  assert.equal(decision.forced, true);
  assert.equal(decision.category, "Lance forçado");
  assert.equal(accuracy([decision]), null);
});

test("explicação compara o saldo material no mesmo horizonte das duas variantes", () => {
  const fen = "6k1/8/8/3q4/8/8/8/3R2K1 w - - 0 1";
  const game = gameWithMoves(fen, ["g1h2"]);
  const best = line({ cp: 600 }, ["d1d5", "g8g7"]);
  const played = line({ cp: -900 }, ["g1h2", "d5d1"]);
  const decision = decide(game, 1, [best], played);

  assert.equal(decision.theme, "Tática");
  assert.match(decision.explanation, /Rxd5 captura dama em d5/);
  assert.match(decision.explanation, /saldo de material 14 pontos maior/);
});

test("só variantes legais e distintas entram na decisão", () => {
  const game = gameWithMoves(DEFAULT_POSITION, ["h2h3"]);
  const best = line({ cp: 60 }, ["g1f3"]);
  const played = line({ cp: 12 }, ["h2h3"]);
  const second = line({ cp: 40 }, ["d2d4", "d7d5"]);
  const illegalSuffix = line({ cp: 10 }, ["e2e4", "e2e4"]);
  const duplicate = line({ cp: 30 }, ["d2d4", "e7e5"]);
  assert.deepEqual(decide(game, 1, [best, second, illegalSuffix, duplicate], played).alternatives, [second]);
  assert.deepEqual(sanLine(game.initialFen, illegalSuffix.pv), []);
  assert.throws(() => decide(game, 1, [best], second), /lance jogado/);
  assert.throws(() => decide(game, 0, [best], played), /fora da partida/);
});

test("SAN preserva roque, en passant e subpromoção", () => {
  assert.deepEqual(
    sanLine("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", ["e1g1", "e8c8"]),
    ["O-O", "O-O-O"],
  );
  const ep = new Chess();
  for (const move of ["e4", "a6", "e5", "d5"]) ep.move(move);
  assert.deepEqual(sanLine(ep.fen(), ["e5d6"]), ["exd6"]);
  assert.deepEqual(sanLine("7k/P7/8/8/8/8/8/7K w - - 0 1", ["a7a8n"]), ["a8=N"]);
  assert.deepEqual(sanLine("7k/P7/8/8/8/8/8/7K w - - 0 1", ["a7a8"]), []);
});

test("destaques removem redundância e precisão considera somente a amostra elegível", () => {
  const game = gameWithMoves(DEFAULT_POSITION, ["h2h3"]);
  const best = line({ cp: 320 }, ["g1f3"]);
  const played = line({ cp: -600 }, ["h2h3"]);
  const review = decide(game, 1, [best], played);
  const candidates = [
    { ...review, ply: 3, loss: 0.31 },
    { ...review, ply: 5, loss: 0.45 },
    { ...review, ply: 9, loss: 0.23 },
    { ...review, ply: 14, loss: 0.95, reliable: false },
    { ...review, ply: 17, loss: 0, forced: true },
  ];
  assert.deepEqual(critical(candidates).map(({ ply }) => ply), [5, 9]);
  const expected = 100 * (1 - (0.31 + 0.45 + 0.23) / 3);
  assert.ok(Math.abs(accuracy(candidates)! - expected) < 1e-12);
});

test('mate imediato contra quem jogou exige resposta legal terminando em mate',()=>{
 const g=gameWithMoves(DEFAULT_POSITION,['f2f3','e7e5','g2g4','d8h4'])
 const best=line({cp:-40},['e2e4'])
 assert.equal(decide(g,3,[best],line({mate:-1},['g2g4','d8h4'],100)).reliable,true)
 assert.equal(decide(g,3,[best],line({mate:-1},['g2g4','d8f6'],100)).reliable,false)
})
