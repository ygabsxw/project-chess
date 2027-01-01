import { z } from "zod";
import type { Game, GameResult, ProviderProfile, SkippedGames, SyncDirection, SyncPage } from "../../domain/game";
import type { PublicRating } from "../../domain/profile";
import {
  chooseSide, decodeCursor, emptySkipped, handleSchema, millisSchema, normalizePgn, PAGE_BYTES, PAGE_SIZE, ratingValue, safeParse,
} from "./common";
import { decodedChunks, decodeJson, invalidProviderData, ProviderHttp, readJson } from "./http";

const root = "https://lichess.org";
const minimumTimestamp = 1356998400070;
const sourceOverlap = 86400000;
const idSchema = z.string().regex(/^[a-zA-Z0-9]{8}$/u);
const boundarySchema = z.object({
  at: millisSchema,
  ids: z.array(idSchema).max(80),
});
const stateSchema = z.object({
  v: z.literal(1),
  provider: z.literal("lichess"),
  handle: handleSchema,
  latest: millisSchema.optional(),
  oldest: boundarySchema.optional(),
  olderDone: z.boolean().optional(),
  recent: z.object({ high: millisSchema.optional(), end: boundarySchema }).optional(),
});
type State = z.infer<typeof stateSchema>;
type Boundary = z.infer<typeof boundarySchema>;

const profileSchema = z.object({
  id: handleSchema,
  username: handleSchema,
});
const progressSchema = z.object({ id: idSchema, createdAt: millisSchema });
const playerSchema = z.object({
  user: z.object({ id: z.string().max(80).optional(), name: z.string().max(120).optional() }).optional(),
  rating: z.number().optional(),
  aiLevel: z.number().int().min(1).max(20).optional(),
});
const gameSchema = progressSchema.extend({
  players: z.object({ white: playerSchema, black: playerSchema }),
  rated: z.boolean(),
  variant: z.string(),
  speed: z.string().max(32),
  status: z.string(),
  winner: z.enum(["white", "black"]).optional(),
  lastMoveAt: millisSchema.optional(),
  clock: z.object({
    initial: z.number().int().min(0),
    increment: z.number().int().min(0),
  }).optional(),
  opening: z.object({
    name: z.string().max(160).optional(),
    eco: z.string().max(8).optional(),
  }).optional(),
  pgn: z.string(),
  clocks: z.array(z.number().int().min(0).max(3e8)).max(1000).optional(),
});
type Player = z.infer<typeof playerSchema>;

const finished = new Set(["mate", "resign", "stalemate", "timeout", "draw", "outoftime", "cheat", "insufficientMaterialClaim", "unknownFinish"]);
const draws = new Set(["stalemate", "timeout", "draw", "outoftime", "insufficientMaterialClaim", "unknownFinish"]);

async function publicProfile(http: ProviderHttp, handle: string, signal?: AbortSignal) {
  const url = new URL("/api/user/" + encodeURIComponent(handle.toLowerCase()), root);
  url.searchParams.set("profile", "false");
  const response = await http.request("lichess", url, signal);
  return readJson(response, 512 * 1024);
}

export async function lichessProfile(http: ProviderHttp, handle: string, signal?: AbortSignal): Promise<ProviderProfile> {
  const profile = safeParse(profileSchema, await publicProfile(http, handle, signal));
  return { id: profile.id, handle: profile.username };
}

const performance = z.object({ games: z.int().min(0), rating: z.int().positive(), prov: z.boolean().optional() });
const ratingsSchema = profileSchema.extend({
  perfs: z.object({
    rapid: performance.optional(),
    blitz: performance.optional(),
    bullet: performance.optional(),
    classical: performance.optional(),
    correspondence: performance.optional(),
    ultraBullet: performance.optional(),
  }).optional(),
});

export async function lichessRatings(http: ProviderHttp, handle: string, signal?: AbortSignal): Promise<PublicRating[]> {
  const profile = safeParse(ratingsSchema, await publicProfile(http, handle, signal));
  return Object.entries(profile.perfs ?? {}).flatMap(([speed, perf]) =>
    perf?.games ? [{ speed, value: perf.rating, provisional: perf.prov }] : []);
}

function lichessResult(status: string, winner?: "white" | "black"): GameResult | undefined {
  if (winner === "white") return "1-0";
  if (winner === "black") return "0-1";
  if (draws.has(status)) return "1/2-1/2";
  return undefined;
}

function name(player: Player): string | undefined {
  return player.user?.name || player.user?.id || (player.aiLevel ? "Stockfish nível " + player.aiLevel : undefined);
}

