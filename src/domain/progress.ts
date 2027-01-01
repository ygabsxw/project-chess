import { engineVersion } from "./engine";
import type { Game } from "./game";
import { accuracy, expectation, METRIC_VERSION, type Decision } from "./review";
import type { Report } from "./runs";

export type Evidence = {
  label: string;
  count: number;
  errors: number;
  accuracy: number | null;
  examples: { gameId: string; runId: string; ply: number }[];
};

type Observation = { gameId: string; runId: string; decision: Decision };

const PHASES = ["Abertura", "Meio-jogo", "Final"];
const SKILLS = ["Abertura", "Tática", "Estratégia", "Defesa", "Finais", "Tempo"];
const ADVANTAGE_THRESHOLD = 0.8;

/** Bounds and grid labels on the same scale as the plotted observations. */
export function trendScale(min: number, max: number, precision: boolean) {
  const target = Math.max(1, (max - min) / 4);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 5, 10].find((size) => size * magnitude >= target) ?? 10) * magnitude;
  const padding = min === max ? step * 2 : 0;
  const bottom = Math.max(0, Math.floor((min - padding) / step) * step);
  const upper = Math.ceil((max + padding) / step) * step;
  const top = precision ? Math.min(100, upper) : upper;
  const ticks = Array.from({ length: 1 + Math.floor((top - bottom) / step) }, (_, i) => bottom + i * step);
  if (ticks.at(-1) !== top) ticks.push(top);
  return { top, bottom, ticks };
}

function ownWin(game: Game): boolean {
  return game.result === (game.color === "w" ? "1-0" : "0-1");
}

function isError(decision: Decision): boolean {
  return decision.category === "Erro" || decision.category === "Erro crítico";
}

function eligible(decision: Decision): boolean {
  return decision.reliable && !decision.forced
    && Number.isFinite(decision.loss) && decision.loss >= 0 && decision.loss <= 1;
}

function latestCompleted(games: Map<string, Game>, reports: Report[]): Map<string, Report> {
  const byGame = new Map<string, Report>();
  for (const report of reports) {
    const game = games.get(report.gameId);
    if (!game || report.status !== "completed" || report.metric !== METRIC_VERSION || report.engine !== engineVersion) {
      continue;
    }
    if (report.progress !== game.moves.length || report.decisions.length !== game.moves.length
      || !report.decisions.every((decision, i) => decision.ply === i + 1)) continue;
    const previous = byGame.get(report.gameId);
    if (!previous || report.at > previous.at || (report.at === previous.at && report.id > previous.id)) {
      byGame.set(report.gameId, report);
    }
  }
  return byGame;
}

function group(
  buckets: Map<string, Observation[]>, label: string, observation: Observation,
) {
  const bucket = buckets.get(label);
  if (bucket) bucket.push(observation);
  else buckets.set(label, [observation]);
}

function evidence(label: string, sample: Observation[]): Evidence {
  const decisions = sample.map(({ decision }) => decision);
  return {
    label,
    count: sample.length,
    errors: decisions.filter(isError).length,
    accuracy: accuracy(decisions),
    examples: [...sample]
      .sort((a, b) => b.decision.loss - a.decision.loss || a.decision.ply - b.decision.ply
        || a.gameId.localeCompare(b.gameId))
      .slice(0, 3)
      .map(({ gameId, runId, decision }) => ({ gameId, runId, ply: decision.ply })),
  };
}

function clockPressureLimit(game: Game): number | undefined {
  if (game.speed === "daily" || game.speed === "correspondence") return undefined;
  // PGN single-period TimeControl in seconds, with optional Fischer increment.
  const control = /^(\d{1,5})(?:\+(\d{1,4}))?$/u.exec(game.timeControl?.trim() ?? "");
  if (!control) return undefined;
  const base = Number(control[1]);
  const increment = Number(control[2] ?? 0);
  if (base < 1 || base > 14_400 || increment > 120) return undefined;
  return 1000 * Math.max(6, Math.min(30, 0.08 * base), 2 * increment);
}

function underClockPressure(game: Game, ply: number, limit: number): boolean {
  // The last recorded move by the same color shows the time available to start this decision.
  const previousClock = game.moves[ply - 3]?.clockMs;
  return previousClock !== undefined && Number.isSafeInteger(previousClock)
    && previousClock >= 0 && previousClock <= limit;
}

export function summarize(games: Game[], reports: Report[]) {
  const gamesById = new Map(games.map((game) => [game.id, game]));
  const completed = latestCompleted(gamesById, reports);
  const phases = new Map<string, Observation[]>();
  const skills = new Map<string, Observation[]>();
  const openings = new Map<string, Observation[]>();
  const sample: Decision[] = [];
  const conversion = { won: 0, total: 0 };
  let wins = 0;
  let draws = 0;
  let losses = 0;

  for (const game of gamesById.values()) {
    const won = ownWin(game);
    if (won) wins++;
    else if (game.result === "1/2-1/2") draws++;
    else losses++;

    const report = completed.get(game.id);
    if (!report) continue;
    const opening = game.opening?.trim() || game.eco?.trim();
    const pressureLimit = clockPressureLimit(game);
    let hadAdvantage = false;

    for (const decision of report.decisions) {
      const before = game.moves[decision.ply - 2]?.fen ?? game.initialFen;
      if (!eligible(decision) || decision.side !== game.color || before.split(" ")[1] !== game.color) continue;
      const observation = { gameId: game.id, runId: report.id, decision };
      sample.push(decision);
      group(phases, decision.phase, observation);
      group(skills, decision.theme, observation);
      if (opening && decision.phase === "Abertura") group(openings, opening, observation);
      if (pressureLimit !== undefined && underClockPressure(game, decision.ply, pressureLimit)) {
        group(skills, "Tempo", observation);
      }
      hadAdvantage ||= expectation(decision.best.score, game.color) >= ADVANTAGE_THRESHOLD;
    }
    if (hadAdvantage) {
      conversion.total++;
      if (won) conversion.won++;
    }
  }

  const valid = sample.length;
  return {
    wins, draws, losses,
    analyzed: completed.size,
    accuracy: accuracy(sample),
    valid,
    errorsPer100: valid ? 100 * sample.filter(isError).length / valid : null,
    meanLoss: valid ? sample.reduce((sum, decision) => sum + decision.loss, 0) / valid : null,
    phases: PHASES.map((label) => evidence(label, phases.get(label) ?? [])),
    skills: SKILLS.map((label) => evidence(label, skills.get(label) ?? [])),
    openings: Array.from(openings, ([label, items]) => evidence(label, items))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR")),
    conversion,
  };
}

/** Compare only actual decisions after the first successful unaided practice per theme. */
export function transfer(games:Game[], reports:Report[], attempts:{at:string;theme:string;correct:boolean;help:boolean}[]){
 const first=new Map<string,string>()
 for(const a of attempts){
 if(a.correct&&!a.help&&a.theme&&(!first.has(a.theme)||a.at<first.get(a.theme)!))first.set(a.theme,a.at)
 }
 const completed=latestCompleted(new Map(games.map(g=>[g.id,g])),reports)
 const seen=new Map<string,Observation[]>()
 for(const g of games){
 if(!g.endedAt)continue
 const report=completed.get(g.id)
 if(!report)continue
 for(const d of report.decisions){
 const at=first.get(d.theme)
 if(!at||at>=g.endedAt||!eligible(d)||d.side!==g.color)continue
 group(seen,d.theme,{gameId:g.id,runId:report.id,decision:d})
 }
 }
 return [...seen].map(([theme,observations])=>evidence(theme,observations))
}
