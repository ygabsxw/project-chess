import { z } from "zod";
import { PgnError, parsePgn } from "../../domain/pgn";
import type { Game, GameColor, GameResult, SkippedGames } from "../../domain/game";
import { handleFormat } from "../../domain/profile";
import { ApiError } from "../auth-http";
import { invalidProviderData } from "./http";

export const handleSchema = z.string().trim().regex(handleFormat);
export const millisSchema = z.number().int().min(0).max(8.64e15);
export const PAGE_BYTES = 1400 * 1024;
export const PAGE_SIZE = 16;
export const emptySkipped = (): SkippedGames => ({ invalid: 0, unsupported: 0, unfinished: 0 });

export function chooseSide(handle: string, white: string, black: string): GameColor | undefined {
  const lower = handle.toLowerCase();
  if (white.toLowerCase() === lower) return "w";
  if (black.toLowerCase() === lower) return "b";
  return undefined;
}

export function safeParse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw invalidProviderData();
  return parsed.data;
}

export function decodeCursor<T>(schema: z.ZodType<T>, cursor: string, handle: string): T {
  try {
    const raw = JSON.parse(cursor);
    const parsed = schema.safeParse(raw);
    if (parsed.success && raw.handle === handle.toLowerCase()) return parsed.data;
  } catch {
    // The caller can restart the import from its recent page.
  }
  throw new ApiError(400, "invalid_cursor", "O ponto de sincronização não corresponde a este perfil.");
}

type Metadata = Partial<Game> & Pick<Game, "id" | "provider" | "color" | "pgn">;

export function normalizePgn(metadata: Metadata, skipped: SkippedGames, expectedResult?: GameResult): Game | undefined {
  const { pgn, color } = metadata;
  try {
    const game = parsePgn(pgn, color);
    if (expectedResult && game.result !== expectedResult) {
      skipped.invalid++;
      return undefined;
    }
    const cleanMetadata = Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined));
    return { ...game, ...cleanMetadata } as Game;
  } catch (error) {
    if (!(error instanceof PgnError)) throw error;
    skipped[error.code === "too_large" ? "invalid" : error.code]++;
    return undefined;
  }
}

export function ratingValue(value?: number): number | undefined {
  return value && value > 0 && Number.isSafeInteger(value) ? value : undefined;
}
