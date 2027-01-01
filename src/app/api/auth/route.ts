import { z } from "zod";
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
  }),
]);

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
    const outcome = await runAuthAction(request, action.data, session);
    const response = jsonResponse({ user: outcome.session?.user ?? null, mode: storageMode(), notice: outcome.notice });
    return applyAuthOutcome(response, request, outcome);
  } catch (error) {
    return applyAuthCookies(errorResponse(error), request, session);
  }
}
