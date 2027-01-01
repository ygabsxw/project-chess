import type { Session, User } from "@supabase/supabase-js";
import { ApiError } from "./auth-http";
import { limitLocalAuth, localDelete, localGuest, localLogin, localLogout, localLookup, localRegister, localSessionMaxAge } from "./auth-local";
import {
  authenticateRemote, conversionProof, isConversionProofValid, registrationRedirect, remoteAuthError, supabaseClient,
  type RemoteClient,
} from "./auth-supabase";

export { readRequestJson, requestOriginAllowed } from "./auth-http";

const localCookie = "project_chess_session";
const accessCookie = "project_chess_access";
const refreshCookie = "project_chess_refresh";
const convertCookie = "project_chess_convert";
const remoteMaxAge = 30 * 24 * 60 * 60;

export type AuthUser = { id: string; email: string | null; guest: boolean; conversionPending?: boolean };

export type AuthSession =
  | { mode: "sqlite"; user: AuthUser; token: string }
  | { mode: "supabase"; user: AuthUser; client: RemoteClient; session: Session; updateCookies: boolean };

export type AuthAction =
  | { action: "guest"; captchaToken?: string }
  | { action: "logout" }
  | { action: "delete"; confirmation: "EXCLUIR"; password?: string }
  | { action: "login" | "register"; email: string; password: string; captchaToken?: string };

type AuthOutcome = { session: AuthSession | null; clear?: boolean; notice?: string; proof?: string | null };

export function storageMode(): AuthSession["mode"] {
  if (process.env.CHESS_STORAGE === "supabase") return "supabase";
  if (!process.env.CHESS_STORAGE || process.env.CHESS_STORAGE === "sqlite") return "sqlite";
  throw new ApiError(503, "storage_configuration", "Confira a configuração do armazenamento.");
}

function readCookie(request: Request, name: string): string | undefined {
  const entry = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return entry?.slice(name.length + 1);
}

