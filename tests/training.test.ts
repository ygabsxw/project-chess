import assert from "node:assert/strict";
import test from "node:test";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { basic, example } from "../src/domain/base";
import { engineVersion } from "../src/domain/engine";
import type { Game } from "../src/domain/game";
import { decide, METRIC_VERSION, sanLine, type Decision, type Line, type Score } from "../src/domain/review";
import type { Report } from "../src/domain/runs";
import { acceptable, candidates, scheduledPositions, schedule, SCHEDULE_VERSION, type Attempt } from "../src/domain/training";

function line(score: Score, pv: string[], depth = 10): Line {
  return { score, pv, depth, nodes: 12000 };
}

function fixture(id: string, fen = DEFAULT_POSITION, uci = ["h2h3", "e7e5"]): Game {
  const board = new Chess(fen);
  const moves = uci.map((move) => {
    const played = board.move(move);
    return { san: played.san, uci: played.lan, fen: played.after };
  });
  return { ...example, id, color: "w", initialFen: fen, moves };
}

function reviewed(game: Game, overrides: Record<number, Decision> = {}, fields?: Partial<Report>): Report {
  const decisions = game.moves.map((move, index) => {
    const ply = index + 1;
    const same = line({ cp: 0 }, [move.uci]);
    return overrides[ply] ?? decide(game, ply, [same], same);
  });
  return {
    id: game.id + "-run",
    gameId: game.id,
    preset: "Rápida",
    engine: engineVersion,
    metric: METRIC_VERSION,
    status: "completed",
    progress: decisions.length,
    started: "2027-01-01T18:00:00Z",
    at: "2027-01-01T18:01:00Z",
    decisions,
    ...fields,
  };
}

function errorAtOpening(game: Game, ply = 1): Decision {
  const best = line({ cp: 150 }, ["g1f3", "d7d5"]);
  const strong = line({ cp: 129 }, ["d2d4", "d7d5"]);
  const inferior = line({ cp: 2 }, ["f2f3", "e7e5"]);
  const played = line({ cp: -140 }, ["h2h3", "e7e5"]);
  return decide(game, ply, [best, strong, inferior], played);
}

test("um erro confiável da partida vira exercício com alternativas próximas e legais", () => {
  const game = fixture("games/my-game");
  const decision = errorAtOpening(game);
  const [exercise] = candidates([game], [reviewed(game, { 1: decision })]);

  assert.equal(exercise.gameId, game.id);
  assert.equal(exercise.ply, 1);
  assert.equal(exercise.fen, game.initialFen);
  assert.equal(exercise.solution, "g1f3");
  assert.deepEqual(exercise.lines, [["g1f3", "d7d5"], ["d2d4", "d7d5"]]);
  assert.ok(exercise.lines.every((pv) => sanLine(exercise.fen, pv).length === pv.length));
  assert.doesNotMatch(exercise.hint, /Cf3|f3/);
  assert.match(exercise.id, /^position-[0-9a-f]{16}$/);
});

test("deduplica a posição entre jogos e mantém o ID ao reanalisar", () => {
  const older = { ...fixture("old"), endedAt: "2026-12-30T00:00:00Z" };
  const newer = { ...fixture("new", DEFAULT_POSITION.replace(/0 1$/, "4 3")), endedAt: "2026-12-31T00:00:00Z" };
  const oldResult = reviewed(older, { 1: errorAtOpening(older) });
  const newResult = reviewed(newer, { 1: errorAtOpening(newer) });
  const originals = candidates([older], [oldResult]);
  const exercises = candidates([older, newer], [oldResult, newResult]);

  assert.equal(exercises.length, 1);
  assert.equal(exercises[0].gameId, "new");
  assert.equal(exercises[0].id, originals[0].id);
  const alternateBest = line({ cp: 163 }, ["d2d4", "d7d5"]);
  const played = line({ cp: -120 }, ["h2h3", "e7e5"]);
  const rerun = reviewed(newer, { 1: decide(newer, 1, [alternateBest], played) }, { id: "rerun", at: "2027-01-02T09:00:00Z" });
  const recalculated = candidates([newer], [rerun, newResult]);
  assert.equal(recalculated[0].solution, "d2d4");
  assert.equal(recalculated[0].id, originals[0].id);
});

test("exclui posição repetida, avaliação incerta, variante ilegal e análise incompatível", () => {
  const repeated = fixture("rep", DEFAULT_POSITION, ["g1f3", "g8f6", "f3g1", "f6g8", "h2h3", "e7e5"]);
  const game = fixture("root");
  const decision = errorAtOpening(game);
  for (const report of [
    reviewed(game, { 1: { ...decision, reliable: false } }),
    reviewed(game, { 1: { ...decision, best: line({ cp: 150 }, ["g1f3", "g1f3"]) } }),
    reviewed(game, { 1: decision }, { status: "partial" }),
    reviewed(game, { 1: decision }, { metric: "other" }),
  ]) {
    assert.deepEqual(candidates([game], [report]), []);
  }
  assert.deepEqual(candidates([repeated], [reviewed(repeated, { 5: errorAtOpening(repeated, 5) })]), []);
  assert.deepEqual(candidates([{ ...game, color: "b" }], [reviewed(game, { 1: decision })]), []);
});

