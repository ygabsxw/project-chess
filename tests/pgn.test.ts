import assert from "node:assert/strict";
import { test } from "node:test";
import { exportAnnotatedPgn, MAX_PGN_BYTES, parsePgn, parsePgnBatch, PgnError } from "../src/domain/pgn";

test("reconstrói roque, relógios ausentes e anotações da linha principal", () => {
  const text = [
    '[White "Pessoa A"]',
    '[Black "Pessoa B"]',
    '[Result "1-0"]',
    '[UTCDate "2026.12.31"]',
    '[WhiteElo "1520?"]',
    "",
    "1. e4 {[%clk 0:04:59.25]} (1. d4 {[%clk 0:00:01]}) e5",
    "2. Nf3 Nc6 3. Bc4 Nf6 4. 0-0 {[%clk 0:00:00]} d6 1-0",
  ].join("\n");
  const game = parsePgn(text, "b");
  assert.equal(game.pgn, text);
  assert.equal(game.color, "b");
  assert.equal(game.playedOn, "2026-12-31");
  assert.equal(game.endedAt, null);
  assert.equal(game.whiteRating, 1520);
  assert.equal(game.ratingMoment, "unknown");
  assert.equal(game.moves[0].clockMs, 299250);
  assert.equal(game.moves[1].clockMs, undefined);
  assert.equal(game.moves[6].clockMs, 0);
  assert.equal(game.moves[6].uci, "e1g1");
  assert.equal(game.moves[6].san, "O-O");
});

test("mantém captura en passant, promoção e número do lance em FEN personalizado", () => {
  const ep = parsePgn("1. e4 a6 2. e5 d5 3. exd6 cxd6 1/2-1/2");
  assert.equal(ep.moves[4].uci, "e5d6");
  assert.match(ep.moves[4].fen, /^rnbqkbnr\/1pp1pppp\/p2P4\//u);
  const fen = "k7/8/8/8/8/8/7p/K7 b - - 0 36";
  const pgn = '[SetUp "1"]\n[FEN "' + fen + '"]\n[Result "0-1"]\n\n36... h1=R+ 0-1';
  const game = parsePgn(pgn);
  assert.equal(game.initialFen, fen);
  assert.equal(game.moves[0].uci, "h2h1r");
  const annotated = exportAnnotatedPgn(game, { 1: "Testar {a promoção}.\nOutra frase." });
  assert.match(annotated, /36\.\.\. h1=R\+ \{Testar a promoção\. Outra frase\.\}/u);
  assert.deepEqual(parsePgn(annotated).moves, game.moves);
  assert.equal(game.pgn, pgn);
});

test("preserva relógios por lance quando uma posição se repete", () => {
  const game = parsePgn("1. Nf3 {[%clk 0:03:01]} Nf6 2. Ng1 Ng8 3. Nf3 {[%clk 0:02:40]} Nf6 4. Ng1 Ng8 1/2-1/2");
  assert.equal(game.moves[0].clockMs, 181000);
  assert.equal(game.moves[4].clockMs, 160000);
});

test("bloqueia variantes, partidas ativas, SAN ilegal, FEN impraticável e resultado conflitante", () => {
  const cases: [string, PgnError["code"]][] = [
    ['[Variant "Chess960"]\n1. e4 e5 0-1', "unsupported"],
    ["1. e4 e5 *", "unfinished"],
    ['[Result "1-0"]\n1. e4 e5', "unfinished"],
    ['[Termination "Unterminated"]\n1. e4 e5 0-1', "unfinished"],
    ['[Result "1-0"]\n1. e4 e5 0-1', "invalid"],
    ["1. e5 e4 0-1", "invalid"],
    ["1. f3 e5 2. g4 Qh4# 1-0", "invalid"],
    ["1. f3 e5 2. g4 Qh4# 3. e4 0-1", "invalid"],
    ['[SetUp "1"]\n[FEN "8/8/8/8/8/k7/K7/8 w - - 0 1"]\n1. Kb1 0-1', "invalid"],
  ];
  for (const [pgn, code] of cases) {
    assert.throws(() => parsePgn(pgn), (error) => error instanceof PgnError && error.code === code, pgn);
  }
  const abandonment = parsePgn('[Termination "Abandoned"]\n1. e4 e5 1-0');
  assert.equal(abandonment.result, "1-0");
});

test("deduplica o mesmo documento sem unir partidas com jogadores diferentes", () => {
  const a = '[Event "Partida A"]\n[White "Pessoa A"]\n\n1. e4 {Texto com 0-1 e [tags]} e5 1-0';
  const b = '[Event "Partida B"]\n[White "Pessoa C"]\n\n1. e4 {Texto com 0-1 e [tags]} e5 1-0';
  const active = '[Event "Em andamento"]\n\n1. d4 d5 *';
  const parsed = parsePgnBatch([a, b, active, a].join("\n\n"));
  assert.equal(parsed.games.length, 2);
  assert.notEqual(parsed.games[0].id, parsed.games[1].id);
  assert.equal(parsePgn(a.replace(/\n/g, "\r\n")).id, parsed.games[0].id);
  assert.deepEqual(parsed.errors.map(({ index, code }) => [index, code]), [[3, "unfinished"]]);
  assert.equal(parsePgnBatch("x".repeat(MAX_PGN_BYTES + 1)).errors[0].code, "too_large");
});

test("rejeita direitos de roque e en passant sem as peças de origem", () => {
  const pgn = (fen: string, move: string) => '[FEN "' + fen + '"]\n\n1. ' + move + ' 1-0';
  assert.throws(() => parsePgn(pgn("4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w K - 0 1", "O-O")), /roque/);
  assert.throws(() => parsePgn(pgn("7k/8/8/4P3/8/8/8/K7 w - d6 0 1", "exd6")), /en passant/);
  assert.throws(() => parsePgn(pgn("7k/3p4/8/3pP3/8/8/8/K7 w - d6 0 1", "exd6")), /en passant/);
  assert.equal(parsePgn(pgn("7k/8/8/3pP3/8/8/8/K7 w - d6 0 1", "exd6")).moves[0].uci, "e5d6");
});
