import { useState } from 'react'
import { ArrowUpRight, ChartSpline } from 'lucide-react'
import { transfer, summarize, trendScale, type Evidence } from '@/domain/progress'
import { pace, sources, date, opponent } from '@/domain/base'
import type { Game } from '@/domain/game'
import { complete } from '@/domain/runs'
import { useApp } from './store'
import { Presets } from './analysis'
const fmt = (n: number | null, unit = '%') =>
  n === null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + unit
const when = (g: Game) => g.endedAt || g.playedOn || ''
const ownRating = (g: Game) => (g.color === 'w' ? g.whiteRating : g.blackRating)
function group(g: Game) {
  return [
    g.provider,
    g.speed,
    (g.color === 'w' ? g.white : g.black).toLowerCase(),
    g.ratingMoment || 'unknown',
  ].join('|')
}
function Trend({ values, precision }: {
  values: { game: Game; value: number; runId?: string }[]
  precision: boolean
}) {
  const [picked, pick] = useState('')
  const unit = precision ? '%' : ''
  if (!values.length) return <p>Sem observações neste recorte.</p>
  if (values.length === 1) {
    const { game, value, runId } = values[0]
    return (
      <div className="stack">
        <h2>{fmt(value, unit)}</h2>
        <a className="item" href={'#review/' + game.id + (runId ? '/0/' + runId : '')}>
          <ChartSpline />
          <span className="grow">
            Contra {opponent(game)}
            <small>{date(when(game))}</small>
          </span>
          <ArrowUpRight />
        </a>
        <p>
          Há apenas uma observação. O gráfico de tendência aparece a partir da segunda partida com dados.
        </p>
      </div>
    )
  }
  const min = values.reduce((lowest, v) => Math.min(lowest, v.value), Infinity)
  const max = values.reduce((highest, v) => Math.max(highest, v.value), -Infinity)
  const { top, bottom, ticks } = trendScale(min, max, precision)
  const y = (value: number) => 100 - (100 * (value - bottom)) / (top - bottom)
  const points = values.map(({ value }, i) => [3 + (i * 94) / (values.length - 1), y(value)])
  const selected = values.find(({ game }) => game.id === picked) ?? values.at(-1)!
  return (
    <>
      <div className="between">
        <h2>{fmt(selected.value, unit)}</h2>
        <small>
          {values.length} observações · máximo {fmt(max, unit)}
        </small>
      </div>
      <div className="trendLayout">
        <div className="trendAxis" aria-hidden="true">
          {ticks.map((tick) => <small key={tick} style={{ top: y(tick) + '%' }}>{fmt(tick, unit)}</small>)}
        </div>
        <div className="trend">
          {ticks.map((tick) => <div aria-hidden="true" className="trendGrid" key={tick} style={{ top: y(tick) + '%' }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polyline
              points={points.join(' ')}
              stroke="currentColor"
              strokeWidth="2.5"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {values.map(({ game, value }, i) => {
            const label = date(when(game)) + ' · ' + fmt(value, unit) + ' · ' + opponent(game)
            return (
              <button type="button" key={game.id} className="trendPoint"
                style={{ left: points[i][0] + '%', top: points[i][1] + '%' }}
                title={label} aria-label={label} aria-pressed={game.id === selected.game.id}
                onClick={() => pick(game.id)} />
            )
          })}
        </div>
        <div className="trendDates between">
          <small>{date(when(values[0].game))}</small>
          <small>{date(when(values.at(-1)!.game))}</small>
        </div>
      </div>
      <div className="between trendDetail">
        <small role="status">{date(when(selected.game))} · {fmt(selected.value, unit)} · {opponent(selected.game)}</small>
        <a className="more" href={'#review/' + selected.game.id + (selected.runId ? '/0/' + selected.runId : '')}>
          Abrir partida <ArrowUpRight />
        </a>
      </div>
    </>
  )
}
function Breakdown({ items }: { items: Evidence[] }) {
  return (
    <>
      {items.map((e) => (
        <div key={e.label} className="item">
          <div className="grow">
            <b>{e.label}</b>
            <small>
              {e.count
                ? e.count +
                  ' decisões · ' +
                  e.errors +
                  ' erros · ' +
                  (e.count < 20
                    ? 'amostra pequena'
                    : e.count < 100
                      ? 'amostra moderada'
                      : 'amostra ampla')
                : 'Ainda sem dados'}
            </small>
          </div>
          <strong>{fmt(e.accuracy)}</strong>
          {e.examples.slice(0, 1).map((ex) => (
            <a
              key={ex.gameId}
              className="icon"
              aria-label={'Ver exemplo de ' + e.label}
              href={'#review/' + ex.gameId + '/' + ex.ply + '/' + ex.runId}
            >
              <ArrowUpRight />
            </a>
          ))}
        </div>
      ))}
    </>
  )
}
export default function Progress() {
  const { games, list, analysis, profile, save } = useApp()
  const [key, pick] = useState(''),
    [days, period] = useState(0),
    [color, side] = useState(''),
    [opening, focus] = useState(''),
    [kind, switchChart] = useState('Rating'),
    [preset, choose] = useState(profile.preset || 'Rápida'),
    [strength, setStrength] = useState(0)
  const groups = [...new Map(games.map((g) => [group(g), g])).entries()]
  const current = key || groups[0]?.[0]
  const candidates = games.filter((g) => group(g) === current)
  const filtered = candidates.filter((g) => {
    const other = g.color === 'w' ? g.blackRating : g.whiteRating
    return (
      (!color || g.color === color) &&
      (!days || Date.parse(when(g)) >= Date.now() - days * 86400000) &&
      (!opening || (g.opening || g.eco) === opening) &&
      (!strength || (other && other >= strength))
    )
  })
  const reports = analysis.all.filter((r) => r.preset === preset)
  const s = summarize(filtered, reports)
  const timeline = [...filtered].filter((g) => when(g)).sort((a, b) => when(a).localeCompare(when(b)))
  const values = timeline.flatMap((game) => {
    let value: number | null | undefined = game.rated === false ? undefined : ownRating(game)
    let runId
    if (kind === 'Precisão') {
      const report = complete(game, reports)
      runId = report?.id
      value = report ? summarize([game], [report]).accuracy : null
    }
    return value != null ? [{ game, value, runId }] : []
  })
  const goals = list<{ id: string; key: string; rating: number }>('goals')
  const goal = goals.find((g) => g.key === current)
  const attempts = list<{ id: string; correct: boolean; help: boolean; at: string; theme: string }>(
    'attempts',
  ).filter((a) => !days || Date.parse(a.at) >= Date.now() - days * 86400000)
  const later = transfer(filtered, reports, attempts)
  const study = (
    <section className="panel stack">
      <h3>Treino pessoal</h3>
      <p>
        {attempts.length
          ? attempts.filter((a) => a.correct && !a.help).length +
            ' acertos sem ajuda em ' +
            attempts.length +
            ' tentativas no período.'
          : 'Seus acertos aparecerão aqui após o primeiro exercício.'}{' '}
        A prática é medida separadamente das partidas.
      </p>
      {!!attempts.length && (
        <>
          <h4>Nas partidas depois do treino</h4>
          {later.length ? (
            <>
              <small>
                Decisões do mesmo tema em jogos encerrados após o primeiro acerto sem ajuda no período.
                Uma associação não comprova causa.
              </small>
              <Breakdown items={later} />
            </>
          ) : (
            <small>
              Ainda não há decisões comparáveis em partidas com horário de término posterior ao treino.
            </small>
          )}
        </>
      )}
      <a className="more" href="#learn">
        Ir para exercícios <ArrowUpRight />
      </a>
    </section>
  )
  return (
    <>
      <header>
        <h1>Evolução</h1>
      </header>
      {!games.length ? (
        <div className="split">
          <div className="stack">
            <ChartSpline />
            <h2>Crie sua primeira referência</h2>
            <p>Importe seu histórico para comparar partidas da mesma plataforma e modalidade.</p>
            <a href="#games/import" className="button">
              Importar partidas
            </a>
          </div>
          {study}
        </div>
      ) : (
        <div className="stack">
          <div className="filters">
            <label className="identityFilter">
              Plataforma · ritmo · perfil
              <select
                value={current}
                onChange={(e) => {
                  pick(e.target.value)
                  focus('')
                }}
              >
                {groups.map(([k, g]) => (
                  <option key={k} value={k}>
                    {sources[g.provider]} · {pace(g.speed)} · {g.color === 'w' ? g.white : g.black}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Período
              <select value={days} onChange={(e) => period(+e.target.value)}>
                {[0, 7, 30, 90, 365].map((n) => (
                  <option key={n} value={n}>
                    {n ? n + ' dias' : 'Todo o histórico'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cor
              <select value={color} onChange={(e) => side(e.target.value)}>
                <option value="">Ambas</option>
                <option value="w">Brancas</option>
                <option value="b">Pretas</option>
              </select>
            </label>
            <label>
              Abertura
              <select value={opening} onChange={(e) => focus(e.target.value)}>
                <option value="">Todas</option>
                {[...new Set(candidates.map((g) => g.opening || g.eco).filter(Boolean))].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Adversário a partir de
              <input
                type="number"
                min={0}
                max={9999}
                value={strength || ''}
                placeholder="Qualquer rating"
                onChange={(e) => setStrength(+e.target.value)}
              />
            </label>
          </div>
          <div className="today">
            <section className="panel stack">
              <div className="tabs">
                {['Rating', 'Precisão'].map((name) => (
                  <button key={name} aria-current={kind === name} onClick={() => switchChart(name)}>
                    {name}
                  </button>
                ))}
              </div>
              <Trend key={kind} values={values} precision={kind === 'Precisão'} />
              <small>
                {kind === 'Rating'
                  ? 'Rating observado ' +
                    {
                      before: 'antes da partida',
                      after: 'após a partida',
                      unknown: 'no PGN, sem instante confirmado',
                    }[candidates[0]?.ratingMoment || 'unknown'] +
                    '. Exclui amistosas identificadas.'
                  : 'Precisão própria por jogo com análise completa.'}{' '}
                Série apenas de jogos datados.
              </small>
              <form
                key={current}
                className="filters"
                onSubmit={(e) => {
                  e.preventDefault()
                  const rating = Number(new FormData(e.currentTarget).get('rating'))
                  void save('goals', { id: goal?.id || crypto.randomUUID(), key: current, rating })
                }}
              >
                <label>
                  Meta de rating{goal?.rating ? ' · ' + goal.rating : ''}
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    name="rating"
                    defaultValue={goal?.rating || ''}
                    placeholder="Sem meta"
                  />
                </label>
                <button className="outline">Salvar meta</button>
              </form>
            </section>
            <section className="panel stack">
              <h3>
                {filtered.length} {filtered.length === 1 ? 'partida' : 'partidas'}
              </h3>
              <div className="results">
                {[s.wins, s.draws, s.losses].map((n, i) => (
                  <span key={i} style={{ flex: n }} />
                ))}
              </div>
              <p>
                {s.wins} {s.wins === 1 ? 'vitória' : 'vitórias'} · {s.draws}{' '}
                {s.draws === 1 ? 'empate' : 'empates'} · {s.losses}{' '}
                {s.losses === 1 ? 'derrota' : 'derrotas'}
              </p>
              <label>
                Análises comparáveis
                <Presets value={preset} onChange={choose} />
              </label>
              <h3>{fmt(s.accuracy)} de precisão</h3>
              <p>
                {s.valid} decisões válidas em {s.analyzed}{' '}
                {s.analyzed === 1 ? 'partida analisada' : 'partidas analisadas'}.{' '}
                {fmt(s.errorsPer100, '')} erros por 100 decisões. Perda média de expectativa de{' '}
                {fmt(s.meanLoss === null ? null : s.meanLoss * 100)}.
              </p>
              <small>
                {s.conversion.total ? (
                  <>
                    Venceu {s.conversion.won} de {s.conversion.total} com expectativa de pelo menos 80%
                    em alguma decisão válida.
                  </>
                ) : (
                  'Sem posições de vantagem confirmada para medir conversão.'
                )}
              </small>
            </section>
            <section>
              <h3>Competências</h3>
              <Breakdown items={s.skills} />
              <small>
                Tempo considera apenas decisões sob pressão com relógio e ritmo disponíveis. As amostras
                podem se sobrepor.
              </small>
            </section>
            <section>
              <h3>Fases da partida</h3>
              <Breakdown items={s.phases} />
            </section>
            <section>
              <h3>Aberturas mais frequentes</h3>
              {s.openings.length ? (
                <Breakdown items={s.openings.slice(0, 6)} />
              ) : (
                <p>Sem aberturas analisadas neste recorte.</p>
              )}
            </section>
            {study}
          </div>
        </div>
      )}
    </>
  )
}
