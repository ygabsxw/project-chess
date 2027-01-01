import { z } from "zod";
import { isRegistered } from "@/domain/profile";
import { applyAuthCookies, authenticate, readRequestJson, type AuthSession } from "@/server/auth";
import { ApiError, errorResponse, jsonResponse } from "@/server/auth-http";
import { chessComGames, chessComProfile, chessComRatings } from "@/server/providers/chesscom";
import { handleSchema } from "@/server/providers/common";
import { ProviderHttp } from "@/server/providers/http";
import { lichessGames, lichessProfile, lichessRatings } from "@/server/providers/lichess";

export const runtime = "nodejs";

const http = new ProviderHttp();
const authInput = {
  owner: z.string().min(1).max(200),
  provider: z.enum(["chesscom", "lichess"]),
  handle: handleSchema,
};
const payloadSchema = z.discriminatedUnion("action", [
  z.object({ ...authInput, action: z.literal("profile") }),
  z.object({ ...authInput, action: z.literal("ratings") }),
  z.object({
    ...authInput,
    action: z.literal("games"),
    direction: z.enum(["recent", "older"]).default("recent"),
    cursor: z.string().max(24 * 1024).nullish(),
  }),
]);

export async function POST(request: Request): Promise<Response> {
  let session: AuthSession | null = null;
  try {
    const parsed = payloadSchema.safeParse(await readRequestJson(request, 32 * 1024));
    if (!parsed.success) throw new ApiError(400, "invalid_input", "Informe uma origem e um nome público válido, sem espaços.");
    session = await authenticate(request);
    if (!session || !isRegistered(session.user)) {
      throw new ApiError(401, "unauthenticated", "Entre na sua conta para consultar as plataformas.");
    }
    const { owner, provider, handle, action } = parsed.data;
    if (owner !== session.user.id) throw new ApiError(409, "owner_changed", "Sua sessão mudou. Recarregue a página antes de sincronizar.");
    const payload = await http.serial(provider, owner, async () => {
      if (action === "profile") {
        const profile = provider === "chesscom" ? chessComProfile : lichessProfile;
        return profile(http, handle, request.signal);
      }
      if (action === "ratings") {
        const ratings = provider === "chesscom" ? chessComRatings : lichessRatings;
        return { ratings: await ratings(http, handle, request.signal), checkedAt: new Date().toISOString() };
      }
      const games = provider === "chesscom" ? chessComGames : lichessGames;
      return games(http, handle, parsed.data.direction, parsed.data.cursor ?? undefined, request.signal);
    });
    return applyAuthCookies(jsonResponse(payload), request, session);
  } catch (error) {
    if (error instanceof ApiError && error.retryAfter) {
      const response = jsonResponse({ code: error.code, error: error.message, retryAfter: error.retryAfter }, error.status);
      response.headers.set("Retry-After", String(error.retryAfter));
      return applyAuthCookies(response, request, session);
    }
    return applyAuthCookies(errorResponse(error), request, session);
  }
}
