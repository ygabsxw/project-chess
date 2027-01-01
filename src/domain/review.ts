import { Chess, type Move, type PieceSymbol, type Square } from "chess.js";
import type { Game, GameColor } from "./game";

export type Score = { cp: number; mate?: never } | { mate: number; cp?: never };
/** UCI line with an evaluation from White's perspective. */
export type Line = { score: Score; pv: string[]; depth: number; nodes: number };

export type Decision = {
  deeper?: Decision;
  ply: number;
  side: GameColor;
  best: Line;
  played: Line;
  alternatives: Line[];
  loss: number;
  category: string;
  phase: string;
  reliable: boolean;
  forced: boolean;
  explanation: string;
  theme: string;
};

export const METRIC_VERSION = "expectation-v1";
const CP_SCALE = 250;
const MIN_DEPTH = 7;
const MAX_DEPTH_GAP = 4;
const SEARCH_TOLERANCE = 0.03;
const MATERIAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECE: Record<PieceSymbol, string> = {
  p: "peão", n: "cavalo", b: "bispo", r: "torre", q: "dama", k: "rei",
};
const POINT_FORMAT = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const BACK_ROW_MINORS = {
  w: { b1: "n", c1: "b", f1: "b", g1: "n" },
  b: { b8: "n", c8: "b", f8: "b", g8: "n" },
} as const;

function replay(fen: string, pv: string[]): Move[] | null {
  try {
    const board = new Chess(fen);
    return pv.map((uci) => {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/u.test(uci)) throw new Error("UCI inválido");
      const move = board.move(uci);
      if (move.lan !== uci) throw new Error("UCI incompatível com o lance legal");
      return move;
    });
  } catch {
    return null;
  }
}

/** A malformed or illegal variation is never rendered as partial evidence. */
export function sanLine(fen: string, pv: string[]): string[] {
  return replay(fen, pv)?.map((move) => move.san) ?? [];
}

function validScore(score: Score): boolean {
  return score.mate !== undefined
    ? Number.isSafeInteger(score.mate) && score.mate !== 0
    : Number.isSafeInteger(score.cp);
}

/** Heuristic expectation index, not a calibrated probability. */
export function expectation(score: Score, side: GameColor): number {
  if (!validScore(score)) return 0.5;
  const sign = side === "w" ? 1 : -1;
  if (score.mate !== undefined) return score.mate * sign > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-sign * score.cp / CP_SCALE));
}

export function formatScore(score: Score): string {
  if (score.mate !== undefined) {
    if (!Number.isSafeInteger(score.mate)) return "Indisponível";
    if (score.mate === 0) return "Xeque-mate";
    const color = score.mate > 0 ? "brancas" : "pretas";
    return `Mate em ${Math.abs(score.mate)} para as ${color}`;
  }
  if (!Number.isSafeInteger(score.cp)) return "Indisponível";
  const sign = score.cp > 0 ? "+" : score.cp < 0 ? "−" : "";
  return sign + POINT_FORMAT.format(Math.abs(score.cp / 100));
}

function phaseOf(board: Chess): string {
  const pieces = board.board().flat().filter((piece) => piece !== null);
  const nonPawnMaterial = pieces
    .filter(({ type }) => type !== "p")
    .reduce((sum, { type }) => sum + MATERIAL[type], 0);
  const queens = pieces.filter(({ type }) => type === "q").length;
  if (nonPawnMaterial <= 22 || (queens === 0 && nonPawnMaterial <= 28)) return "Final";
  const undeveloped = (["w", "b"] as const).flatMap((color) =>
    Object.entries(BACK_ROW_MINORS[color]).map(([square, type]) => {
      const piece = board.get(square as Square);
      return piece?.color === color && piece.type === type;
    }),
  ).filter(Boolean).length;
  const moveNumber = Number(board.fen().split(" ")[5]);
  return undeveloped >= 4 && nonPawnMaterial >= 42 && moveNumber <= 18 ? "Abertura" : "Meio-jogo";
}

function categoryFor(loss: number, playedBest: boolean): string {
  if (playedBest) return "Melhor lance";
  if (loss <= 0.01) return "Quase ótimo";
  if (loss <= 0.03) return "Muito bom";
  if (loss <= 0.07) return "Sólido";
  if (loss <= 0.15) return "Imprecisão";
  if (loss <= 0.30) return "Erro";
  return "Erro crítico";
}

