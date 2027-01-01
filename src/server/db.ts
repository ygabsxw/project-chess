import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function transaction<T>(database: DatabaseSync, operation: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

type DatabaseCache = typeof globalThis & { projectChessDatabase?: DatabaseSync; projectChessPath?: string };

export function localDatabase(): DatabaseSync {
  const path = resolve(/*turbopackIgnore: true*/ process.env.CHESS_DB_PATH || ".chess/chess.sqlite");
  const cache = globalThis as DatabaseCache;
  if (cache.projectChessDatabase && cache.projectChessPath === path) return cache.projectChessDatabase;
  cache.projectChessDatabase?.close();
  cache.projectChessDatabase = undefined;
  cache.projectChessPath = undefined;

  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  closeSync(openSync(/*turbopackIgnore: true*/ path, "a", 0o600));
  const database = new DatabaseSync(path);
  try {
    database.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
    `);
    transaction(database, () => {
      const { user_version } = database.prepare("PRAGMA user_version").get() as { user_version: number };
      if (user_version > 1) throw new Error("Banco criado por uma versão mais recente do Project Chess.");
      if (user_version === 1) return;

      database.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE,
          password_hash TEXT,
          created_at INTEGER NOT NULL,
          CHECK ((email IS NULL) = (password_hash IS NULL))
        ) STRICT;
        CREATE TABLE auth_sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX auth_sessions_user ON auth_sessions(user_id);
        CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
        CREATE TABLE auth_limits (
          key TEXT PRIMARY KEY,
          attempts INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX auth_limits_expiry ON auth_limits(expires_at);

        CREATE TABLE chess_records (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          collection TEXT NOT NULL,
          id TEXT NOT NULL,
          data TEXT NOT NULL CHECK (json_valid(data)),
          updated_at TEXT NOT NULL,
          PRIMARY KEY (user_id, collection, id)
        ) STRICT;
        PRAGMA user_version = 1;
      `);
    });
  } catch (error) {
    database.close();
    throw error;
  }
  cache.projectChessDatabase = database;
  cache.projectChessPath = path;
  return database;
}
