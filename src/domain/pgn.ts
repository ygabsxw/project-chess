import { Chess, DEFAULT_POSITION, type Color, type Square } from "chess.js";
import type { Game, GameColor, GameMove, GameResult } from "./game";

export const MAX_PGN_BYTES = 768 * 1024;
export const MAX_PGN_GAMES = 40;
const MAX_GAME_BYTES = 96 * 1024;
const MAX_PARSED_BYTES = 1400 * 1024;
const MAX_PLIES = 1000;
const MAX_VARIATION_DEPTH = 32;
const encoder = new TextEncoder();
const results = new Set<string>(["1-0", "0-1", "1/2-1/2"]);
const variants = new Set(["standard", "chess", "normal", "from position"]);
const activeTerminations = new Set(["unterminated", "ongoing", "in progress", "aborted"]);

type PgnCode = "invalid" | "unsupported" | "unfinished" | "too_large";
type PgnIssue = { index: number; code: PgnCode; message: string };
type PgnBatch = { games: Game[]; errors: PgnIssue[] };
type Token = { text: string; index: number };

export class PgnError extends Error {
  constructor(readonly code: PgnCode, message: string) {
    super(message);
  }
}

function* tokens(pgn: string): Iterable<Token> {
  // Tag, comment and variation boundaries must be recognized before looking for a result.
  const lex = /(?:^[\t ]*%[^\r\n]*|\s+|\[[ \t]*[A-Za-z0-9_]+[ \t]+"(?:\\[^\r\n]|[^"\\\r\n])*"[ \t]*\]|\{[^}]*\}|;[^\r\n]*|[()]|\$\d+|\d+\.(?:\.\.)?|[^\s[\]{}();$]+)/gmy;
  let index = 0;
  while (index < pgn.length) {
    const token = lex.exec(pgn);
    if (!token) throw new PgnError("invalid", "O PGN contém uma tag, comentário ou lance malformado.");
    index = lex.lastIndex;
    const first = token[0].trimStart();
    if (first && !first.startsWith("%")) yield { text: first, index: token.index };
  }
}

