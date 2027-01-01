import assert from "node:assert/strict";
import { test } from "node:test";
import { chessComGames, chessComProfile, chessComRatings } from "../src/server/providers/chesscom";
import { ProviderHttp } from "../src/server/providers/http";
import { lichessGames, lichessProfile, lichessRatings } from "../src/server/providers/lichess";
import { ApiError } from "../src/server/auth-http";
import { POST as sync } from "../src/app/api/sync/route";

const pgn = '[White "FixtureBranca"]\n[Black "FixturePreta"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0';
const endTime = Math.floor(Date.UTC(2026, 11, 20) / 1000);
const months = ["2026/10", "2026/11", "2026/12"];

test("mostra o rating atual por modalidade e ignora variantes e valores iniciais do Lichess", async () => {
  const http = new ProviderHttp(async (address) => {
    const url = new URL(String(address));
    if (url.hostname === "api.chess.com") {
      assert.equal(url.pathname, "/pub/player/fixture/stats");
      return Response.json({
        chess_rapid: { last: { rating: 1234 }, best: { rating: 1600 } },
        chess_daily: { best: { rating: 1700 } },
        chess960_daily: { last: { rating: 1500 } },
      });
    }
    assert.equal(url.pathname, "/api/user/fixture");
    return Response.json({ id: "fixture", username: "Fixture", perfs: {
      rapid: { rating: 1500, games: 0 },
      blitz: { rating: 1450, games: 3, prov: true },
      atomic: { rating: 1520, games: 7 },
    } });
  });
  assert.deepEqual(await chessComRatings(http, "Fixture"), [{ speed: "rapid", value: 1234 }]);
  assert.deepEqual(await lichessRatings(http, "Fixture"), [{ speed: "blitz", value: 1450, provisional: true }]);
});

function chessGame(id: string, variant = "chess") {
  return {
    white: { username: "FixtureBranca", rating: 1234, result: "win" },
    black: { username: "FixturePreta", rating: 1235, result: "resigned" },
    rules: variant,
    url: "https://www.chess.com/game/live/" + id,
    time_class: "rapid",
    time_control: "600+5",
    rated: true,
    end_time: endTime,
    pgn,
  };
}

test("Chess.com pagina arquivo mensal, revalida meses concluídos e mantém identidade", async () => {
  const conditionals: string[] = [];
  const legacy = {
    ...chessGame("9"),
    url: "https://www.chess.com/game/daily/00000000-0000-0000-0000-000000000001",
  };
  const http = new ProviderHttp(async (address, options) => {
    const { pathname } = new URL(String(address));
    const suffix = pathname.replace("/pub/player/fixturepreta", "");
    if (!suffix) return Response.json({ player_id: 123, username: "FixturePreta" });
    if (suffix === "/games/archives") {
      const archives = months.map((month) => "https://api.chess.com/pub/player/fixturepreta/games/" + month);
      return Response.json({ archives: [...archives, "https://untrusted.example/2027/12"] });
    }
    const validator = new Headers(options?.headers).get("If-None-Match");
    if (validator) {
      conditionals.push(suffix);
      return new Response(null, { status: 304 });
    }
    const games = suffix.endsWith("/12")
      ? Array.from({ length: 17 }, (_, n) => chessGame(String(100 + n)))
      : suffix.endsWith("/11") ? [chessGame("2", "chess960"), legacy] : [chessGame("3")];
    return Response.json({ games }, { headers: { ETag: '"' + suffix + '"' } });
  });
  const user = await chessComProfile(http, "FixturePreta");
  assert.deepEqual(user, { id: "123", handle: "FixturePreta" });

  const first = await chessComGames(http, user.handle, "recent");
  assert.equal(first.games.length, 16);
  assert.equal(first.games[0].id, "chesscom-live-116");
  assert.equal(first.games[0].color, "b");
  assert.equal(first.games[0].ratingMoment, "after");
  assert.equal(first.hasMore, true);
  const second = await chessComGames(http, user.handle, "recent", first.cursor);
  assert.deepEqual(second.games.map((g) => g.id), ["chesscom-live-100"]);
  const third = await chessComGames(http, user.handle, "recent", second.cursor);
  assert.equal(third.games[0].id, "chesscom-daily-00000000-0000-0000-0000-000000000001");
  assert.equal(third.skipped.unsupported, 1);
  assert.equal(third.hasMore, false);

  const refresh = await chessComGames(http, user.handle, "recent", third.cursor);
  const refresh2 = await chessComGames(http, user.handle, "recent", refresh.cursor);
  assert.equal(refresh.games.length + refresh2.games.length, 0);
  assert.deepEqual(conditionals, ["/games/2026/12", "/games/2026/11"]);
  const older = await chessComGames(http, user.handle, "older", refresh2.cursor);
  assert.deepEqual(older.games.map((g) => g.id), ["chesscom-live-3"]);
  assert.equal(older.hasMore, false);
});

