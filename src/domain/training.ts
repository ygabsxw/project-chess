import { Chess } from "chess.js";
import { engineVersion } from "./engine";
import type { Game, GameColor } from "./game";
import { critical, expectation, METRIC_VERSION, sanLine, type Decision, type Line } from "./review";
import type { Report } from "./runs";

export type Exercise = {
  id: string;
  fen: string;
  title: string;
  prompt: string;
  hint: string;
  solution: string;
  lines: string[][];
  theme: string;
  gameId?: string;
  ply?: number;
  explanation?: string;
  difficulty: number;
};

export type Attempt = {
  id: string;
  exercise: string;
  at: string;
  correct: boolean;
  help: boolean;
  uci: string;
  elapsed: number;
  due: string;
  streak: number;
  version: string;
  theme: string;
  session?: string;
};

const DAY = 24 * 60 * 60 * 1000;
const INTERVALS = [1, 3, 7, 14, 30, 60];
export const SCHEDULE_VERSION = "intervals-v1";
const FILES: Record<string, string> = {
  a: "na coluna a", b: "na coluna b", c: "na coluna c", d: "na coluna d",
  e: "na coluna e", f: "na coluna f", g: "na coluna g", h: "na coluna h",
};
const MOVE_DEPTH = 7;
const DEPTH_GAP = 4;
const MAX_CP_GAP = 40;
const MAX_EXPECTATION_GAP = 0.05;

function numericScore(line: Line, side: GameColor) {
  const multiplier = side === "w" ? 1 : -1;
  const { cp, mate } = line.score;
  if (mate !== undefined && Number.isSafeInteger(mate) && mate !== 0) return { mate: mate * multiplier };
  if (cp !== undefined && Number.isSafeInteger(cp)) return { cp: cp * multiplier };
  return null;
}

/** Call only with lines for the same position and equivalent search settings. */
export function acceptable(best: Line, alternative: Line, side: GameColor): boolean {
  if (!best.pv.length || !alternative.pv.length) return false;
  const target = numericScore(best, side);
  const proposed = numericScore(alternative, side);
  if (!target || !proposed) return false;
  if (alternative.pv[0] === best.pv[0]) return true;

  // An immediate mate can be verified from SAN even when the search stopped at depth 1.
  // The caller validates both legal lines in the source position.
  if (target.mate === 1) return proposed.mate === 1;
  if (!Number.isInteger(best.depth) || !Number.isInteger(alternative.depth)
    || Math.min(best.depth, alternative.depth) < MOVE_DEPTH
    || Math.abs(best.depth - alternative.depth) > DEPTH_GAP) return false;

  if (target.mate !== undefined) {
    if (target.mate > 0) {
      return proposed.mate !== undefined && proposed.mate > 0 && proposed.mate <= target.mate + 1;
    }
    return proposed.mate === undefined || proposed.mate > 0 || proposed.mate <= target.mate;
  }
  if (proposed.mate !== undefined) return proposed.mate > 0;
  return target.cp !== undefined && proposed.cp !== undefined && target.cp - proposed.cp <= MAX_CP_GAP
    && expectation(best.score, side) - expectation(alternative.score, side) <= MAX_EXPECTATION_GAP;
}

type Grade = "easy" | "hard" | "normal";

export function schedule(
  previous: Attempt | undefined, correct: boolean, help: boolean, at: string, grade: Grade = "normal",
): { due: string; streak: number; version: string } {
  const timestamp = Date.parse(at);
  if (!Number.isFinite(timestamp)) throw new RangeError("Data da tentativa inválida.");
  const previousStreak = previous?.version === SCHEDULE_VERSION && Date.parse(previous.at) <= timestamp
    && Number.isSafeInteger(previous.streak) && previous.streak > 0 ? Math.min(INTERVALS.length, previous.streak) : 0;

  let streak = 0;
  let days = 1;
  if (correct && !help) {
    const advance = grade === "easy" ? 2 : grade === "hard" ? 0 : 1;
    streak = Math.max(1, Math.min(INTERVALS.length, previousStreak + advance));
    days = INTERVALS[streak - 1];
    if (grade === "hard") days = Math.max(1, Math.floor(days / 2));
  }
  return { due: new Date(timestamp + DAY * days).toISOString(), streak, version: SCHEDULE_VERSION };
}

function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

function exerciseId(key: string): string {
  // Identifies this board and turn independently of run, source game or principal variation.
  let hash = 0xcbf29ce484222325n;
  for (const character of key) hash = BigInt.asUintN(64, (hash ^ BigInt(character.charCodeAt(0))) * 0x100000001b3n);
  return "position-" + hash.toString(16).padStart(16, "0");
}

function promptFor(board: Chess, decision: Decision, mateInOne: boolean): { title: string; prompt: string } {
  const who = decision.side === "w" ? "Brancas" : "Pretas";
  if (mateInOne) return { title: "Mate em um lance", prompt: `${who} jogam. Encontre o xeque-mate.` };
  if (board.inCheck()) return { title: "Defenda seu rei", prompt: `${who} jogam. Encontre uma resposta forte ao xeque.` };
  if (decision.theme === "Defesa") return { title: "Encontre a defesa", prompt: `${who} jogam. Procure uma maneira de responder à ameaça.` };
  return { title: "Revise uma decisão da sua partida", prompt: `${who} jogam. Encontre um lance que melhore ou preserve a posição.` };
}