function normalize(raw: unknown, handle: string, skipped: SkippedGames): Game | undefined {
  const parsed = gameSchema.safeParse(raw);
  if (!parsed.success) {
    skipped.invalid++;
    return undefined;
  }
  const { id, createdAt, players, lastMoveAt, rated, variant, status, speed, winner, clock, clocks, opening, pgn } = parsed.data;
  if (variant !== "standard" && variant !== "fromPosition") {
    skipped.unsupported++;
    return undefined;
  }
  if (!finished.has(status)) {
    skipped.unfinished++;
    return undefined;
  }
  const color = chooseSide(handle, players.white.user?.id ?? name(players.white) ?? "", players.black.user?.id ?? name(players.black) ?? "");
  const result = lichessResult(status, winner);
  if (!color || !result) {
    skipped.invalid++;
    return undefined;
  }
  const game = normalizePgn({
    id: "lichess-" + id,
    url: root + "/" + id,
    provider: "lichess",
    color,
    pgn,
    white: name(players.white),
    black: name(players.black),
    whiteRating: ratingValue(players.white.rating),
    blackRating: ratingValue(players.black.rating),
    ratingMoment: "before",
    rated,
    speed,
    endedAt: lastMoveAt === undefined ? null : new Date(lastMoveAt).toISOString(),
    playedOn: new Date(createdAt).toISOString().slice(0, 10),
    timeControl: clock ? clock.initial + "+" + clock.increment : undefined,
    opening: opening?.name,
    eco: opening?.eco,
  }, skipped, result);
  if (game && clocks?.length === game.moves.length) {
    game.moves = game.moves.map((move, index) => ({ ...move, clockMs: move.clockMs ?? clocks[index] * 10 }));
  }
  return game;
}

async function* ndjson(response: Response): AsyncIterable<unknown> {
  let remaining = "";
  for await (const chunk of decodedChunks(response, 8 * 1024 * 1024)) {
    const lines = (remaining + chunk).split("\n");
    remaining = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) yield decodeJson(line);
  }
  if (remaining.trim()) yield decodeJson(remaining);
}

function addBoundary(boundary: Boundary | undefined, at: number, id: string): Boundary {
  if (boundary?.at === at) {
    const ids = [...new Set([...boundary.ids, id])];
    if (ids.length > 80) throw invalidProviderData();
    return { at, ids };
  }
  return { at, ids: [id] };
}

export async function lichessGames(
  http: ProviderHttp,
  handle: string,
  direction: SyncDirection,
  cursor?: string,
  signal?: AbortSignal,
): Promise<SyncPage> {
  const state: State = cursor ? decodeCursor(stateSchema, cursor, handle) : {
    v: 1, provider: "lichess", handle: handle.toLowerCase(),
  };
  const games: Game[] = [];
  const skipped = emptySkipped();
  const result = (hasMore: boolean): SyncPage => ({ games, skipped, cursor: JSON.stringify(state), hasMore });
  if (direction === "older" && state.olderDone) return result(false);

  const until = direction === "older" ? state.oldest : state.recent?.end;
  const cold = direction === "recent" && state.latest === undefined;
  const since = direction === "recent" && state.latest !== undefined
    ? Math.max(minimumTimestamp, state.latest - sourceOverlap)
    : undefined;

  const max = PAGE_SIZE + (until?.ids.length ?? 0);
  const url = new URL("/api/games/user/" + encodeURIComponent(handle.toLowerCase()), root);
  url.search = new URLSearchParams({
    max: String(max),
    finished: "true",
    ongoing: "false",
    pgnInJson: "true",
    clocks: "true",
    opening: "true",
    sort: "dateDesc",
  }).toString();
  if (since !== undefined) url.searchParams.set("since", String(since));
  if (until) url.searchParams.set("until", String(Math.max(minimumTimestamp, until.at + 1)));

  const response = await http.request("lichess", url, signal, { Accept: "application/x-ndjson" });
  let end = until;
  let high = state.recent?.high;
  let nRows = 0;
  let nScanned = 0;
  let bytes = 0;
  let last = Infinity;
  let limited = false;
  const seen = new Set(until?.ids);
  for await (const raw of ndjson(response)) {
    const { createdAt, id } = safeParse(progressSchema, raw);
    if (createdAt > last) throw invalidProviderData();
    last = createdAt;
    nRows++;
    if (seen.has(id) || (until && createdAt > until.at) || (since !== undefined && createdAt < since)) continue;
    if (nScanned >= PAGE_SIZE) {
      limited = true;
      break;
    }
    const game = normalize(raw, handle, skipped);
    if (game) {
      const size = Buffer.byteLength(JSON.stringify(game));
      if (bytes + size > PAGE_BYTES) {
        limited = true;
        break;
      }
      bytes += size;
      games.push(game);
    }
    end = addBoundary(end, createdAt, id);
    high = Math.max(high ?? 0, createdAt);
    nScanned++;
    seen.add(id);
  }
  const more = !!end && nScanned > 0 && end.at >= minimumTimestamp && (limited || nRows >= max);
  if (direction === "older") {
    state.oldest = end;
    state.olderDone = !more;
  } else if (cold) {
    state.latest = high;
    state.oldest ??= end;
  } else if (more && end) {
    state.recent = { high, end };
  } else {
    state.latest = Math.max(state.latest ?? 0, high ?? 0);
    state.recent = undefined;
  }
  return result(cold ? false : more);
}
