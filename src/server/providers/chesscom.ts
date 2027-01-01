import { createHash } from "node:crypto";
import { z } from "zod";
import type { Game, GameResult, ProviderProfile, SkippedGames, SyncDirection, SyncPage } from "../../domain/game";
import type { PublicRating } from "../../domain/profile";
import { chooseSide, decodeCursor, emptySkipped, handleSchema, normalizePgn, PAGE_BYTES, PAGE_SIZE, ratingValue, safeParse } from "./common";
import { decodeJson, ProviderHttp, readJson, readText } from "./http";

const root = "https://api.chess.com";
const monthSchema = z.string().regex(/^\d{4}\/(?:0[1-9]|1[0-2])$/u);
const validatorsSchema = z.object({
  etag: z.string().max(250).optional(),
  modified: z.string().max(100).optional(),
});
const taskSchema = z.object({
  months: z.array(monthSchema).max(500),
  offset: z.number().int().min(0).max(100_000).default(0),
  revision: z.string().max(360).optional(),
});
const stateSchema = z.object({
  v: z.literal(1),
  provider: z.literal("chesscom"),
  handle: handleSchema,
  newest: monthSchema.optional(),
  olderBefore: monthSchema.optional(),
  recent: taskSchema.optional(),
  older: taskSchema.optional(),
  validators: z.record(monthSchema, validatorsSchema),
});
type State = z.infer<typeof stateSchema>;
type Task = z.infer<typeof taskSchema>;
type Validators = z.infer<typeof validatorsSchema>;

const profileSchema = z.object({
  player_id: z.number().int().positive(),
  username: handleSchema,
});
const sideSchema = z.object({
  username: z.string().min(1).max(120),
  rating: z.number().optional(),
  result: z.string(),
});
const gameSchema = z.object({
  white: sideSchema,
  black: sideSchema,
  rules: z.string(),
  url: z.string(),
  pgn: z.string(),
  end_time: z.number().int().positive().max(8.64e12).optional(),
  time_class: z.string().max(32).optional(),
  time_control: z.string().max(100).optional(),
  rated: z.boolean().optional(),
  eco: z.string().max(300).optional(),
});

const drawCodes = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);
const unfinishedCodes = new Set(["aborted", "unknown", "playing"]);

function playerUrl(handle: string, suffix = ""): URL {
  return new URL("/pub/player/" + encodeURIComponent(handle.toLowerCase()) + suffix, root);
}

export async function chessComProfile(http: ProviderHttp, handle: string, signal?: AbortSignal): Promise<ProviderProfile> {
  const response = await http.request("chesscom", playerUrl(handle), signal);
  const profile = safeParse(profileSchema, await readJson(response, 512 * 1024));
  return { id: String(profile.player_id), handle: profile.username };
}

const gameStats = z.object({ last: z.object({ rating: z.int().positive() }).optional() });
const statsSchema = z.object({
  chess_rapid: gameStats.optional(),
  chess_blitz: gameStats.optional(),
  chess_bullet: gameStats.optional(),
  chess_daily: gameStats.optional(),
});

export async function chessComRatings(http: ProviderHttp, handle: string, signal?: AbortSignal): Promise<PublicRating[]> {
  const response = await http.request("chesscom", playerUrl(handle, "/stats"), signal);
  const stats = safeParse(statsSchema, await readJson(response, 512 * 1024));
  return Object.entries(stats).flatMap(([key, entry]) =>
    entry?.last ? [{ speed: key.slice("chess_".length), value: entry.last.rating }] : []);
}

function cleanArchiveMonth(raw: string, handle: string): string | undefined {
  const prefix = playerUrl(handle, "/games/").href;
  if (!raw.toLowerCase().startsWith(prefix)) return undefined;
  const month = raw.slice(prefix.length);
  return monthSchema.safeParse(month).success ? month : undefined;
}

async function plan(http: ProviderHttp, state: State, direction: SyncDirection, signal?: AbortSignal): Promise<Task> {
  const response = await http.request("chesscom", playerUrl(state.handle, "/games/archives"), signal);
  const data = safeParse(z.object({ archives: z.array(z.string()).max(500) }), await readJson(response, 256 * 1024));
  const months = [...new Set(data.archives.map((value) => cleanArchiveMonth(value, state.handle)).filter((m) => m !== undefined))].sort();
  if (direction === "older") {
    return { months: months.filter((month) => !state.olderBefore || month < state.olderBefore).reverse(), offset: 0 };
  }
  if (!state.newest) {
    const recent = months.slice(-2).reverse();
    state.olderBefore ??= recent.at(-1);
    return { months: recent, offset: 0 };
  }
  const previous = months.findLast((month) => month < state.newest!);
  return { months: months.filter((month) => month >= (previous ?? state.newest!)).reverse(), offset: 0 };
}