function lichessGame(id: string, createdAt: number, status = "resign") {
  return {
    id,
    createdAt,
    lastMoveAt: createdAt + 2000,
    status,
    rated: true,
    variant: "standard",
    speed: "rapid",
    winner: "white",
    players: {
      white: { user: { name: "FixtureBranca", id: "fixturebranca" }, rating: 1300 },
      black: { user: { name: "FixturePreta", id: "fixturepreta" }, rating: 1400 },
    },
    clocks: [30050, 30000, 29840, 29830],
    pgn,
  };
}

test("Lichess consome NDJSON, pagina datas repetidas e retoma sincronização incremental", async () => {
  const timestamp = endTime * 1000;
  let games = Array.from({ length: 24 }, (_, n) => lichessGame("t" + String(1000000 + n), timestamp));
  games.push(lichessGame("t0000001", timestamp - 1, "started"));
  games.push(lichessGame("t0000000", timestamp - 2));
  const queries: URLSearchParams[] = [];
  const http = new ProviderHttp(async (address, options) => {
    const url = new URL(String(address));
    if (url.pathname.startsWith("/api/user/")) {
      return Response.json({ id: "fixturebranca", username: "FixtureBranca" });
    }
    const query = url.searchParams;
    queries.push(query);
    assert.equal(new Headers(options?.headers).get("Accept"), "application/x-ndjson");
    assert.equal(query.get("finished"), "true");
    assert.equal(query.get("ongoing"), "false");
    const since = Number(query.get("since") ?? 0);
    // Mock uses an exclusive upper bound and sends multiple stream chunks.
    const until = Number(query.get("until") ?? Infinity);
    const selected = games.filter((g) => g.createdAt >= since && g.createdAt < until).slice(0, Number(query.get("max")));
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
      start(controller) {
        for (const game of selected) {
          const line = JSON.stringify(game);
          controller.enqueue(encoder.encode(line.slice(0, 7)));
          controller.enqueue(encoder.encode(line.slice(7) + "\n"));
        }
        controller.close();
      },
    }));
  });
  const user = await lichessProfile(http, "FixtureBranca");
  assert.deepEqual(user, { id: "fixturebranca", handle: "FixtureBranca" });
  const initial = await lichessGames(http, user.handle, "recent");
  assert.equal(initial.games.length, 16);
  assert.equal(initial.hasMore, false);
  assert.equal(initial.games[0].moves[0].clockMs, 300500);
  assert.equal(initial.games[0].ratingMoment, "before");
  assert.equal(initial.games[0].color, "w");
  const older = await lichessGames(http, user.handle, "older", initial.cursor);
  assert.equal(older.games.length, 9);
  assert.equal(older.skipped.unfinished, 1);
  assert.equal(new Set([...initial.games, ...older.games].map((g) => g.id)).size, 25);
  assert.equal(queries[1].get("until"), String(timestamp + 1));

  games = [lichessGame("t9910000", timestamp + 3000), ...games];
  const recent = await lichessGames(http, user.handle, "recent", older.cursor);
  assert.equal(recent.games[0].id, "lichess-t9910000");
  assert.ok(Number(queries[2].get("since")) < timestamp);
  const next = await lichessGames(http, user.handle, "recent", recent.cursor);
  assert.equal(next.hasMore, false);
});

test("Lichess rejeita página truncada e um cursor de outro perfil", async () => {
  const http = new ProviderHttp(async () => new Response('{"id":'));
  await assert.rejects(lichessGames(http, "FixtureBranca", "recent"), (error) =>
    error instanceof ApiError && error.code === "invalid_data");
  const wrongCursor = JSON.stringify({ v: 1, provider: "lichess", handle: "outraconta" });
  await assert.rejects(lichessGames(http, "FixtureBranca", "recent", wrongCursor), (error) =>
    error instanceof ApiError && error.code === "invalid_cursor");
});

test("serializa requisições e respeita Retry-After no Lichess", async () => {
  let count = 0;
  let now = endTime * 1000;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const http = new ProviderHttp(async () => {
    count++;
    await held;
    return new Response(null, { status: 429, headers: { "Retry-After": "70" } });
  }, () => now);
  const load = () => lichessGames(http, "FixtureBranca", "recent");
  const running = http.serial("lichess", "a", load);
  await assert.rejects(http.serial("lichess", "b", load), (error) =>
    error instanceof ApiError && error.code === "provider_busy");
  release();
  await assert.rejects(running, (error) => error instanceof ApiError && error.retryAfter === 70);
  now += 61000;
  await assert.rejects(http.serial("lichess", "a", load), (error) => error instanceof ApiError && error.retryAfter === 9);
  assert.equal(count, 1);
});

test("a rota de sincronização exige sessão e origem local antes de consultar APIs externas", async () => {
  const req = (origin: string) => new Request("http://localhost:3000/api/sync", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ owner: "outra-conta", handle: "FixtureBranca", action: "profile", provider: "chesscom" }),
  });
  const foreign = await sync(req("https://outro.example"));
  assert.equal(foreign.status, 403);
  const anonymous = await sync(req(process.env.CHESS_PUBLIC_ORIGIN ?? "http://localhost:3000"));
  assert.equal(anonymous.status, 401);
});