test("um mate em um válido tem objetivo concreto e descarta alternativa que não dá mate", () => {
  const game = fixture("mate", basic.fen, ["a1a7"]);
  const best = line({ mate: 1 }, [basic.solution], 1);
  const falseMate = line({ mate: 1 }, ["a1a6"], 1);
  const played = line({ cp: 0 }, ["a1a7"], 2);
  const decision = decide(game, 1, [best, falseMate], played);
  const [exercise] = candidates([game], [reviewed(game, { 1: decision })]);

  assert.equal(exercise.title, "Mate em um lance");
  assert.equal(exercise.difficulty, 1);
  assert.deepEqual(exercise.lines, [[basic.solution]]);
});

test("equivalência respeita a perspectiva, a margem e mates", () => {
  const best = line({ cp: -150 }, ["e7e5"]);
  assert.equal(acceptable(best, line({ cp: -124 }, ["d7d5"]), "b"), true);
  assert.equal(acceptable(best, line({ cp: -98 }, ["d7d5"]), "b"), false);
  assert.equal(acceptable(best, line({ cp: -124 }, ["d7d5"], 3), "b"), false);
  assert.equal(acceptable(best, line({ mate: 2 }, ["d7d5"]), "b"), false);
  assert.equal(acceptable(best, line({ mate: -2 }, ["d7d5"]), "b"), true);
  assert.equal(acceptable(best, line({ mate: 0 }, ["d7d5"]), "b"), false);
  assert.equal(acceptable(line({ mate: -1 }, ["e7e5"], 1), line({ mate: -2 }, ["d7d5"]), "b"), false);
  assert.equal(acceptable(line({ mate: -1 }, ["e7e5"], 1), line({ mate: -1 }, ["d7d5"], 1), "b"), true);
});

function attempt(at: string, state: ReturnType<typeof schedule>): Attempt {
  return {
    ...state, id: "attempt", exercise: "position", at, correct: true, help: false,
    uci: "g1f3", elapsed: 4000, theme: "Abertura",
  };
}

test("agenda revisão progressivamente em UTC, com teto de 60 dias", () => {
  let previous: Attempt | undefined;
  let at = "2027-01-01T09:00:00-03:00";
  [1, 3, 7, 14, 30, 60, 60].forEach((days, index) => {
    const next = schedule(previous, true, false, at);
    assert.equal(next.streak, Math.min(index + 1, 6));
    assert.equal(Date.parse(next.due) - Date.parse(at), days * 86400000);
    assert.equal(next.version, SCHEDULE_VERSION);
    previous = attempt(at, next);
    at = next.due;
  });
});

test("facilidade acelera, dificuldade conserva e erro ou ajuda reinicia a sequência", () => {
  const at = "2027-01-01T12:00:00Z";
  const easy = schedule(undefined, true, false, at, "easy");
  assert.equal(easy.streak, 2);
  assert.equal(easy.due, "2027-01-04T12:00:00.000Z");
  const previous = attempt(at, easy);
  const revisit = "2027-01-05T12:00:00Z";
  for (const next of [
    schedule(previous, true, true, revisit, "easy"),
    schedule(previous, false, false, revisit),
  ]) {
    assert.equal(next.streak, 0);
    assert.equal(next.due, "2027-01-06T12:00:00.000Z");
  }
  const hard = schedule(previous, true, false, revisit, "hard");
  assert.equal(hard.streak, 2);
  assert.equal(hard.due, "2027-01-06T12:00:00.000Z");
  assert.equal(schedule({ ...previous, version: "previous" }, true, false, revisit).streak, 1);
  assert.throws(() => schedule(undefined, true, false, "unknown"), /Data da tentativa inválida/);
});

test("a nova análise preserva exercícios praticados, sem duplicar nem recuperar a cor errada", () => {
  const game = fixture("saved");
  const current = candidates([game], [reviewed(game, { 1: errorAtOpening(game) })]);
  const practiced = [{ exercise: current[0].id }];
  const updated = candidates([game], [reviewed(game)]);
  assert.deepEqual(scheduledPositions([game], updated, current, practiced), current);
  assert.deepEqual(scheduledPositions([game], current, current, practiced), current);
  assert.deepEqual(scheduledPositions([{ ...game, color: "b" }], updated, current, practiced), []);
  assert.deepEqual(scheduledPositions([game], updated, current, []), []);
});
