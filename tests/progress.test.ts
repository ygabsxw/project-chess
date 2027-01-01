import assert from "node:assert/strict";
import test from "node:test";
import { example } from "../src/domain/base";
import { engineVersion } from "../src/domain/engine";
import type { Game } from "../src/domain/game";
import { summarize, transfer, trendScale } from "../src/domain/progress";
import { METRIC_VERSION, type Decision } from "../src/domain/review";
import type { Report } from "../src/domain/runs";

test("a escala rotula as linhas da grade, inclusive com pontuação constante", () => {
  assert.deepEqual(trendScale(688, 704, false), {
    bottom: 685, top: 705, ticks: [685, 690, 695, 700, 705],
  });
  assert.deepEqual(trendScale(100, 100, true), {
    bottom: 98, top: 100, ticks: [98, 99, 100],
  });
  assert.ok(trendScale(688, 688, false).top > 688);
});

function game(id: string, fields?: Partial<Game>): Game {
  return { ...example, id, ...fields };
}

function report(game: Game, overrides: Record<number, Partial<Decision>> = {}, fields?: Partial<Report>): Report {
  return {
    id: game.id + "-run",
    gameId: game.id,
    preset: "Rápida",
    status: "completed",
    engine: engineVersion,
    metric: METRIC_VERSION,
    progress: game.moves.length,
    at: "2027-01-01T10:00:00Z",
    started: "2027-01-01T09:59:00Z",
    decisions: game.moves.map((move, index) => {
      const fixtureLine = { pv: [move.uci], score: { cp: 0 }, depth: 9, nodes: 5000 };
      const ply = index + 1;
      return {
        ply,
        side: (game.moves[index - 1]?.fen ?? game.initialFen).split(" ")[1] === "b" ? "b" : "w",
        best: fixtureLine,
        played: fixtureLine,
        alternatives: [],
        loss: 0.02,
        category: "Muito bom",
        phase: "Abertura",
        theme: "Abertura",
        reliable: true,
        forced: false,
        explanation: "Exemplo sintético de agregação.",
        ...overrides[ply],
      };
    }),
    ...fields,
  };
}

test("sem revisões elegíveis, evolução preserva resultados e deixa as métricas vazias", () => {
  const owned = game("me", { color: "w" });
  const summary = summarize([owned], [report(owned, {}, { status: "partial" })]);

  assert.equal(summary.wins, 1);
  assert.equal(summary.analyzed, 0);
  assert.equal(summary.valid, 0);
  assert.equal(summary.meanLoss, null);
  assert.equal(summary.accuracy, null);
  assert.equal(summary.errorsPer100, null);
  assert.ok(summary.phases.every((item) => item.count === 0 && item.accuracy === null));
  assert.ok(summary.skills.every((item) => item.count === 0 && item.accuracy === null));
  assert.deepEqual(summary.openings, []);
});

test("agrega decisões próprias com mesma versão, sem forçadas ou inconclusivas", () => {
  const owned = game("w", { color: "w" });
  const lost = game("b", { color: "b" });
  const draw = game("draw", { result: "1/2-1/2" });
  const summaries = summarize([owned, lost, draw], [
    report(owned, {
      1: { loss: 0.04, category: "Sólido" },
      2: { loss: 0.9, category: "Erro crítico" },
      3: { loss: 0.22, category: "Erro", phase: "Meio-jogo", theme: "Defesa" },
      5: { forced: true },
      7: { reliable: false },
    }),
    report(lost, {
      2: { loss: 0.34, category: "Erro crítico" },
      4: { reliable: false },
      6: { forced: true },
    }),
  ]);

  assert.deepEqual([summaries.wins, summaries.draws, summaries.losses], [1, 1, 1]);
  assert.equal(summaries.analyzed, 2);
  assert.equal(summaries.valid, 3);
  assert.equal(summaries.accuracy, 80);
  assert.equal(summaries.errorsPer100, 200 / 3);
  assert.ok(Math.abs(summaries.meanLoss! - 0.20) < 1e-12);
  assert.deepEqual(summaries.skills.find(({ label }) => label === "Defesa")?.examples, [{ gameId: "w", runId: "w-run", ply: 3 }]);
  assert.deepEqual(summaries.openings.map(({ label, count }) => ({ label, count })), [
    { label: "Mate pastor", count: 2 },
  ]);
});

