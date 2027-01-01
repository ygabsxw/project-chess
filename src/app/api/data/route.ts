import { z } from "zod";
import { isRegistered } from "../../../domain/profile";
import { applyAuthCookies, authenticate, readRequestJson, type AuthSession } from "../../../server/auth";
import { ApiError, errorResponse, jsonResponse } from "../../../server/auth-http";
import { collectionName, maxWriteBytes, readRecords, recordBatch, recordId, writeRecords } from "../../../server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.strictObject({
  collection: collectionName.optional(),
  id: recordId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).refine(({ id, collection }) => !id || collection);

export async function GET(request: Request) {
  let session: AuthSession | null = null;
  try {
    session = await authenticate(request);
    if (!session || !isRegistered(session.user)) throw new ApiError(401, "unauthenticated", "Entre para carregar seus dados.");
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new ApiError(400, "invalid_query", "Confira os filtros da consulta.");
    return applyAuthCookies(jsonResponse({ ...await readRecords(session, query.data), owner: session.user.id }), request, session);
  } catch (error) {
    return applyAuthCookies(errorResponse(error), request, session);
  }
}

export async function POST(request: Request) {
  let session: AuthSession | null = null;
  try {
    session = await authenticate(request);
    if (!session || !isRegistered(session.user)) throw new ApiError(401, "unauthenticated", "Entre para salvar seus dados.");
    const body = recordBatch.safeParse(await readRequestJson(request, maxWriteBytes));
    if (!body.success) throw new ApiError(400, "invalid_batch", "Envie um lote válido de até 100 registros.");
    await writeRecords(session, body.data);
    return applyAuthCookies(jsonResponse({ ok: true }), request, session);
  } catch (error) {
    return applyAuthCookies(errorResponse(error), request, session);
  }
}
