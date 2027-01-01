import type { Provider } from "../../domain/game";
import { ApiError } from "../auth-http";

export function invalidProviderData() {
  return new ApiError(502, "invalid_data", "O serviço retornou dados que não puderam ser lidos. Tente sincronizar novamente.");
}

function retryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  const seconds = /^\d+$/u.test(value) ? Number(value) : (Date.parse(value) - now) / 1000;
  return Number.isFinite(seconds) ? Math.min(86400, Math.max(0, Math.ceil(seconds))) : 0;
}

type ProviderState = { busy: boolean; next: number };
type RateWindow = { calls: number; expires: number };

export class ProviderHttp {
  private states: Record<Provider, ProviderState> = {
    chesscom: { busy: false, next: 0 },
    lichess: { busy: false, next: 0 },
  };

  private owners = new Map<string, RateWindow>();

  constructor(
    private readonly transport: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async serial<T>(provider: Provider, owner: string, task: () => Promise<T>): Promise<T> {
    const state = this.states[provider];
    const now = this.now();
    if (state.next > now) {
      const seconds = Math.ceil((state.next - now) / 1000);
      throw new ApiError(429, "rate_limited", "Aguarde " + seconds + " s antes de tentar sincronizar novamente.", seconds);
    }
    if (state.busy) {
      throw new ApiError(409, "provider_busy", "Há outra sincronização usando esta origem. Tente em instantes.", 2);
    }

    for (const [key, window] of this.owners) if (window.expires <= now) this.owners.delete(key);
    const key = provider + ":" + owner;
    const window = this.owners.get(key) ?? { calls: 0, expires: now + 60000 };
    if (window.calls >= 30 || (this.owners.size >= 2000 && !this.owners.has(key))) {
      const seconds = Math.ceil((window.expires - now) / 1000);
      throw new ApiError(429, "rate_limited", "Aguarde " + seconds + " s antes de tentar sincronizar novamente.", seconds);
    }
    window.calls++;
    this.owners.set(key, window);

    state.busy = true;
    try {
      return await task();
    } finally {
      state.busy = false;
    }
  }

  async request(provider: Provider, url: URL, signal?: AbortSignal, headers?: HeadersInit): Promise<Response> {
    const requestHeaders = new Headers(headers);
    const uaContact = process.env.CHESS_SYNC_CONTACT;
    requestHeaders.set("User-Agent", "Project-Chess/0.1" + (uaContact && /^[\x20-\x7e]{1,160}$/u.test(uaContact) ? " (" + uaContact + ")" : ""));
    requestHeaders.set("Accept", requestHeaders.get("Accept") ?? "application/json");
    const timeout = AbortSignal.timeout(20000);
    let response: Response;
    try {
      response = await this.transport(url, {
        cache: "no-store",
        redirect: "manual",
        headers: requestHeaders,
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      });
    } catch {
      throw new ApiError(502, "network", "Não foi possível consultar a origem. Verifique a conexão e tente novamente.");
    }

    if (response.ok || response.status === 304) return response;

    await response.body?.cancel().catch(() => undefined);
    if (response.status === 429 || response.status === 503) {
      const minimum = provider === "lichess" && response.status === 429 ? 60 : 15;
      const seconds = Math.max(minimum + Math.floor(Math.random() * 3), retryAfter(response.headers.get("Retry-After"), this.now()));
      this.states[provider].next = this.now() + seconds * 1000;
      throw new ApiError(response.status, "rate_limited", "A origem pediu uma pausa. Aguarde " + seconds + " s antes de tentar novamente.", seconds);
    }
    if (response.status === 404 || response.status === 410) {
      throw new ApiError(404, "not_found", "A origem não encontrou este perfil ou histórico. Confira o nome público informado.");
    }
    if (response.status >= 300 && response.status < 400) {
      throw new ApiError(409, "provider_redirect", "A origem mudou o endereço do perfil. Confira o nome público atual.");
    }
    throw new ApiError(502, "provider_unavailable", "O histórico está indisponível na origem. Tente sincronizar novamente.");
  }
}

export async function* decodedChunks(response: Response, limit: number): AsyncIterable<string> {
  if (!response.body) throw invalidProviderData();
  const stream = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        throw new ApiError(502, "response_too_large", "A resposta da origem excedeu o limite de importação. Exporte os jogos em PGN e importe partes menores.");
      }
      yield decoder.decode(value, { stream: true });
    }
    const rest = decoder.decode();
    if (rest) yield rest;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw invalidProviderData();
  } finally {
    await stream.cancel().catch(() => undefined);
    stream.releaseLock();
  }
}

export async function readText(response: Response, limit: number): Promise<string> {
  let result = "";
  for await (const chunk of decodedChunks(response, limit)) result += chunk;
  return result;
}

export function decodeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw invalidProviderData();
  }
}

export async function readJson(response: Response, limit: number): Promise<unknown> {
  return decodeJson(await readText(response, limit));
}