function setCookie(response: Response, request: Request, name: string, value: string, maxAge: number) {
  if (value.length > 3700 || !/^[a-zA-Z0-9_.-]*$/.test(value)) {
    throw new ApiError(503, "invalid_session", "O provedor retornou uma sessão incompatível com o navegador.");
  }
  const secure = new URL(process.env.CHESS_PUBLIC_ORIGIN || request.url).protocol === "https:";
  response.headers.append("Set-Cookie", `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}

function remoteUser(user: User): AuthUser {
  return { id: user.id, email: user.email ?? null, guest: user.is_anonymous === true };
}

function remoteSession(client: RemoteClient, session: Session, user: User, updateCookies = true): AuthSession {
  return { mode: "supabase", user: remoteUser(user), client, session, updateCookies };
}

export async function authenticate(request: Request): Promise<AuthSession | null> {
  if (storageMode() === "sqlite") {
    const token = readCookie(request, localCookie);
    const user = token ? localLookup(token) : null;
    return user && token ? { mode: "sqlite", user: { ...user, guest: user.email === null }, token } : null;
  }
  const accessToken = readCookie(request, accessCookie);
  const refreshToken = readCookie(request, refreshCookie);
  if (!accessToken || !refreshToken) return null;
  const identity = await authenticateRemote(accessToken, refreshToken);
  if (!identity) return null;
  const session = remoteSession(identity.client, identity.session, identity.user,
    identity.session.access_token !== accessToken || identity.session.refresh_token !== refreshToken);
  if (session.user.email && !session.user.guest &&
    isConversionProofValid(readCookie(request, convertCookie), session.user.id, session.user.email)
  ) {
    session.user.conversionPending = true;
  }
  return session;
}

export function applyAuthCookies(response: Response, request: Request, session: AuthSession | null): Response {
  if (session?.mode === "supabase" && session.updateCookies) {
    setCookie(response, request, accessCookie, session.session.access_token, remoteMaxAge);
    setCookie(response, request, refreshCookie, session.session.refresh_token, remoteMaxAge);
  }
  return response;
}

export function applyAuthOutcome(response: Response, request: Request, outcome: AuthOutcome): Response {
  if (outcome.clear) {
    [localCookie, accessCookie, refreshCookie, convertCookie].forEach((name) => setCookie(response, request, name, "", 0));
    return response;
  }
  if (outcome.proof !== undefined) {
    setCookie(response, request, convertCookie, outcome.proof ?? "", outcome.proof ? 86400 : 0);
  }
  if (outcome.session?.mode === "sqlite") {
    const token = outcome.session.token;
    if (token !== readCookie(request, localCookie)) {
      setCookie(response, request, localCookie, token, localSessionMaxAge);
    }
  }
  return applyAuthCookies(response, request, outcome.session);
}

async function actLocal(action: AuthAction, current: AuthSession | null): Promise<AuthOutcome> {
  if (action.action === "guest" && current) return { session: current };
  if (action.action === "logout") {
    if (current?.mode === "sqlite") localLogout(current.token);
    return { session: null, clear: true };
  }
  limitLocalAuth(action.action);
  if (action.action === "delete") {
    if (!current) throw new ApiError(401, "unauthenticated", "Entre para excluir seu perfil.");
    if (current.user.email) limitLocalAuth("delete", current.user.email);
    await localDelete(current.user, action.password);
    return { session: null, clear: true };
  }

  let next;
  if (action.action === "guest") {
    next = localGuest();
  } else {
    limitLocalAuth(action.action, action.email);
    if (action.action === "register") {
      if (current && !current.user.guest) throw new ApiError(409, "already_signed_in", "Você já está em uma conta.");
      next = await localRegister(action.email, action.password, current?.user.id);
    } else {
      next = await localLogin(action.email, action.password, current?.mode === "sqlite" ? current.token : undefined);
    }
  }
  return { session: { mode: "sqlite", user: { id: next.id, email: next.email, guest: next.email === null }, token: next.token } };
}

async function actRemote(request: Request, action: AuthAction, current: AuthSession | null): Promise<AuthOutcome> {
  const existing = current?.mode === "supabase" ? current : null;
  if (action.action === "guest" && existing) return { session: existing };
  if (action.action === "logout") {
    if (existing) {
      const { error } = await existing.client.auth.signOut({ scope: "local" });
      if (error) throw remoteAuthError(error, "encerrar a sessão");
    }
    return { session: null, clear: true };
  }
  if (action.action === "delete") {
    if (!existing) throw new ApiError(401, "unauthenticated", "Entre para excluir seu perfil.");
    if (!existing.user.guest) {
      if (!existing.user.email || !action.password) {
        throw new ApiError(401, "invalid_credentials", "Digite a senha da conta para confirmar a exclusão.");
      }
      const checkClient = supabaseClient();
      const attempt = await checkClient.auth.signInWithPassword({ email: existing.user.email, password: action.password });
      if (attempt.error) throw remoteAuthError(attempt.error, "confirmar a senha");
      if (attempt.data.session) {
        const { error } = await checkClient.auth.signOut({ scope: "local" });
        if (error) throw remoteAuthError(error, "encerrar a sessão de verificação");
      }
      if (attempt.data.user?.id !== existing.user.id) throw new ApiError(401, "invalid_credentials", "A conta não confere.");
    }
    const { error } = await supabaseClient(true).auth.admin.deleteUser(existing.user.id);
    if (error) throw remoteAuthError(error, "excluir a conta");
    return { session: null, clear: true };
  }

  if (action.action === "register" && existing) {
    let confirmedUser: User | undefined;
    let proof: string | undefined;
    if (existing.user.guest) {
      proof = conversionProof(existing.user.id, action.email);
      const update = await existing.client.auth.updateUser({ email: action.email }, { emailRedirectTo: registrationRedirect() });
      if (update.error) throw remoteAuthError(update.error, "vincular o e-mail");
      confirmedUser = update.data.user;
      if (confirmedUser.is_anonymous) {
        return { session: existing, proof, notice: "Confirme o e-mail. Depois, volte a esta tela e repita o cadastro para definir a senha." };
      }
    } else if (
      existing.user.email !== action.email ||
      !isConversionProofValid(readCookie(request, convertCookie), existing.user.id, action.email)
    ) {
      throw new ApiError(409, "already_signed_in", "Você já está em uma conta.");
    }

    const update = await existing.client.auth.updateUser({ password: action.password });
    if (update.error) throw remoteAuthError(update.error, "definir a senha");
    const refreshed = await existing.client.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session || !refreshed.data.user) {
      return {
        session: { ...existing, user: remoteUser(update.data.user) }, proof: null,
        notice: "Senha definida. Caso sua sessão expire, entre com o e-mail e a nova senha.",
      };
    }
    return { session: remoteSession(existing.client, refreshed.data.session, refreshed.data.user), proof: null };
  }

  const client = supabaseClient();
  const options = { captchaToken: action.captchaToken };
  const result = action.action === "guest"
    ? await client.auth.signInAnonymously({ options })
    : action.action === "login"
      ? await client.auth.signInWithPassword({ email: action.email, password: action.password, options })
      : await client.auth.signUp({
        email: action.email, password: action.password, options: { ...options, emailRedirectTo: registrationRedirect() },
      });
  if (result.error) throw remoteAuthError(result.error, "iniciar a sessão");
  if (!result.data.session || !result.data.user) {
    return { session: null, notice: "Confira seu e-mail para confirmar o cadastro e então entre com a senha escolhida." };
  }
  return { session: remoteSession(client, result.data.session, result.data.user), proof: null };
}

export async function runAuthAction(request: Request, action: AuthAction, current: AuthSession | null): Promise<AuthOutcome> {
  return storageMode() === "supabase" ? actRemote(request, action, current) : actLocal(action, current);
}
