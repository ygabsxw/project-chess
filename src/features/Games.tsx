import { useState } from 'react'
import { Plus, Star, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Game } from '@/domain/game'
import { pace, date, download, opponent, outcome, sources } from '@/domain/base'
import { useApp } from './store'
import Import from './Import'
export function Notes({ game: g }: { game: Game }) {
  const { save } = useApp()
  const [saved, notify] = useState(false)
  return (
    <details>
      <summary>Notas e arquivo original</summary>
      <form
        className="stack"
        onChange={() => notify(false)}
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          await save('games', {
            ...g,
            notes: String(f.get('notes')),
            tags: String(f.get('tags'))
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean),
            color: f.get('color') as Game['color'],
          })
          notify(true)
        }}
      >
        <label>
          Minha cor
          <select name="color" defaultValue={g.color}>
            <option value="w">Brancas</option>
            <option value="b">Pretas</option>
          </select>
        </label>
        <label>
          Anotações
          <textarea name="notes" maxLength={4000} defaultValue={g.notes} />
        </label>
        <label>
          Tags separadas por vírgula
          <input name="tags" maxLength={160} defaultValue={g.tags?.join(', ')} />
        </label>
        <button>{saved ? 'Salvo' : 'Salvar notas e cor'}</button>
        <button type="button" className="outline" onClick={() => download(g.id + '.pgn', g.pgn)}>
          Baixar PGN original
        </button>
        {g.url && /^https:\/\/(?:www\.chess\.com|lichess\.org)\//.test(g.url) && (
          <a className="more" target="_blank" rel="noreferrer" href={g.url}>
            Abrir na origem
          </a>
        )}
      </form>
    </details>
  )
}
export default function Games() {
  const { games, save, route, list } = useApp()
  const [filter, set] = useState<Record<string, string>>({}),
    [requestedPage, jump] = useState(0)
  const runs = list<{ id: string; gameId: string; status: string }>('runs')
  function status(g: Game) {
    const parts = runs.filter((r) => r.gameId === g.id)
    return parts.some((r) => r.status === 'completed')
      ? 'Analisada'
      : parts.length
        ? 'Parcial'
        : 'Sem análise'
  }
  if (route[1] === 'import')
    return (
      <>
        <a href="#games" className="back">
          <ChevronLeft /> Histórico
        </a>
        <header>
          <h1>Importar partidas</h1>
        </header>
        <Import />
      </>
    )
  function field(key: string) {
    return {
      value: filter[key] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        jump(0)
        set({ ...filter, [key]: e.target.value })
      },
    }
  }
  const select = (key: string, label: string, options: string[]) => (
    <select aria-label={label} {...field(key)}>
      <option value="">{label}</option>
      {[...new Set(options)].map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  )
  const shown = games.filter((g) => {
    const day = g.endedAt ? new Date(g.endedAt).toLocaleDateString('sv-SE') : g.playedOn
    return (
      (!filter.q ||
        [opponent(g), g.opening, g.eco, ...(g.tags || [])]
          .join(' ')
          .toLowerCase()
          .includes(filter.q.trim().toLowerCase())) &&
      (!filter.source || sources[g.provider] === filter.source) &&
      (!filter.speed || pace(g.speed) === filter.speed) &&
      (!filter.color || (g.color === 'w' ? 'Brancas' : 'Pretas') === filter.color) &&
      (!filter.result || outcome(g) === filter.result) &&
      (!filter.status || status(g) === filter.status) &&
      (!filter.favorite || g.favorite) &&
      (!filter.from || (day && day >= filter.from)) &&
      (!filter.to || (day && day <= filter.to))
    )
  })
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(shown.length / 12) - 1))
  return (
    <>
      <header>
        <h1>Partidas</h1>
        <a className="button" href="#games/import">
          <Plus />
          Importar
        </a>
      </header>
      {games.length ? (
        <section className="stack">
          <div className="filters">
            <input
              placeholder="Adversário, abertura ou tag"
              type="search"
              aria-label="Buscar"
              {...field('q')}
            />
            {select('source', 'Origem', Object.values(sources))}
            {select(
              'speed',
              'Ritmo',
              games.map((g) => pace(g.speed)),
            )}
            {select('result', 'Resultado', ['Vitória', 'Empate', 'Derrota'])}
          </div>
          <details>
            <summary>Mais filtros</summary>
            <div className="filters">
              {select('color', 'Cor', ['Brancas', 'Pretas'])}
              {select('status', 'Análise', ['Analisada', 'Parcial', 'Sem análise'])}
              {select('favorite', 'Todos', ['Favoritos'])}
              <label>
                De
                <input type="date" {...field('from')} />
              </label>
              <label>
                Até
                <input type="date" {...field('to')} />
              </label>
            </div>
          </details>
          <div className="between">
            <small>{shown.length} {shown.length===1?'partida':'partidas'}</small>
            <button
              className="plain"
              onClick={() => {
                set({})
                jump(0)
              }}
            >
              Limpar filtros
            </button>
          </div>
          <div>
            {!shown.length && <p>Nenhuma partida corresponde aos filtros.</p>}
            {shown.slice(page * 12, page * 12 + 12).map((g) => (
              <div key={g.id} className="gameLine">
                <button
                  className="icon"
                  onClick={() => save('games', { ...g, favorite: !g.favorite })}
                  aria-label="Favoritar"
                  aria-pressed={!!g.favorite}
                >
                  <Star fill={g.favorite ? 'currentColor' : 'none'} />
                </button>
                <a href={'#review/' + g.id}>
                  <div className="player">
                    <span className={'stone ' + g.color} />
                    <div>
                      <b>
                        {opponent(g)} {g.color === 'w' ? g.blackRating : g.whiteRating}
                      </b>
                      <small>
                        {sources[g.provider]} · {date(g.endedAt || g.playedOn)}
                      </small>
                    </div>
                  </div>
                  <div>
                    {g.opening || g.eco || 'Abertura não informada'}
                    <small>
                      {pace(g.speed)} · {g.moves.length} meios-lances
                    </small>
                  </div>
                  <div>
                    <b>{outcome(g)}</b>
                    <small>{status(g)}</small>
                  </div>
                  <ChevronRight size={18} />
                </a>
              </div>
            ))}
          </div>
          {shown.length > 12 && (
            <div className="between">
              <button className="outline" disabled={!page} onClick={() => jump(page - 1)}>
                Anterior
              </button>
              {page + 1} / {Math.ceil(shown.length / 12)}
              <button
                className="outline"
                disabled={page * 12 + 12 >= shown.length}
                onClick={() => jump(page + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </section>
      ) : (
        <div className="empty stack">
          <h3>Seu histórico começa aqui</h3>
          <p>
            Importe um PGN ou conecte um perfil público. Também dá para conhecer a revisão com uma
            partida de exemplo.
          </p>
          <a className="more" href="#review/example">
            Explorar o mate pastor <ChevronRight />
          </a>
        </div>
      )}
    </>
  )
}