function describeMove(move: Move, phase: string): string {
  if (move.san.endsWith("#")) return `${move.san} dá xeque-mate.`;
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    const direction = move.isKingsideCastle() ? "do rei" : "da dama";
    return `${move.san} faz o roque pelo lado ${direction}.`;
  }
  if (move.promotion) return `${move.san} promove o peão a ${PIECE[move.promotion]} em ${move.to}.`;
  if (move.captured) return `${move.san} captura ${PIECE[move.captured]} em ${move.isEnPassant() ? move.to[0] + move.from[1] : move.to}.`;
  if (move.san.endsWith("+")) return `${move.san} leva ${PIECE[move.piece]} a ${move.to} com xeque.`;
  const homeRank = move.color === "w" ? "1" : "8";
  if (phase === "Abertura" && (move.piece === "n" || move.piece === "b") && move.from[1] === homeRank) {
    return `${move.san} desenvolve o ${PIECE[move.piece]} de ${move.from} para ${move.to}.`;
  }
  return `${move.san} move ${PIECE[move.piece]} de ${move.from} para ${move.to}.`;
}

function materialChanges(moves: Move[], side: GameColor): number {
  return moves.reduce((total, move) => {
    const sign = move.color === side ? 1 : -1;
    const capture = move.captured ? MATERIAL[move.captured] : 0;
    const promotion = move.promotion ? MATERIAL[move.promotion] - MATERIAL.p : 0;
    return total + sign * (capture + promotion);
  }, 0);
}

function lineEvidence(best: Move[], played: Move[], side: GameColor) {
  const length = Math.min(best.length, played.length, 8);
  const bestPrefix = best.slice(0, length);
  const playedPrefix = played.slice(0, length);
  const materialDifference = materialChanges(bestPrefix, side) - materialChanges(playedPrefix, side);
  return { length, materialDifference };
}

function confirmedMate(line: Line, moves: Move[], side: GameColor): boolean {
  return line.score.mate === (side === "w" ? 1 : -1) && moves[0].san.endsWith("#");
}

function searchesComparable(
  best: Line, bestMoves: Move[], played: Line, playedMoves: Move[], side: GameColor,
): boolean {
  if (!validScore(best.score) || !validScore(played.score)) return false;
  const playedImmediateMate = playedMoves[0].san.endsWith("#");
  if (confirmedMate(best, bestMoves, side)) {
    return !playedImmediateMate || confirmedMate(played, playedMoves, side);
  }
  if (playedImmediateMate) return false;
  // A mate on the opponent's very next turn is proved by replay, even when
  // the restricted search reaches an unusually high nominal depth.
  if (played.score.mate === (side === 'w' ? -1 : 1) && playedMoves[1]?.san.endsWith('#')) {
    return best.depth >= MIN_DEPTH && Number.isInteger(best.depth);
  }

  return Number.isInteger(best.depth) && Number.isInteger(played.depth)
    && Math.min(best.depth, played.depth) >= MIN_DEPTH
    && Math.abs(best.depth - played.depth) <= MAX_DEPTH_GAP
    && expectation(played.score, side) - expectation(best.score, side) <= SEARCH_TOLERANCE;
}

function explain(
  board: Chess, bestMoves: Move[], playedMoves: Move[], best: Line, played: Line,
  phase: string, reliable: boolean, forced: boolean,
): Pick<Decision, "explanation" | "theme"> {
  const side = board.turn();
  const sameMove = bestMoves[0].lan === playedMoves[0].lan;
  const detail = describeMove(playedMoves[0], phase);
  const { length, materialDifference } = lineEvidence(bestMoves, playedMoves, side);
  const bestWinsMate = best.score.mate !== undefined && expectation(best.score, side) === 1;
  const playedLosesMate = played.score.mate !== undefined && expectation(played.score, side) === 0;
  const theme = (reliable && playedLosesMate && expectation(best.score, side) > 0) || board.inCheck()
    ? "Defesa"
    : (reliable && bestWinsMate) || (reliable && !sameMove && materialDifference >= 2)
      ? "Tática"
      : phase === "Final" ? "Finais" : phase === "Abertura" ? "Abertura" : "Estratégia";

  if (forced) return { theme, explanation: `${detail} Era a única jogada legal na posição.` };
  if (!reliable) {
    return { theme, explanation: `${detail} As buscas ainda não sustentam uma comparação segura.` };
  }
  if (sameMove) {
    return { theme, explanation: `${detail} Foi a primeira escolha do motor no orçamento desta análise.` };
  }

  const proposal = describeMove(bestMoves[0], phase);
  let comparison = "Compare as duas variantes para observar o que muda depois de cada lance.";
  if (confirmedMate(best, bestMoves, side)) {
    comparison = "A alternativa encerra a partida imediatamente.";
  } else if (bestWinsMate && expectation(played.score, side) < 1) {
    comparison = `O motor encontrou mate em ${Math.abs(best.score.mate!)} na variante sugerida. A busca do lance jogado não encontrou esse mate.`;
  } else if (playedLosesMate && expectation(best.score, side) > 0) {
    comparison = `A resposta ao lance jogado leva a um mate em ${Math.abs(played.score.mate!)} para o adversário na busca do motor.`;
  } else if (materialDifference >= 2) {
    const moveCount = length === 1 ? "1 meio-lance" : `${length} meios-lances`;
    comparison = `Após ${moveCount} da comparação, a alternativa deixa um saldo de material ${materialDifference} pontos maior para quem joga.`;
  }
  return { theme, explanation: `${detail} Na sugestão do motor, ${proposal} ${comparison}` };
}

