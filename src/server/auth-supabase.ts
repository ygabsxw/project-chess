import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient, type AuthError, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import { ApiError } from "./auth-http";

export type RemoteClient = SupabaseClient;

export function supabaseClient(admin = false): RemoteClient {
  const url = process.env.SUPABASE_URL;
  const key = admin ? process.env.SUPABASE_SECRET_KEY : process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || (!admin && !isPublicKey(key))) {
    throw new ApiError(503, "supabase_configuration", "O armazenamento Supabase precisa ser configurado no servidor.");
  }
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname)) {
    throw new ApiError(503, "supabase_configuration", "Use uma URL HTTPS para acessar o Supabase.");
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    global: {
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(12_000);
        return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      },
    },
  });
}

function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString());
    return payload.role === "anon";
  } catch {
    return false;
  }
}

export function remoteAuthError(error: AuthError, operation: string): ApiError {
  if (error.status === 429) {
    return new ApiError(429, "auth_rate_limit", "Muitas solicitações. Aguarde antes de tentar novamente.", 60);
  }
  if (error.code === "anonymous_provider_disabled" || error.code === "captcha_failed") {
    return new ApiError(403, "guest_disabled", "O acesso de convidados requer configuração no Supabase. Entre com uma conta.");
  }
  if (error.code === "email_not_confirmed") {
    return new ApiError(403, "email_pending", "Confirme seu endereço por e-mail antes de entrar.");
  }
  if (error.code === "invalid_credentials") {
    return new ApiError(401, "invalid_credentials", "E-mail ou senha incorretos.");
  }
  if (error.code === "weak_password") {
    return new ApiError(400, "weak_password", "A senha precisa atender aos requisitos configurados no Supabase.");
  }
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return new ApiError(409, "email_in_use", "Já existe uma conta com esse e-mail. Entre com a sua senha.");
  }
  if (!error.status || error.status >= 500) {
    return new ApiError(503, "auth_unavailable", "O Supabase está indisponível. Tente novamente.");
  }
  return new ApiError(400, "auth_rejected", `O Supabase não permitiu ${operation}. Confira a configuração ou tente novamente.`);
}

export type RemoteIdentity = { client: RemoteClient; session: Session; user: User };

export async function authenticateRemote(accessToken: string, refreshToken: string): Promise<RemoteIdentity | null> {
  const client = supabaseClient();
  const result = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (result.error) {
    if (result.error.status && result.error.status >= 400 && result.error.status < 500 && result.error.status !== 429) return null;
    throw remoteAuthError(result.error, "validar a sessão");
  }
  if (!result.data.session || !result.data.user) return null;
  return { client, session: result.data.session, user: result.data.user };
}

export function registrationRedirect(): string | undefined {
  return process.env.CHESS_PUBLIC_ORIGIN ? new URL("/", process.env.CHESS_PUBLIC_ORIGIN).toString() : undefined;
}

export function conversionProof(userId: string, email: string, expiresAt = Date.now() + 86_400_000): string {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new ApiError(503, "supabase_configuration", "A conversão de convidados precisa da chave privada do Supabase no servidor.");
  }
  const hash = createHmac("sha256", secret).update(JSON.stringify(["registration", userId, email, expiresAt])).digest("base64url");
  return `${expiresAt}.${hash}`;
}

export function isConversionProofValid(proof: string | undefined, userId: string, email: string): boolean {
  if (!process.env.SUPABASE_SECRET_KEY) return false;
  const fields = /^(\d{13})\.([a-z0-9_-]{43})$/i.exec(proof ?? "");
  if (!fields) return false;
  const expiration = Number(fields[1]);
  if (expiration <= Date.now()) return false;
  const expected = conversionProof(userId, email, expiration);
  return timingSafeEqual(Buffer.from(fields[0]), Buffer.from(expected));
}
