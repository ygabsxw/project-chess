export type Provider = 'chesscom' | 'lichess';
export type GameSource = Provider | 'pgn';
export type GameColor = 'w' | 'b';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';

export type GameMove = {
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
  /** Remaining time after the move, when the source supplies it. */
  clockMs?: number;
};

/** An imported, finished, standard chess game with a legally reconstructed main line. */
export type Game = {
  id: string;
  provider: GameSource;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  ratingMoment?: 'before' | 'after' | 'unknown';
  color: GameColor;
  result: GameResult;
  speed: string;
  endedAt: string | null;
  playedOn?: string;
  rated?: boolean;
  timeControl?: string;
  termination?: string;
  opening?: string;
  eco?: string;
  url?: string;
  pgn: string;
  initialFen: string;
  moves: GameMove[];
  favorite?: boolean;
  tags?: string[];
  notes?: string;
  accountIds?: string[];
};

export type SyncDirection = 'recent' | 'older';

export type SkippedGames = {
  invalid: number;
  unsupported: number;
  unfinished: number;
};

export type SyncPage = {
  games: Game[];
  cursor: string;
  hasMore: boolean;
  skipped: SkippedGames;
};

export type ProviderProfile = {
  id: string;
  handle: string;
};