function parseTag(token: string): [string, string] {
  const [, tag, value] = token.match(/^\[[ \t]*(\w+)[ \t]+"(.*)"[ \t]*\]$/u)!;
  return [tag, value.replace(/\\(["\\])/g, "$1")];
}

function isResult(text: string): text is GameResult | "*" {
  return results.has(text) || text === "*";
}

function isComment(text: string) {
  return text.startsWith("{") || text.startsWith(";");
}

function clockMs(comment: string): number | undefined {
  const match = comment.match(/\[%clk\s+(\d{1,6}):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?\s*\]/u);
  if (!match) return undefined;
  const [, hours, minutes, seconds, milliseconds = ""] = match;
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
    + Number(milliseconds.padEnd(3, "0"));
}

function readMainLine(pgn: string) {
  const headers = new Map<string, string>();
  const moves: { san: string; clockMs?: number }[] = [];
  let marker: GameResult | "*" | undefined;
  let depth = 0;
  for (const { text } of tokens(pgn)) {
    if (text === "(" || text === ")") {
      depth += text === "(" ? 1 : -1;
      if (depth < 0 || depth > MAX_VARIATION_DEPTH || marker) {
        throw new PgnError("invalid", "O PGN contém uma variante fora do formato.");
      }
      continue;
    }
    if (depth) continue;
    if (isComment(text)) {
      const clock = clockMs(text);
      const move = moves.at(-1);
      if (clock !== undefined && move && !marker) move.clockMs = clock;
      continue;
    }
    if (marker) throw new PgnError("invalid", "Há conteúdo após o resultado da partida.");
    if (text.startsWith("[")) {
      const [tag, value] = parseTag(text);
      const key = tag.toLowerCase();
      if (moves.length || headers.has(key)) throw new PgnError("invalid", "O PGN contém tags duplicadas ou fora do cabeçalho.");
      headers.set(key, value);
      continue;
    }
    if (isResult(text)) {
      marker = text;
      continue;
    }
    if (/^(?:\$\d+|\d+\.(?:\.\.)?)$/u.test(text)) continue;
    if (moves.length >= MAX_PLIES) throw new PgnError("too_large", "A partida excede o limite de lances.");
    moves.push({ san: text });
  }
  if (depth) throw new PgnError("invalid", "Uma variante do PGN não foi fechada.");
  return { headers, moves, marker };
}

function idForPgn(pgn: string): string {
  // An identity for the whole document, including headers, rather than its move sequence.
  let hash = 0xcbf29ce484222325n;
  for (const byte of encoder.encode(pgn.trim().replace(/\r\n/g, "\n"))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return "pgn-" + hash.toString(16).padStart(16, "0");
}

function readRating(input?: string): number | undefined {
  if (!input || !/^[1-9]\d{0,4}\??$/u.test(input.trim())) return undefined;
  return Number.parseInt(input, 10);
}

function readDate(input?: string): string | undefined {
  if (!input || !/^\d{4}\.\d{2}\.\d{2}$/u.test(input)) return undefined;
  const normalized = input.replace(/\./g, "-");
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === normalized
    ? normalized
    : undefined;
}

function readEndDate(date?: string, time?: string): string | null {
  const normalized = readDate(date);
  if (!normalized || !time || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(time)) return null;
  return new Date(normalized + "T" + time + "Z").toISOString();
}

function clean(input?: string, length = 160): string | undefined {
  const text = input?.trim().slice(0, length);
  return text || undefined;
}

function httpsLink(input?: string): string | undefined {
  if (!input || input.length > 300) return undefined;
  try {
    const url = new URL(input);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function checkResult(board: Chess, result: GameResult) {
  if (board.isCheckmate()) {
    const mate = board.turn() === "w" ? "0-1" : "1-0";
    if (result !== mate) throw new PgnError("invalid", "O resultado contradiz o xeque-mate da partida.");
  } else if ((board.isStalemate() || board.isInsufficientMaterial()) && result !== "1/2-1/2") {
    throw new PgnError("invalid", "O resultado contradiz o empate no tabuleiro.");
  }
}

export function assertStartingPosition(board: Chess, fen = board.fen()) {
  const side: Color = board.turn();
  const opponent = side === "w" ? "b" : "w";
  const [, , castling = "-", target = "-"] = fen.trim().split(/\s+/);
  function has(square: string, color: Color, type: "r" | "k" | "p") {
    const piece = board.get(square as Square);
    return piece?.color === color && piece.type === type;
  }
  for (const right of castling) {
    if (right === "-") continue;
    const color = right === right.toUpperCase() ? "w" : "b";
    const rank = color === "w" ? "1" : "8";
    const file = right.toLowerCase() === "k" ? "h" : "a";
    if (!has("e" + rank, color, "k") || !has(file + rank, color, "r")) {
      throw new PgnError("invalid", "O direito de roque não corresponde às peças no tabuleiro.");
    }
  }
  if (target !== "-") {
    const file = target[0];
    const source = file + (side === "w" ? "7" : "2");
    const pawn = file + (side === "w" ? "5" : "4");
    if (board.get(target as Square) || board.get(source as Square) || !has(pawn, opponent, "p")) {
      throw new PgnError("invalid", "O en passant não corresponde a um avanço duplo de peão.");
    }
  }
  const king = board.board().flat().find((piece) => piece?.type === "k" && piece.color === opponent);
  if (!king || board.isAttacked(king.square, side)) {
    throw new PgnError("invalid", "A posição inicial contém um rei ilegalmente em xeque.");
  }
}

export function parsePgn(pgn: string, color: GameColor = "w"): Game {
  if (encoder.encode(pgn).length > MAX_GAME_BYTES) {
    throw new PgnError("too_large", "O PGN desta partida excede 96 KiB.");
  }
  const { headers, moves, marker } = readMainLine(pgn);
  const variant = headers.get("variant")?.trim().toLowerCase();
  if (variant && !variants.has(variant)) {
    throw new PgnError("unsupported", "Somente partidas de xadrez padrão são compatíveis.");
  }
  const headerResult = headers.get("result");
  const termination = clean(headers.get("termination"));
  if (!marker || marker === "*" || activeTerminations.has(termination?.toLowerCase() ?? "")) {
    throw new PgnError("unfinished", "Importe uma partida encerrada com resultado no final do PGN.");
  }
  if (headerResult && headerResult !== marker) {
    throw new PgnError("invalid", "O resultado do cabeçalho difere do resultado ao final do PGN.");
  }
  if (!moves.length) throw new PgnError("invalid", "O PGN não contém lances para revisar.");
  let board: Chess;
  try {
    const fen = headers.get("fen");
    if (headers.get("setup") === "1" && !fen) throw new Error("Missing FEN");
    board = new Chess(fen);
  } catch {
    throw new PgnError("invalid", "O FEN da posição inicial é inválido.");
  }
  assertStartingPosition(board, headers.get("fen"));
  const initialFen = board.fen();
  const replay: GameMove[] = moves.map(({ san, clockMs }, index) => {
    if (board.isCheckmate() || board.isStalemate() || board.isInsufficientMaterial()) {
      throw new PgnError("invalid", "Há lances após o fim da partida no tabuleiro.");
    }
    try {
      const move = board.move(san.replace(/^0-0(?:-0)?/, (text) => text.replace(/0/g, "O")), { strict: true });
      return { san: move.san, uci: move.lan, fen: move.after, ...(clockMs === undefined ? {} : { clockMs }) };
    } catch {
      throw new PgnError("invalid", "Lance inválido no PGN (" + (index + 1) + "): " + san.slice(0, 30) + ".");
    }
  });
  checkResult(board, marker);
  const whiteRating = readRating(headers.get("whiteelo"));
  const blackRating = readRating(headers.get("blackelo"));
  return {
    id: idForPgn(pgn),
    provider: "pgn",
    white: clean(headers.get("white")) ?? "Brancas",
    black: clean(headers.get("black")) ?? "Pretas",
    whiteRating,
    blackRating,
    ratingMoment: whiteRating || blackRating ? "unknown" : undefined,
    color,
    result: marker,
    speed: "unknown",
    endedAt: readEndDate(headers.get("enddate"), headers.get("endtime")),
    playedOn: readDate(headers.get("utcdate")) ?? readDate(headers.get("date")),
    timeControl: clean(headers.get("timecontrol"), 60),
    termination,
    opening: clean(headers.get("opening")),
    eco: clean(headers.get("eco"), 8),
    url: httpsLink(headers.get("link")) ?? httpsLink(headers.get("site")),
    pgn,
    initialFen,
    moves: replay,
  };
}

function* splitGames(input: string): Iterable<string> {
  let start = 0;
  let depth = 0;
  let sawMoves = false;
  let sawResult = false;
  const tags = new Set<string>();
  for (const { text, index } of tokens(input)) {
    const topLevel = depth === 0;
    const tag = text.startsWith("[") ? parseTag(text)[0].toLowerCase() : undefined;
    const startsGame = topLevel && !isComment(text) &&
      (sawResult || (tag && (sawMoves || tags.has(tag))));
    if (startsGame) {
      yield input.slice(start, index);
      start = index;
      sawMoves = false;
      sawResult = false;
      tags.clear();
    }
    if (text === "(") depth++;
    if (text === ")") depth = Math.max(0, depth - 1);
    if (!topLevel) continue;
    if (tag) tags.add(tag);
    else if (!isComment(text)) sawMoves = true;
    if (isResult(text)) sawResult = true;
  }
  const last = input.slice(start);
  if (last.trim()) yield last;
}

export function parsePgnBatch(input: string, color: GameColor = "w"): PgnBatch {
  const batch: PgnBatch = { games: [], errors: [] };
  if (encoder.encode(input).length > MAX_PGN_BYTES) {
    return { ...batch, errors: [{ index: 1, code: "too_large", message: "O arquivo PGN excede 768 KiB." }] };
  }
  let index = 0;
  let bytes = 0;
  const seen = new Set<string>();
  try {
    for (const pgn of splitGames(input)) {
      if (++index > MAX_PGN_GAMES) {
        batch.errors.push({ index, code: "too_large", message: "O lote comporta até 40 partidas. Divida o restante em outro arquivo." });
        break;
      }
      try {
        const game = parsePgn(pgn, color);
        if (seen.has(game.id)) continue;
        const size = encoder.encode(JSON.stringify(game)).length;
        if (bytes + size > MAX_PARSED_BYTES) {
          batch.errors.push({ index, code: "too_large", message: "O lote preencheu o limite de armazenamento. Divida o restante em outro arquivo." });
          break;
        }
        bytes += size;
        batch.games.push(game);
        seen.add(game.id);
      } catch (error) {
        if (!(error instanceof PgnError)) throw error;
        batch.errors.push({ index, code: error.code, message: error.message });
      }
    }
    if (!index) throw new PgnError("invalid", "Cole ou envie o PGN de uma partida encerrada.");
  } catch (error) {
    if (!(error instanceof PgnError)) throw error;
    batch.errors.push({ index: index + 1, code: error.code, message: error.message });
  }
  return batch;
}

function writeClock(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor(ms / 60000) % 60;
  const seconds = Math.floor(ms / 1000) % 60;
  const millis = ms % 1000;
  const clock = hours + ":" + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
  return "[%clk " + clock + (millis ? "." + String(millis).padStart(3, "0") : "") + "]";
}

export function exportAnnotatedPgn(game: Game, annotations: Record<number, string>): string {
  const quote = (value: string) => value.replace(/[\r\n]/g, " ").replace(/[\\"]/g, "\\$&");
  const headers = new Map<string, string>([
    ["Event", "Project Chess"], ["Site", game.url ?? "?"], ["Date", game.playedOn?.replace(/-/g, ".") ?? "????.??.??"],
    ["Round", "?"], ["White", game.white], ["Black", game.black], ["Result", game.result],
  ]);
  if (game.initialFen !== DEFAULT_POSITION) {
    headers.set("SetUp", "1");
    headers.set("FEN", game.initialFen);
  }
  if (game.whiteRating !== undefined) headers.set("WhiteElo", String(game.whiteRating));
  if (game.blackRating !== undefined) headers.set("BlackElo", String(game.blackRating));
  if (game.eco) headers.set("ECO", game.eco);
  if (game.opening) headers.set("Opening", game.opening);
  if (game.timeControl) headers.set("TimeControl", game.timeControl);

  const body = game.moves.map(({ san, clockMs }, index) => {
    const before = game.moves[index - 1]?.fen ?? game.initialFen;
    const [, turn, , , , fullMove] = before.split(" ");
    const number = turn === "w" ? fullMove + ". " : index === 0 ? fullMove + "... " : "";
    const note = annotations[index + 1]?.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    const comment = [clockMs !== undefined ? writeClock(clockMs) : undefined, note].filter(Boolean).join(" ");
    return number + san + (comment ? " {" + comment + "}" : "");
  });
  return [...headers].map(([name, value]) => "[" + name + ' "' + quote(value) + '"]').join("\n")
    + "\n\n" + [...body, game.result].join(" ") + "\n";
}