function chessComIdentity(raw: string): { id: string; url: string } | undefined {
  try {
    const url = new URL(raw);
    const id = url.pathname.match(/^\/game\/(live|daily)\/(\d{1,24}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/iu);
    if (url.protocol === "https:" && ["www.chess.com", "chess.com"].includes(url.hostname) && id) {
      return { id: "chesscom-" + id[1] + "-" + id[2], url: "https://www.chess.com/game/" + id[1] + "/" + id[2] };
    }
  } catch {
    // A source URL with unknown format cannot identify a game.
  }
  return undefined;
}

function openingName(input?: string): string | undefined {
  if (!input) return undefined;
  try {
    const url = new URL(input);
    if (["www.chess.com", "chess.com"].includes(url.hostname) && url.pathname.startsWith("/openings/")) {
      return decodeURIComponent(url.pathname.slice("/openings/".length)).replace(/-/g, " ").trim().slice(0, 160) || undefined;
    }
  } catch {
    // An opening URL is descriptive metadata only.
  }
  return undefined;
}

function chessComResult(white: string, black: string): GameResult | undefined {
  if (white === "win" && black !== "win") return "1-0";
  if (black === "win" && white !== "win") return "0-1";
  if (drawCodes.has(white) && drawCodes.has(black)) return "1/2-1/2";
  return undefined;
}

function normalize(raw: unknown, handle: string, skipped: SkippedGames): Game | undefined {
  const parsed = gameSchema.safeParse(raw);
  if (!parsed.success) {
    skipped.invalid++;
    return undefined;
  }

  const { white, black, end_time, rules, url, pgn, rated, time_class, time_control, eco } = parsed.data;
  if (rules !== "chess") {
    skipped.unsupported++;
    return undefined;
  }
  if (!end_time || unfinishedCodes.has(white.result) || unfinishedCodes.has(black.result)) {
    skipped.unfinished++;
    return undefined;
  }
  const identity = chessComIdentity(url);
  const result = chessComResult(white.result, black.result);
  const color = chooseSide(handle, white.username, black.username);
  if (!identity || !result || !color) {
    skipped.invalid++;
    return undefined;
  }
  return normalizePgn({
    ...identity,
    provider: "chesscom",
    color,
    pgn,
    white: white.username,
    black: black.username,
    whiteRating: ratingValue(white.rating),
    blackRating: ratingValue(black.rating),
    ratingMoment: "after",
    speed: time_class ?? "unknown",
    timeControl: time_control,
    rated,
    endedAt: new Date(end_time * 1000).toISOString(),
    opening: openingName(eco),
  }, skipped, result);
}

function completeMonth(state: State, task: Task, direction: SyncDirection, month: string, validators: Validators) {
  task.months.shift();
  task.offset = 0;
  task.revision = undefined;
  if (direction === "older") {
    state.olderBefore = month;
  } else {
    if (!state.newest || month > state.newest) state.newest = month;
    if (validators.etag || validators.modified) state.validators[month] = validators;
    else delete state.validators[month];
    const keep = Object.keys(state.validators).sort().slice(-4);
    state.validators = Object.fromEntries(keep.map((m) => [m, state.validators[m]]));
  }
  if (!task.months.length) state[direction] = undefined;
}

export async function chessComGames(
  http: ProviderHttp,
  handle: string,
  direction: SyncDirection,
  cursor?: string,
  signal?: AbortSignal,
): Promise<SyncPage> {
  const state: State = cursor ? decodeCursor(stateSchema, cursor, handle) : {
    v: 1, provider: "chesscom", handle: handle.toLowerCase(), validators: {},
  };
  const task = state[direction] ?? await plan(http, state, direction, signal);
  state[direction] = task.months.length ? task : undefined;
  const games: Game[] = [];
  const skipped = emptySkipped();
  const month = task.months[0];
  if (!month) return { games, skipped, cursor: JSON.stringify(state), hasMore: false };

  const headers = new Headers();
  const previous = direction === "recent" && task.offset === 0 ? state.validators[month] : undefined;
  if (previous?.etag) headers.set("If-None-Match", previous.etag);
  else if (previous?.modified) headers.set("If-Modified-Since", previous.modified);
  const response = await http.request("chesscom", playerUrl(handle, "/games/" + month), signal, headers);
  if (response.status === 304) {
    completeMonth(state, task, direction, month, previous ?? {});
  } else {
    const raw = await readText(response, 16 * 1024 * 1024);
    const archive = safeParse(z.object({ games: z.array(z.unknown()).max(100_000) }), decodeJson(raw));
    const candidate = {
      etag: response.headers.get("ETag") ?? undefined,
      modified: response.headers.get("Last-Modified") ?? undefined,
    };
    const parsedValidators = validatorsSchema.safeParse(candidate);
    const validators = parsedValidators.success ? parsedValidators.data : {};
    const revision = validators.etag ?? createHash("sha256").update(raw).digest("hex");
    let offset = task.revision === revision ? task.offset : 0;
    let bytes = 0;
    for (let scanned = 0; scanned < PAGE_SIZE && offset < archive.games.length; scanned++) {
      const game = normalize(archive.games[archive.games.length - 1 - offset], handle, skipped);
      if (game) {
        const size = Buffer.byteLength(JSON.stringify(game));
        if (bytes + size > PAGE_BYTES) break;
        bytes += size;
        games.push(game);
      }
      offset++;
    }
    if (offset >= archive.games.length) completeMonth(state, task, direction, month, validators);
    else {
      task.offset = offset;
      task.revision = revision;
    }
  }

  return { games, skipped, cursor: JSON.stringify(state), hasMore: Boolean(state[direction]) };
}