test("reanálises não duplicam posições e revisões incompatíveis são ignoradas", () => {
  const owned = game("me");
  const current = report(owned);
  const old = report(owned, { 2: { loss: 1 } }, { id: "old", at: "2026-12-31T10:00:00Z" });
  const staleMetric = report(owned, {}, { metric: "older", at: "2027-04-01T10:00:00Z" });
  const staleEngine = report(owned, {}, { engine: "older", at: "2027-04-01T10:00:00Z" });
  const invalidSequence = report(owned, { 3: { ply: 2 } }, { at: "2027-02-01T10:00:00Z" });
  const corrupt = report(owned, {}, { at: "2027-03-01T10:00:00Z", progress: 5 });
  const unrelated = report(game("other"));

  const summary = summarize([owned, owned], [old, staleMetric, staleEngine, current, invalidSequence, corrupt, unrelated]);

  assert.equal(summary.analyzed, 1);
  assert.equal(summary.losses, 1);
  assert.equal(summary.valid, 3);
  assert.equal(summary.accuracy, 98);
});

test("aproveitamento de vantagem tem denominador por jogo e perspectiva do jogador", () => {
  const win = game("win", { color: "w" });
  const loss = game("loss", { color: "b" });
  const noAdvantage = game("neutral");
  const advantage = (cp: number) => ({ pv: [], score: { cp }, depth: 9, nodes: 5000 });
  const summary = summarize([win, loss, noAdvantage], [
    report(win, { 1: { best: advantage(400) }, 3: { best: advantage(580) } }),
    report(loss, { 2: { best: advantage(-500) } }),
    report(noAdvantage, { 1: { best: advantage(600) }, 2: { best: advantage(600) } }),
  ]);

  assert.deepEqual(summary.conversion, { won: 1, total: 2 });
});

test("pressão de tempo usa relógio anterior da mesma cor e respeita incremento e modalidade", () => {
  const clocks = [30000, 1000, 10000, undefined, undefined, 1000, 0];
  const timed = game("timed", {
    color: "w",
    speed: "blitz",
    timeControl: "180+5",
    moves: example.moves.map((move, index) => ({ ...move, clockMs: clocks[index] })),
  });
  const increment = game("increment", { ...timed, id: "increment", timeControl: "60+20" });
  const daily = game("daily", { ...timed, id: "daily", speed: "daily", timeControl: "180+5" });
  const missingControl = game("missing", { ...timed, id: "missing", timeControl: undefined });
  const summary = summarize([timed, increment, daily, missingControl], [
    report(timed, { 5: { loss: 0.32, category: "Erro crítico" } }),
    report(increment),
    report(daily),
    report(missingControl),
  ]);
  const time = summary.skills.find(({ label }) => label === "Tempo");

  assert.equal(time?.count, 3);
  assert.equal(time?.errors, 1);
  assert.deepEqual(time.examples, [
    { gameId: "timed", runId: "timed-run", ply: 5 }, { gameId: "increment", runId: "increment-run", ply: 3 }, { gameId: "increment", runId: "increment-run", ply: 5 },
  ]);
});

test('transferência só considera partidas datadas após prática autônoma',()=>{
 const all=[game('before',{endedAt:'2026-01-02T03:00:00.000Z'}),game('later',{endedAt:'2026-01-05T03:00:00.000Z'}),game('undated')]
 const reports=all.map(g=>report(g))
 const attempt={at:'2026-01-03T03:00:00.000Z',theme:'Abertura',correct:true,help:false}
 assert.equal(transfer(all,reports,[attempt])[0].count,3)
 assert.deepEqual(transfer(all,reports,[{...attempt,help:true}]),[])
})
