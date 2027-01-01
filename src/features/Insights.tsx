import { usePlan } from './plan'
import { useState } from 'react'
import { ChevronRight, Play, Pause } from 'lucide-react'
import { type Decision, expectation, accuracy, critical, formatScore, sanLine } from '@/domain/review'
import { type Report } from '@/domain/runs'
import { download } from '@/domain/base'
import { exportAnnotatedPgn } from '@/domain/pgn'
import type { Game } from '@/domain/game'
import { useApp } from './store'
import { Presets } from './analysis'
import MoveBadge from '@/components/MoveBadge'
export function Chart({ run, ply, seek, variation }: { run: Report; ply: number; seek: (n: number) => void; variation?: boolean }) {
  const points = [run.decisions[0].best, ...run.decisions.map((d) => d.played)]
  const value = (i: number) => 100 * (1 - expectation(points[i].score, 'w'))
  const trace = points.map((_, i) => (i * 100) / (points.length - 1) + ',' + value(i)).join(' ')
  return (
    <div className="chart">
      <div className="between">
        <small>{variation ? 'Partida · avaliação das brancas' : 'Avaliação das brancas'}</small>
        <b>{points[ply] && formatScore(points[ply].score)}</b>
      </div>
      <div className="plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points={'0,100 ' + trace + ' 100,100'} fill="#f5f4e6" />
          <polyline
            points={trace}
            fill="none"
            stroke="#729780"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <path d="M0 50H100" stroke="#82988c" strokeDasharray="1 1" />
        </svg>
        {points.map((v, i) => (
          <button
            type="button"
            key={i}
            aria-label={'Posição ' + i + ' · ' + formatScore(v.score)}
            title={i + ' · ' + formatScore(v.score)}
            aria-current={ply === i}
            onClick={() => seek(i)}
          />
        ))}
      </div>
    </div>
  )
}
type Props = {
  game: Game
  run?: Report
  ply: number
  seek: (n: number) => void
  variant: (ply: number, pv: string[]) => void
  guide: (d: Decision) => void
  choose: (id: string) => void
  original: boolean
  toggleOriginal: (original: boolean) => void
}
export default function Insights({ game: g, run, ply, seek, variant, guide, choose, original, toggleOriginal }: Props) {
  const { analysis, profile } = useApp()
  const [preset, pick] = useState(profile.preset || 'Rápida')
  const { personal } = usePlan()
  const exercise = personal.find((t) => t.gameId === g.id && (!ply || t.ply === ply))
  const busy = analysis.current === g.id
  const history = analysis.all.filter((r) => r.gameId === g.id)
  const done = run?.status === 'completed'
  const decisions = run?.decisions || []
  const base = decisions[ply - 1]
  const deeper = base?.deeper
  const d = deeper && !original ? deeper : base
  const own = decisions.filter((d) => d.side === g.color && !d.forced && d.reliable)
  const highlights = critical(own)
  const good = own.find((d) => d.best.pv[0] === d.played.pv[0])
  const detail = d && (
    <div className="stack">
      {deeper && (
        <>
          <small>
            {original ? run?.preset : 'Profunda'} · O gráfico e a precisão usam a análise original.
          </small>
          <button className="plain" onClick={() => toggleOriginal(!original)}>
            {original ? 'Mostrar aprofundamento' : 'Mostrar análise original'}
          </button>
        </>
      )}
      <div className="between">
        <h4 className="moveHeading">
          {g.moves[ply - 1].san} <MoveBadge category={d.category} />
        </h4>
        <small>{d.phase}</small>
      </div>
      <p>{d.explanation}</p>
      {[d.best, d.played, ...d.alternatives]
        .filter((v, i, a) => a.findIndex((x) => x.pv[0] === v.pv[0]) === i)
        .map((l, i) => (
          <div key={l.pv[0]}>
            <small>
              {!i ? 'Melhor linha' : l.pv[0] === d.played.pv[0] ? 'Como foi jogado' : 'Alternativa'} ·{' '}
              {formatScore(l.score)} para as brancas
            </small>
            <div className="moves">
              {sanLine(g.moves[ply - 2]?.fen || g.initialFen, l.pv)
                .slice(0, 6)
                .map((san, j) => (
                  <button key={j} onClick={() => variant(ply - 1, l.pv.slice(0, j + 1))}>
                    {san}
                  </button>
                ))}
            </div>
          </div>
        ))}
      <div className="actions">
        <button className="outline" onClick={() => guide(d)}>
          Tentar posição
        </button>
        {done && (
          <button
            className="plain"
            disabled={!!analysis.current}
            onClick={() => {
              toggleOriginal(false)
              void analysis.run(g, run.preset, run, ply)
            }}
          >
            Aprofundar lance
          </button>
        )}
      </div>
      <details>
        <summary>Detalhes do motor</summary>
        <small>
          Profundidade {d.best.depth} / {d.played.depth} · {d.best.nodes} nós na busca principal ·{' '}
          {d.reliable
            ? 'Perda estimada de ' + (d.loss * 100).toFixed(1) + ' p.p.'
            : 'Sem comparação segura'}
          .{' '}
          {d.best.score.cp != null && d.played.score.cp != null
            ? 'Centipeões para as brancas ' + d.best.score.cp + ' / ' + d.played.score.cp + '.'
            : ''}
        </small>
      </details>
    </div>
  )
  const controls = (
    <div className="stack">
      <Presets value={preset} onChange={pick} />
      <button
        disabled={!!analysis.current}
        onClick={() => {
          choose('')
          void analysis.run(g, preset)
        }}
      >
        <Play />
        {run ? 'Nova análise' : 'Analisar com Stockfish'}
      </button>
      <small>
        Processamento neste dispositivo. A análise profunda pode levar vários minutos. Mantenha a aba
        aberta.
      </small>
      {history.length > 1 && (
        <label>
          Análises salvas
          <select value={run?.id} onChange={(e) => choose(e.target.value)}>
            {history.map((h) => (
              <option key={h.id} value={h.id}>
                {h.preset} · {new Date(h.at).toLocaleString('pt-BR')} · {h.progress} lances
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
  return (
    <>
      {busy || (run && !done) ? (
        <div className="stack">
          <label>
            {busy ? 'Analisando' : 'Análise interrompida'} · {decisions.length} de {g.moves.length}
            <progress max={g.moves.length} value={decisions.length} />
          </label>
          {busy ? (
            <button className="outline" onClick={analysis.stop}>
              <Pause />
              Pausar análise
            </button>
          ) : (
            run && (
              <button disabled={!!analysis.current} onClick={() => analysis.run(g, run.preset, run)}>
                Retomar análise
              </button>
            )
          )}
        </div>
      ) : null}
      {done && (
        <div className="between">
          {(['w', 'b'] as const).map((color) => {
            const group = decisions.filter((d) => d.side === color && d.reliable && !d.forced)
            return (
              <div key={color}>
                <small>
                  {color === 'w' ? 'Brancas' : 'Pretas'} · {group.length} válidos
                </small>
                <h3>{group.length ? accuracy(group)!.toFixed(1) + '%' : '—'}</h3>
              </div>
            )
          })}
        </div>
      )}
      {done && !ply && (
        <>
          <div>
            <h4>Momentos da sua partida</h4>
            {good && (
              <button className="plain" onClick={() => seek(good.ply)}>
                Acerto · {g.moves[good.ply - 1].san}
                <ChevronRight />
              </button>
            )}
            {highlights.map((item) => (
              <a
                key={item.ply}
                className="item"
                href={'#review/' + g.id + '/' + item.ply + '/' + run.id}
                onClick={(e) => {
                  e.preventDefault()
                  seek(item.ply)
                }}
              >
                <b>{g.moves[item.ply - 1].san}</b>
                <span className="grow">
                  {item.category} · {item.theme}
                </span>
                <ChevronRight />
              </a>
            ))}
            {!highlights.length && <p>Sem erros críticos confirmados nas suas decisões analisadas.</p>}
          </div>
          {highlights.length > 0 && <button onClick={() => guide(highlights[0])}>Revisão guiada</button>}
        </>
      )}
      {exercise && done && (
        <a className="button" href={'#train/' + exercise.id}>
          Treinar meu erro
        </a>
      )}
      {done && (!ply || d?.reliable) && (
        <a
          className="more"
          href={'#coach/' + g.id + '/' + ply + '/' + run.id + (deeper && !original ? '/deep' : '')}
        >
          Perguntar ao professor <ChevronRight />
        </a>
      )}
      {detail}
      {!busy &&
        (run ? (
          <details>
            <summary>Precisão e opções da análise</summary>
            <div className="stack">
              <p>
                Precisão própria na versão {run.metric} · {run.preset}. Calculamos 100 × (1 − perda média
                de expectativa). A estimativa usa uma curva logística de escala 250 centipeões. Excluímos
                lances forçados e inconclusivos.
              </p>
              {['Abertura', 'Meio-jogo', 'Final'].map((phase) => {
                const group = own.filter((x) => x.phase === phase)
                return group.length ? (
                  <small key={phase}>
                    {phase} · {group.length} decisões · {accuracy(group)!.toFixed(1)}%
                  </small>
                ) : null
              })}
              <button
                className="outline"
                onClick={() =>
                  download(
                    g.id + '-anotado.pgn',
                    exportAnnotatedPgn(
                      g,
                      Object.fromEntries(
                        decisions.map((x) => [x.ply, x.category + '. ' + x.explanation]),
                      ),
                    ),
                  )
                }
              >
                Baixar PGN anotado
              </button>
              {controls}
            </div>
          </details>
        ) : (
          controls
        ))}
    </>
  )
}
