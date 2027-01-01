export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export function requestOriginAllowed(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (process.env.CHESS_PUBLIC_ORIGIN) return origin === new URL(process.env.CHESS_PUBLIC_ORIGIN).origin;
  const target = new URL(request.url);
  if (origin === target.origin) return true;

  // Next pode expor localhost em request.url ao receber a requisição em 127.0.0.1.
  const loopback = ["localhost", "127.0.0.1", "[::1]"];
  if (!loopback.includes(target.hostname)) return false;
  try {
    const source = new URL(origin);
    return source.origin === origin && loopback.includes(source.hostname)
      && source.protocol === target.protocol && source.port === target.port
      && source.host === request.headers.get("host");
  } catch {
    return false;
  }
}

export function jsonResponse(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    const response = jsonResponse({ code: error.code, error: error.message }, error.status);
    if (error.retryAfter) response.headers.set("Retry-After", String(error.retryAfter));
    return response;
  }
  return jsonResponse({ code: "storage_unavailable", error: "O armazenamento está indisponível. Tente novamente." }, 503);
}

export async function readRequestJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!requestOriginAllowed(request)) {
    throw new ApiError(403, "origin_denied", "Abra o Project Chess para enviar esta solicitação.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "invalid_content_type", "Envie o conteúdo em formato JSON.");
  }
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new ApiError(413, "payload_too_large", "O volume de dados excede o limite de envio.");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "invalid_json", "Envie um objeto JSON válido.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, "payload_too_large", "O volume de dados excede o limite de envio.");
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "invalid_json", "Envie um objeto JSON válido.");
  } finally {
    reader.releaseLock();
  }
}
