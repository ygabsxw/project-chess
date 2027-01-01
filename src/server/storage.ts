import { supabaseClient } from "./auth-supabase";
import {verifyGame} from './game-input'
import { z } from "zod";
import { avatarFormat, avatarLimit, displayNameLimit, identityId } from "../domain/profile";
import type { AuthSession } from "./auth";
import { ApiError } from "./auth-http";
import { localDatabase, transaction } from "./db";

export const maxWriteBytes = 2 * 1024 * 1024;
const maxRecordBytes = 512 * 1024;
const maxRecordsPerBatch = 100;
const maxReadBytes = 4 * 1024 * 1024;

export const collectionName = z.enum([
  "games", "profiles", "accounts", "runs", "attempts", "lines", "sessions", "threads", "goals", "studies", "syncs",
  "exercises", "repertoires", "positions",
]);
export const recordId = z.string().min(1).max(200).regex(/^[a-zA-Z0-9_.:-]+$/);
export const recordReference = z.strictObject({ collection: collectionName, id: recordId });
export const recordUpdate = recordReference.extend({ data: z.unknown().refine((data) => data !== undefined) });
const identitySchema = z.strictObject({
  id: z.literal(identityId),
  name: z.string().trim().min(1).max(displayNameLimit).optional(),
  avatar: z.string().max(avatarLimit).regex(avatarFormat).optional(),
});

export const recordBatch = z.strictObject({
  owner: z.uuid(),
  upserts: z.array(recordUpdate).max(maxRecordsPerBatch).default([]),
  deletes: z.array(recordReference).max(maxRecordsPerBatch).default([]),
}).refine(({ upserts, deletes }) => upserts.length + deletes.length <= maxRecordsPerBatch);

type Collection = z.infer<typeof collectionName>;
export type RecordWriteInput = z.input<typeof recordBatch>;
export type StoredRecord = { collection: Collection; id: string; data: unknown; updatedAt: string };
export type RecordPage = { records: StoredRecord[]; nextOffset: number | null };
type RecordQuery = { collection?: Collection; id?: string; limit: number; offset: number };

function storedData(value: unknown): string {
  // Limit nesting explicitly so parsing and rendering records stay bounded.
  const stack: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  while (stack.length) {
    const item = stack.pop()!;
    if (item.depth > 64 || (typeof item.value === "string" && item.value.includes("\0"))) {
      throw new ApiError(400, "record_invalid", "Os dados do registro têm uma estrutura incompatível.");
    }
    if (item.value !== null && typeof item.value === "object") {
      for (const [key, child] of Object.entries(item.value)) {
        if (key.includes("\0")) throw new ApiError(400, "record_invalid", "O registro contém uma chave inválida.");
        stack.push({ value: child, depth: item.depth + 1 });
      }
    }
  }
  const data = JSON.stringify(value);
  if (Buffer.byteLength(data) > maxRecordBytes) {
    throw new ApiError(413, "record_too_large", "O registro excede o limite de 512 KiB.");
  }
  return data;
}

export async function writeRecords(session: AuthSession, input: RecordWriteInput): Promise<void> {
  const validated = recordBatch.safeParse(input);
  if (!validated.success) throw new ApiError(400, "invalid_batch", "Envie um lote válido de até 100 registros.");
  const { owner, deletes, upserts } = validated.data;
  if (owner !== session.user.id) {
    throw new ApiError(409, "session_changed", "A conta desta aba mudou. Atualize a página e tente novamente.");
  }
  const keys = new Set<string>();
  for (const entry of [...upserts, ...deletes]) {
    const key = entry.collection + "/" + entry.id;
    if (keys.has(key)) throw new ApiError(400, "duplicate_record", "Envie cada registro no máximo uma vez por lote.");
    keys.add(key);
  }
  const serialized = upserts.map(({ data, ...reference }) => ({ ...reference, data: storedData(data) }));
  let bytes = 0;
  for (const record of serialized) bytes += Buffer.byteLength(record.data) + record.id.length + 128;
  for (const record of deletes) bytes += record.id.length + 128;
  if (bytes > maxWriteBytes) throw new ApiError(413, "payload_too_large", "O volume de dados excede o limite de envio.");

  for (const entry of upserts) {
    if (entry.collection === "games") verifyGame(entry.id, entry.data);
    if (entry.collection === "profiles" && entry.id === identityId && !identitySchema.safeParse(entry.data).success) {
      throw new ApiError(400, "profile_invalid", "Confira o nome e o arquivo da foto de perfil.");
    }
  }
  if (session.mode === "supabase") {
    // Only the server can write. Derive ownership from the verified session, never from the payload.
    const result = await supabaseClient(true).rpc("chess_write_records", {
      p_owner: session.user.id, p_upserts: upserts, p_deletes: deletes,
    });
    if (result.error) {
      if (result.error.code === "23514" || result.error.code === "22023") {
        throw new ApiError(400, "invalid_batch", "O armazenamento recusou os dados do lote.");
      }
      throw new ApiError(503, "storage_unavailable", "O Supabase não conseguiu salvar os registros. Tente novamente.");
    }
    return;
  }
  const database = localDatabase();
  const remove = database.prepare("DELETE FROM chess_records WHERE user_id = ? AND collection = ? AND id = ?");
  const save = database.prepare(`
    INSERT INTO chess_records (user_id,collection,id,data,updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(user_id,collection,id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
  `);
  transaction(database, () => {
    const now = new Date().toISOString();
    for (const record of serialized) save.run(owner, record.collection, record.id, record.data, now);
    for (const record of deletes) remove.run(owner, record.collection, record.id);
  });
}

export async function readRecords(session: AuthSession, query: RecordQuery): Promise<RecordPage> {
  if (session.mode === "supabase") {
    const result = await session.client.rpc("chess_list_records", {
      p_collection: query.collection ?? null, p_id: query.id ?? null, p_limit: query.limit, p_offset: query.offset,
    });
    if (result.error) throw new ApiError(503, "storage_unavailable", "O Supabase não conseguiu carregar os registros. Tente novamente.");
    return result.data as RecordPage;
  }

  const conditions: string[] = ["user_id = ?"];
  const params: (string | number)[] = [session.user.id];
  if (query.collection) {
    conditions.push("collection = ?");
    params.push(query.collection);
  }
  if (query.id) {
    conditions.push("id = ?");
    params.push(query.id);
  }

  const rows = localDatabase().prepare(`
    SELECT collection,id,data,updated_at FROM chess_records
    WHERE ${conditions.join(" AND ")} ORDER BY collection,id LIMIT ? OFFSET ?
  `).iterate(...params, query.limit + 1, query.offset);
  const records: StoredRecord[] = [];
  let bytes = 0;
  for (const row of rows) {
    const record = row as { collection: Collection; id: string; data: string; updated_at: string };
    bytes += Buffer.byteLength(record.data) + 512;
    if (records.length === query.limit || (records.length > 0 && bytes > maxReadBytes)) {
      return { records, nextOffset: query.offset + records.length };
    }
    records.push({ collection: record.collection, id: record.id, data: JSON.parse(record.data), updatedAt: record.updated_at });
  }
  return { records, nextOffset: null };
}

export async function readRecord(session: AuthSession, collection: Collection, id: string): Promise<StoredRecord | null> {
  return (await readRecords(session, { collection, id, offset: 0, limit: 1 })).records[0] ?? null;
}