function hintFor(board: Chess, mateInOne: boolean, theme: string, solution: string): string {
  const file = FILES[solution[0]];
  if (mateInOne) return `Examine os xeques que pode dar com uma peça ${file}.`;
  if (board.inCheck()) return "Veja se pode capturar quem dá xeque, bloquear o ataque ou mover o rei.";
  if (theme === "Tática") return `Confira cheques e capturas, começando pelas suas peças ${file}.`;
  if (theme === "Defesa") return "Identifique a ameaça mais urgente antes de escolher o lance.";
  return `Considere como uma das suas peças ${file} pode melhorar a posição.`;
}

function exerciseFor(game: Game, decision: Decision, fen: string, key: string): Exercise | null {
  const { side, best, played } = decision;
  const bestSan = sanLine(fen, best.pv);
  const bestScore = numericScore(best, side);
  if (!bestSan.length || !sanLine(fen, played.pv).length || best.pv[0] === played.pv[0]
    || game.moves[decision.ply - 1]?.uci !== played.pv[0] || !bestScore || !numericScore(played, side)) return null;
  const board = new Chess(fen);
  const mateInOne = bestSan[0].endsWith("#");
  if (board.turn() !== side || board.moves().length < 2 || (bestScore.mate === 1) !== mateInOne) return null;
  const lines = [best.pv];
  for (const alternative of decision.alternatives) {
    if (!acceptable(best, alternative, side) || lines.some(([move]) => move === alternative.pv[0])) continue;
    const san = sanLine(fen, alternative.pv);
    if (san.length && (!mateInOne || san[0].endsWith("#"))) lines.push(alternative.pv);
  }

  const solution = best.pv[0];
  return {
    id: exerciseId(key),
    fen,
    ...promptFor(board, decision, mateInOne),
    hint: hintFor(board, mateInOne, decision.theme, solution),
    solution,
    lines,
    theme: decision.theme,
    gameId: game.id,
    ply: decision.ply,
    explanation: decision.explanation,
    difficulty: mateInOne ? 1 : lines.length > 1 || best.pv.length <= 4 ? 2 : 3,
  };
}

function currentReports(games: Game[], reports: Report[]): Map<string, Report> {
  const byGame = new Map<string, Report>();
  const lengths = new Map(games.map((game) => [game.id, game.moves.length]));
  const ordered = reports
    .filter((report) => report.status === "completed" && report.metric === METRIC_VERSION && report.engine === engineVersion
      && report.progress === lengths.get(report.gameId) && report.progress === report.decisions.length
      && report.decisions.every(({ ply }, i) => ply === i + 1))
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  for (const report of ordered) {
    if (!byGame.has(report.gameId)) byGame.set(report.gameId, report);
  }
  return byGame;
}

export function candidates(games: Game[], reports: Report[]): Exercise[] {
  const byGame = currentReports(games, reports);
  const found = new Map<string, { exercise: Exercise; loss: number; at: string }>();

  for (const game of games) {
    const report = byGame.get(game.id);
    if (!report || report.progress !== game.moves.length) continue;
    const positions = [game.initialFen, ...game.moves.map(({ fen }) => fen)];
    const seen = new Set<string>();
    const repeated = new Set<number>();
    const keys = positions.map((fen, index) => {
      const key = positionKey(fen);
      if (seen.has(key)) repeated.add(index + 1);
      seen.add(key);
      return key;
    });
    const eligible = report.decisions.filter((decision) =>
      decision.side === game.color && decision.reliable && !decision.forced && Number.isFinite(decision.loss)
        && decision.loss > 0.15 && decision.loss <= 1 && !repeated.has(decision.ply)
        && Number(positions[decision.ply - 1].split(" ")[4]) < 90,
    );

    for (const decision of critical(eligible)) {
      const index = decision.ply - 1;
      const key = keys[index];
      const previous = found.get(key);
      const at = game.endedAt ?? game.playedOn ?? report.at;
      if (previous && (previous.loss > decision.loss || (previous.loss === decision.loss
        && (previous.at > at || (previous.at === at && (previous.exercise.gameId ?? "") <= game.id))))) continue;
      const exercise = exerciseFor(game, decision, positions[index], key);
      if (exercise) found.set(key, { exercise, loss: decision.loss, at });
    }
  }

  return [...found.values()]
    .sort((a, b) => b.loss - a.loss || b.at.localeCompare(a.at) || a.exercise.id.localeCompare(b.exercise.id))
    .map(({ exercise }) => exercise);
}

// Practiced positions keep their schedule even after a new run changes the shortlist.
export function scheduledPositions(games: Game[], current: Exercise[], saved: Exercise[], attempts: Pick<Attempt, "exercise">[]) {
  const practiced = new Set(attempts.map(a => a.exercise));
  const tasks = new Map(current.map(task => [task.id, task]));
  const sources = new Map(games.map(g => [g.id, g]));
  for (const task of saved) {
    if (!task.gameId || !task.ply || tasks.has(task.id) || !practiced.has(task.id)) continue;
    const game = sources.get(task.gameId);
    if (!game || !game.moves[task.ply - 1]) continue;
    const fen = task.ply === 1 ? game.initialFen : game.moves[task.ply - 2]?.fen;
    if (!fen || task.fen !== fen || fen.split(" ")[1] !== game.color || exerciseId(positionKey(fen)) !== task.id) continue;
    if (!task.lines?.length || task.lines[0]?.[0] !== task.solution || !task.lines.every(line => sanLine(fen, line).length)) continue;
    tasks.set(task.id, task);
  }
  return [...tasks.values()];
}