export function decide(game: Game, ply: number, lines: Line[], played: Line): Decision {
  const actual = Number.isInteger(ply) && ply > 0 ? game.moves[ply - 1] : undefined;
  if (!actual) throw new Error("Lance fora da partida.");
  const fen = game.moves[ply - 2]?.fen ?? game.initialFen;
  return decidePosition(fen, ply, actual.uci, lines, played);
}

export function decidePosition(fen: string, ply: number, uci: string, lines: Line[], played: Line): Decision {
  const board = new Chess(fen);
  const side = board.turn();
  const best = lines[0];
  const bestMoves = best && replay(fen, best.pv);
  const playedMoves = replay(fen, played.pv);
  if (!bestMoves?.length || !playedMoves?.length || playedMoves[0].lan !== uci) {
    throw new Error("A busca retornou uma variante incompatível com a posição ou com o lance jogado.");
  }

  const tried = new Set(best.pv.slice(0, 1));
  const alternatives = lines.slice(1).filter((line) => {
    const uci = line.pv[0];
    if (!uci || tried.has(uci) || !validScore(line.score) || replay(fen, line.pv) === null) return false;
    tried.add(uci);
    return true;
  });
  const forced = board.moves().length === 1;
  const playedBest = playedMoves[0].lan === bestMoves[0].lan;
  const reliable = searchesComparable(best, bestMoves, played, playedMoves, side);
  const loss = playedBest || forced || playedMoves[0].san.endsWith("#")
    ? 0 : Math.max(0, expectation(best.score, side) - expectation(played.score, side));
  const phase = phaseOf(board);
  const category = forced ? "Lance forçado" : reliable ? categoryFor(loss, playedBest) : "Análise inconclusiva";
  const { explanation, theme } = explain(board, bestMoves, playedMoves, best, played, phase, reliable, forced);
  return { ply, side, best, played, alternatives, loss, category, phase, reliable, forced, explanation, theme };
}

export function accuracy(decisions: Decision[]): number | null {
  const sample = decisions.filter((decision) => decision.reliable && !decision.forced && Number.isFinite(decision.loss));
  if (!sample.length) return null;
  const averageLoss = sample.reduce((total, decision) => total + decision.loss, 0) / sample.length;
  return Math.max(0, Math.min(100, 100 * (1 - averageLoss)));
}

function priority(decision: Decision): number {
  const best = expectation(decision.best.score, decision.side);
  const played = expectation(decision.played.score, decision.side);
  const lostMate = decision.best.score.mate !== undefined && best === 1 && played < 1;
  const fellBehind = best >= 0.62 && played <= 0.38;
  return decision.loss + (lostMate ? 0.18 : 0) + (fellBehind ? 0.08 : 0);
}

export function critical(decisions: Decision[]): Decision[] {
  const ordered = decisions.filter((decision) => decision.reliable && !decision.forced && priority(decision) > 0.15)
    .sort((a, b) => priority(b) - priority(a) || a.ply - b.ply);
  const highlights: Decision[] = [];
  for (const decision of ordered) {
    if (highlights.length === 5) break;
    if (highlights.every((highlight) => Math.abs(highlight.ply - decision.ply) > 2)) highlights.push(decision);
  }
  return highlights;
}
