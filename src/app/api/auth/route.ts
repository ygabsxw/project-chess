import { z } from "zod";
import { displayNameLimit, identityId, pendingId, providers, type Identity } from "../../../domain/profile";
import { handleSchema } from "../../../server/providers/common";
import { readRecord, writeRecords, type RecordWriteInput } from "../../../server/storage";
import {
  authenticate, applyAuthCookies, applyAuthOutcome, readRequestJson, runAuthAction, storageMode,
  type AuthSession,
} from "../../../server/auth";
import { ApiError, errorResponse, jsonResponse } from "../../../server/auth-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const password = z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72);
const credentials = {
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password,
  captchaToken: z.string().min(1).max(4096).optional(),
};

const actionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("guest"), captchaToken: credentials.captchaToken }),
  z.strictObject({ action: z.literal("logout") }),
  z.strictObject({ action: z.literal("delete"), owner:z.uuid(), confirmation: z.literal("EXCLUIR"), password: password.optional() }),
  z.strictObject({ action: z.literal("login"), ...credentials }),
  z.strictObject({
    action: z.literal("register"), owner: z.uuid().optional(), ...credentials,
    password: password.refine((value) => Array.from(value).length >= 12),
    name: z.string().trim().min(1).max(displayNameLimit).optional(),
    chesscom: handleSchema.optional(),
    lichess: handleSchema.optional(),
  }),
]);

async function saveRegistrationDetails(
  session: AuthSession,
  registration: Extract<z.infer<typeof actionSchema>, { action: "register" }>,
) {
  const upserts: NonNullable<RecordWriteInput["upserts"]> = [];
  if (registration.name) {
    const previous = (await readRecord(session, "profiles", identityId))?.data as Identity | undefined;
    upserts.push({
      collection: "profiles", id: identityId,
      data: { ...previous, id: identityId, name: registration.name },
    });
  }
  for (const provider of providers) {
    const handle = registration[provider];
    if (!handle) continue;
    const id = pendingId(provider);
    upserts.push({ collection: "profiles", id, data: { id, handle } });
  }
  if (upserts.length) await writeRecords(session, { owner: session.user.id, upserts });
}

export async function GET(request: Request) {
  try {
    const session = await authenticate(request);
    return applyAuthCookies(jsonResponse({ user: session?.user ?? null, mode: storageMode() }), request, session);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  let session: AuthSession | null = null;
  try {
    const action = actionSchema.safeParse(await readRequestJson(request, 8192));
    if (!action.success) {
      throw new ApiError(400, "invalid_auth_input", "Confira os dados preenchidos. Para cadastro, use pelo menos 12 caracteres na senha.");
    }
    session = await authenticate(request);
    if ((action.data.action === "delete" || action.data.action === "register") && action.data.owner !== session?.user.id)
      throw new ApiError(409, "session_changed", "A conta mudou. Atualize a página.");
    if (action.data.action === "register" && session && (session.user.guest || session.user.conversionPending)) {
      await saveRegistrationDetails(session, action.data);
    }
    const outcome = await runAuthAction(request, action.data, session);
    const response = jsonResponse({ user: outcome.session?.user ?? null, mode: storageMode(), notice: outcome.notice });
    return applyAuthOutcome(response, request, outcome);
  } catch (error) {
    return applyAuthCookies(errorResponse(error), request, session);
  }
}
