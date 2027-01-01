import assert from "node:assert/strict";
import test from "node:test";
import { Chess } from "chess.js";
import { curriculum, endgameResult, endgames, lessonTracks, lessons, replayEndgame } from "../src/domain/lessons";

test("o currículo progride do básico ao intermediário e todas as variantes usam posições e lances legais", () => {
  assert.deepEqual([...new Set(curriculum.map((lesson) => lesson.track))], [...lessonTracks]);
  const ids = [...lessons, ...endgames].map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const track of lessonTracks) {
    const levels = curriculum.filter((lesson) => lesson.track === track).map(({ exercise }) => exercise.difficulty);
    assert.equal(levels[0], 1);
    assert.equal(levels.at(-1), 2);
    assert.deepEqual(levels, [...levels].sort());
  }

  for (const { exercise, practice } of curriculum) {
    assert.equal(exercise.lines[0][0], exercise.solution);
    const start = new Chess(exercise.fen);
    assert.equal(start.isGameOver(), false);
    const opposite = start.turn() === "w" ? "b" : "w";
    const previousSide = start.fen().replace(/ [wb] /, ` ${opposite} `);
    assert.equal(new Chess(previousSide).isCheck(), false, `rei adversário em xeque: ${exercise.id}`);
    assert.equal(new Set(exercise.lines.map((line) => line[0])).size, exercise.lines.length);
    for (const variation of exercise.lines) assert.doesNotThrow(() => replayEndgame(exercise.fen, variation));
    if (practice) assert.equal(endgames.find(({ id }) => id === practice)?.lessonId, exercise.id);
  }

  for (const ending of endgames) {
    const game = new Chess(ending.fen);
    assert.equal(endgameResult(game, game.turn(), ending.goal), null);
    const previousSide = game.fen().replace(/ [wb] /, game.turn() === "w" ? " b " : " w ");
    assert.equal(new Chess(previousSide).isCheck(), false);
  }
});

test("o mate com torre respeita a perspectiva de quem resolve", () => {
  const ending = endgames.find(({ id }) => id === "ending-rook")!;
  const partial = replayEndgame(ending.fen, ["e4e3", "e1d1"]);
  assert.equal(endgameResult(partial, "b", "mate"), null);

  const lesson = lessons.find(({ id }) => id === "lesson-rook-mate")!;
  const complete = replayEndgame(lesson.fen, lesson.lines[0]);
  assert.deepEqual(endgameResult(complete, "b", "mate"), { success: true, reason: "mate" });
  assert.deepEqual(endgameResult(complete, "w", "mate"), { success: false, reason: "mate" });
});

test("a biblioteca distingue afogamento de mate e valida afogamento defensivo", () => {
  const exercise = lessons.find(({ id }) => id === "lesson-avoid-stalemate")!;
  const mate = replayEndgame(exercise.fen, ["g6g7"]);
  const stalemate = replayEndgame(exercise.fen, ["g6f7"]);
  assert.deepEqual(endgameResult(mate, "w", "mate"), { success: true, reason: "mate" });
  assert.deepEqual(endgameResult(stalemate, "w", "mate"), { success: false, reason: "stalemate" });

  const defense = endgames.find(({ id }) => id === "ending-defense")!;
  const saved = replayEndgame(defense.fen, ["b1a1", "a3a2"]);
  assert.deepEqual(endgameResult(saved, "w", defense.goal), { success: true, reason: "stalemate" });
});

test("a meta aceita promoção segura e mantém o jogo aberto enquanto a peça recém-promovida pode cair", () => {
  const lesson = lessons.find(({ id }) => id === "lesson-pawn-square")!;
  const run = replayEndgame(lesson.fen, lesson.lines[0]);
  assert.deepEqual(endgameResult(run, "w", "promotion"), { success: true, reason: "promotion" });

  const unsafe = replayEndgame("8/1Pk5/8/8/8/8/8/1K6 w - - 0 1", ["b7b8q"]);
  assert.equal(endgameResult(unsafe, "w", "promotion"), null);
  unsafe.move("c7b8");
  assert.deepEqual(endgameResult(unsafe, "w", "promotion"), { success: false, reason: "material" });
});

test("as regras de repetição e de 50 lances se aplicam ao histórico completo", () => {
  const ending = endgames.find(({ id }) => id === "ending-rook")!;
  // Os reis ficam fora de xeque durante o ciclo.
  const cycle = ["h3g3", "e1f1", "g3h3", "f1e1"];
  const repeating = replayEndgame(ending.fen, [...cycle, ...cycle]);
  assert.deepEqual(endgameResult(repeating, "b", "mate"), { success: false, reason: "repetition" });

  const fifty = replayEndgame(ending.fen.replace("0 1", "99 1"), ["e4e3"]);
  assert.deepEqual(endgameResult(fifty, "w", "draw"), { success: true, reason: "fifty-moves" });
});
