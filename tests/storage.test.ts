import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { GET as authGet, POST as authPost } from "../src/app/api/auth/route";
import { GET as dataGet, POST as dataPost } from "../src/app/api/data/route";
import { POST as syncPost } from "../src/app/api/sync/route";
import { localDatabase } from "../src/server/db";

const temp = mkdtempSync(join(tmpdir(), "project-chess-storage-"));
const originalEnv = { db: process.env.CHESS_DB_PATH, mode: process.env.CHESS_STORAGE, origin: process.env.CHESS_PUBLIC_ORIGIN };
process.env.CHESS_DB_PATH = join(temp, "isolated.sqlite");
process.env.CHESS_STORAGE = "sqlite";
delete process.env.CHESS_PUBLIC_ORIGIN;

after(() => {
  const env = { CHESS_DB_PATH: originalEnv.db, CHESS_STORAGE: originalEnv.mode, CHESS_PUBLIC_ORIGIN: originalEnv.origin };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(temp, { recursive: true });
});

function request(path: string, cookie?: string, body?: unknown, origin = "https://chess.test"): Request {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    headers.set("Origin", origin);
  }
  return new Request(`https://chess.test/api/${path}`, {
    method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function cookieFrom(response: Response): string {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("project_chess_session="));
  assert.ok(cookie, "a resposta deve emitir o cookie de sessão");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  return cookie.split(";")[0];
}

async function startGuest() {
  const response = await authPost(request("auth", undefined, { action: "guest" }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.user.guest, true);
  return { userId: payload.user.id as string, cookie: cookieFrom(response) };
}

const password = "uma senha de teste 2027";

async function startAccount(email: string) {
  const response = await authPost(request("auth", undefined, { action: "register", email, password }));
  assert.equal(response.status, 200);
  return { userId: (await response.json()).user.id as string, cookie: cookieFrom(response) };
}

test("preserva registros na conversão, encerra sessões e exclui dados do perfil", async () => {
  const original = await startGuest();
  assert.equal(statSync(process.env.CHESS_DB_PATH!).mode & 0o777, 0o600);
  const upserts = [{ collection: "studies", id: "example:1", data: { pgn: "fixture" } }];
  // Existing data from an installation that allowed guest study.
  localDatabase().prepare("INSERT INTO chess_records (user_id,collection,id,data,updated_at) VALUES (?,?,?,?,?)")
    .run(original.userId, upserts[0].collection, upserts[0].id, JSON.stringify(upserts[0].data), new Date().toISOString());
  assert.equal((await dataGet(request("data", original.cookie))).status, 401);
  assert.equal((await dataPost(request("data", original.cookie, { owner: original.userId, upserts }))).status, 401);
  assert.equal((await syncPost(request("sync", original.cookie, {
    owner: original.userId, provider: "lichess", handle: "fixture", action: "ratings",
  }))).status, 401);

  const register = await authPost(request("auth", original.cookie, {
    action: "register", owner: original.userId, email: "  TESTE@EXAMPLE.COM ", password,
    name: "  Estudante  ", chesscom: "fixture", lichess: "OutroNome",
  }));
  assert.equal(register.status, 200);
  const promoted = await register.json();
  assert.deepEqual(promoted.user, { id: original.userId, email: "teste@example.com", guest: false });
  const cookie = cookieFrom(register);
  assert.notEqual(cookie, original.cookie);
  assert.equal((await dataGet(request("data", original.cookie))).status, 401);
  const profile = await (await dataGet(request("data?collection=profiles", cookie))).json();
  assert.deepEqual(profile.records.map((record: { data: unknown }) => record.data), [
    { id: "identity", name: "Estudante" },
    { id: "pending:chesscom", handle: "fixture" },
    { id: "pending:lichess", handle: "OutroNome" },
  ]);

  const persisted = await dataGet(request("data?collection=studies&id=example%3A1", cookie));
  assert.deepEqual((await persisted.json()).records.map(({ updatedAt, ...value }: Record<string, unknown>) => {
    assert.match(String(updatedAt), /Z$/);
    return value;
  }), upserts);

  const loginFailure = await authPost(request("auth", undefined, {
    action: "login", email: "teste@example.com", password: "incorreta",
  }));
  assert.equal(loginFailure.status, 401);

  const logout = await authPost(request("auth", cookie, { action: "logout" }));
  assert.equal(logout.status, 200);
  assert.equal((await (await authGet(request("auth", cookie))).json()).user, null);

  const login = await authPost(request("auth", undefined, { action: "login", email: "teste@example.com", password }));
  assert.equal(login.status, 200);
  const accountCookie = cookieFrom(login);
  assert.equal((await (await authGet(request("auth", accountCookie))).json()).user.id, original.userId);

  assert.equal((await authPost(request("auth", accountCookie, { action: "delete", owner: original.userId, confirmation: "EXCLUIR" }))).status, 401);
  assert.equal((await authPost(request("auth", accountCookie, { action: "delete", owner: original.userId, confirmation: "EXCLUIR", password }))).status, 200);
  assert.equal((await dataGet(request("data", accountCookie))).status, 401);

  const recreated = await authPost(request("auth", undefined, { action: "register", email: "teste@example.com", password }));
  assert.equal(recreated.status, 200);
  assert.deepEqual((await (await dataGet(request("data", cookieFrom(recreated)))).json()).records, []);
});

test("isola as leituras, escritas e paginações entre dois perfis", async () => {
  const first = await startAccount("first@example.com");
  const second = await startAccount("second@example.com");
  const upserts = [
    { collection: "studies", id: "abc", data: { name: "primeira" } },
    { collection: "studies", id: "xyz", data: { name: "segunda" } },
  ];

  assert.equal((await dataPost(request("data", first.cookie, { owner: first.userId, upserts }))).status, 200);
  assert.deepEqual((await (await dataGet(request("data", second.cookie))).json()).records, []);
  assert.equal((await dataPost(request("data", second.cookie, { owner: first.userId, upserts }))).status, 409);

  assert.equal((await authPost(request("auth", second.cookie, {action:"delete",owner:first.userId,confirmation:"EXCLUIR"}))).status,409);
  const deletes = [{ collection: "studies", id: "abc" }];
  assert.equal((await dataPost(request("data", second.cookie, { owner: second.userId, deletes }))).status, 200);
  assert.equal((await dataPost(request("data", second.cookie, { owner: second.userId, upserts: upserts.slice(0, 1) }))).status, 200);
  assert.equal((await (await dataGet(request("data", second.cookie))).json()).records.length, 1);

  const page = await (await dataGet(request("data?collection=studies&limit=1", first.cookie))).json();
  assert.equal(page.records[0].id, "abc");
  assert.equal(page.nextOffset, 1);
  const next = await (await dataGet(request("data?collection=studies&limit=1&offset=1", first.cookie))).json();
  assert.equal(next.records[0].id, "xyz");
  assert.equal(next.nextOffset, null);
});

test("rejeita origens externas, cookies inválidos, lotes repetidos e registros grandes", async () => {
  const account = await startAccount("limits@example.com");
  const update = { collection: "studies", id: "fixture", data: true };
  assert.equal((await authPost(request("auth", account.cookie, { action: "logout" }, "https://external.test"))).status, 403);
  assert.equal((await dataPost(request("data", account.cookie, { owner: account.userId, upserts: [update] }, "https://external.test"))).status, 403);
  assert.equal((await dataGet(request("data", "project_chess_session=invalid"))).status, 401);
  assert.equal((await dataPost(request("data", account.cookie, { owner: account.userId, upserts: [update, update] }))).status, 400);
  assert.equal((await dataPost(request("data", account.cookie, { owner: account.userId, upserts: [{
    collection: "profiles", id: "identity", data: { id: "identity", avatar: "data:image/svg+xml;base64,AAAA" },
  }] }))).status, 400);
  const huge = { ...update, id: "large", data: "ç".repeat(262_144) };
  assert.equal((await dataPost(request("data", account.cookie, { owner: account.userId, upserts: [update, huge] }))).status, 413);
  assert.deepEqual((await (await dataGet(request("data", account.cookie))).json()).records, []);
});

test('valida encerramento e replay também na API de escrita',async()=>{
 const account=await startAccount('games@example.com')
 const {parsePgn}=await import('../src/domain/pgn')
 const game=parsePgn('1. e4 e5 1/2-1/2')
 async function write(data:unknown){
 return (await dataPost(request('data',account.cookie,{owner:account.userId,upserts:[{id:game.id,collection:'games',data}]}))).status
 }
 assert.equal(await write(game),200)
 assert.equal(await write({...game,pgn:'1. e4 e5 *'}),400)
 assert.equal(await write({...game,moves:game.moves.slice(1)}),400)
})
