import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ApiError } from "./auth-http";
import { localDatabase, transaction } from "./db";

export const localSessionMaxAge = 60 * 60 * 24 * 365;

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(64);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, scryptOptions, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt-v1:${salt.toString("hex")}:${(await derivePassword(password, salt)).toString("hex")}`;
}

async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const parts = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash ?? "");
  const salt = parts ? Buffer.from(parts[1], "hex") : dummySalt;
  const reference = parts ? Buffer.from(parts[2], "hex") : dummyHash;
  return timingSafeEqual(await derivePassword(password, salt), reference) && Boolean(parts);
}

type LocalUser = { id: string; email: string | null };

function insertSession(database: DatabaseSync, id: string): string {
  const token = randomBytes(32).toString("base64url");
  database.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(Date.now());
  database
    .prepare("INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
    .run(digest(token), id, Date.now() + localSessionMaxAge * 1000);
  return token;
}

export function localLookup(token: string): LocalUser | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const user = localDatabase().prepare(`
    SELECT users.id,users.email
    FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id
    WHERE token_hash = ? AND expires_at > ?
  `).get(digest(token), Date.now());
  return (user as LocalUser | undefined) ?? null;
}

export function localGuest(): { id: string; email: null; token: string } {
  const database = localDatabase();
  return transaction(database, () => {
    const id = randomUUID();
    database.prepare("INSERT INTO users (id,created_at) VALUES (?,?)").run(id, Date.now());
    return { id, email: null, token: insertSession(database, id) };
  });
}

export async function localRegister(email: string, password: string, guestId?: string) {
  const database = localDatabase();
  const passwordHash = await hashPassword(password);
  try {
    return transaction(database, () => {
      if (!guestId) {
        const id = randomUUID();
        database.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)")
          .run(id, email, passwordHash, Date.now());
        return { id, email, token: insertSession(database, id) };
      }
      const update = database.prepare("UPDATE users SET email = ?,password_hash = ? WHERE id = ? AND email IS NULL")
        .run(email, passwordHash, guestId);
      if (!update.changes) {
        throw new ApiError(409, "guest_changed", "O perfil mudou. Atualize a página e tente novamente.");
      }
      database.prepare("DELETE FROM auth_sessions WHERE user_id = ?").run(guestId);
      return { id: guestId, email, token: insertSession(database, guestId) };
    });
  } catch (error) {
    if (error instanceof Error && "errcode" in error && error.errcode === 2067) {
      throw new ApiError(409, "email_in_use", "Já existe uma conta com esse e-mail. Entre com a sua senha.");
    }
    throw error;
  }
}

export async function localLogin(email: string, password: string, oldToken?: string) {
  const database = localDatabase();
  const user = database.prepare("SELECT id,password_hash FROM users WHERE email = ?").get(email) as
    | { id: string; password_hash: string }
    | undefined;
  if (!(await verifyPassword(password, user?.password_hash)) || !user) {
    throw new ApiError(401, "invalid_credentials", "E-mail ou senha incorretos.");
  }
  return transaction(database, () => {
    const token = insertSession(database, user.id);
    if (oldToken) database.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(digest(oldToken));
    return { id: user.id, email, token };
  });
}

export async function localDelete(user: LocalUser, password?: string) {
  const database = localDatabase();
  const row = database.prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(user.id) as { password_hash: string | null } | undefined;
  if (!row) return;
  if (row.password_hash && (!password || !(await verifyPassword(password, row.password_hash)))) {
    throw new ApiError(401, "invalid_credentials", "Digite a senha da conta para confirmar a exclusão.");
  }
  const result = database.prepare("DELETE FROM users WHERE id = ? AND password_hash IS ?")
    .run(user.id, row.password_hash);
  if (!result.changes) throw new ApiError(409, "guest_changed", "O perfil mudou. Atualize a página e tente novamente.");
}

export function localLogout(token: string) {
  localDatabase().prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(digest(token));
}

export function limitLocalAuth(scope: string, email?: string) {
  const database = localDatabase();
  const now = Date.now();
  const window = email ? 5 * 60_000 : 60_000;
  transaction(database, () => {
    database.prepare("DELETE FROM auth_limits WHERE expires_at <= ?").run(now);
    const key = email ? scope + ":" + digest(email) : scope;
    const row = database.prepare("SELECT attempts,expires_at FROM auth_limits WHERE key = ?").get(key) as
      | { attempts: number; expires_at: number }
      | undefined;
    const attempts = row?.attempts ?? 0;
    if (attempts >= (email ? 10 : 45)) {
      throw new ApiError(429, "auth_rate_limit", "Muitas solicitações. Aguarde alguns minutos e tente novamente.",
        Math.ceil(((row?.expires_at ?? now + window) - now) / 1000));
    }
    database.prepare(`
      INSERT INTO auth_limits (key,attempts,expires_at) VALUES (?,1,?)
      ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1
    `).run(key, now + window);
  });
}
