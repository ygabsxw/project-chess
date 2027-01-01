import { useState } from 'react'
import { Chess } from 'chess.js'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import Board from '@/components/Board'
import { download, example } from '@/domain/base'
import { readStudy, studyPgn, type Study } from '@/domain/study'
import { go, useApp } from './store'
export default function Studies() {
  const {
    route: [, id, gameId, ply],
    list,
    games,
    save,
    write,
  } = useApp()
  const studies = list<Study>('studies')
  const found = studies.find((s) => s.id === id)
  const source = gameId === 'example' ? example : games.find((g) => g.id === gameId)
  const [fen, set] = useState(
    found?.fen || source?.moves[Number(ply) - 1]?.fen || source?.initialFen || new Chess().fen(),
  )
  const [moves, edit] = useState(found?.moves || []),
    [i, seek] = useState(0),
    [message, warn] = useState('')
  const chess = new Chess(fen)
  const line = moves.map((m) => chess.move(m))
  const position = line[i - 1]?.after || fen
  const back = (
    <a className="back" href={id ? '#studies' : '#learn'}>
      <ChevronLeft />
      {id ? 'Estudos' : 'Aprender'}
    </a>
  )
  if (!id)
    return (
      <>
        {back}
        <header>
          <h1>Meus estudos</h1>
          <a href="#studies/new" className="button">
            <Plus />
            Criar estudo
          </a>
        </header>
        {!studies.length && (
          <p>
            Guarde posições das suas partidas ou monte uma linha manual. Adicione uma sequência para
            praticá-la como cartão de memória.
          </p>
        )}
        {[...new Set(studies.map((s) => s.collection))].map((folder) => (
          <section key={folder} className="panel">
            <h3>{folder}</h3>
            {studies
              .filter((s) => s.collection === folder)
              .map((s) => (
                <a key={s.id} className="item" href={'#studies/' + s.id}>
                  <div className="grow">
                    <b>{s.name}</b>
                    <small>
                      {s.moves.length} {s.moves.length === 1 ? 'meio-lance' : 'meios-lances'}
                    </small>
                  </div>
                  <ChevronRight />
                </a>
              ))}
          </section>
        ))}
      </>
    )
  return (
    <>
      {back}
      <div className="workspace">
        <section>
          <Board
            fen={position}
            flipped={fen.split(' ')[1] === 'b'}
            lastMove={moves[i - 1]}
            onMove={(m) => {
              edit([...moves.slice(0, i), m])
              seek(i + 1)
            }}
          />
          <div className="controls">
            <button onClick={() => seek(0)}>Início</button>
            <button disabled={!i} onClick={() => seek(i - 1)}>
              Anterior
            </button>
            <button disabled={i >= moves.length} onClick={() => seek(i + 1)}>
              Próximo
            </button>
          </div>
        </section>
        <aside>
          <h2>{found ? 'Editar estudo' : 'Novo estudo'}</h2>
          <p>
            Mova uma peça para continuar a partir da posição selecionada e substituir a sequência
            seguinte. Estudos não recebem análise competitiva.
          </p>
          <div className="moves">
            {line.map((m, j) => (
              <button key={j} aria-current={j + 1 === i} onClick={() => seek(j + 1)}>
                {m.san}
              </button>
            ))}
          </div>
          <details>
            <summary>Começar com FEN ou PGN de estudo</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                try {
                  const data = readStudy(String(new FormData(e.currentTarget).get('input')))
                  set(data.fen)
                  edit(data.moves)
                  seek(0)
                  warn('')
                } catch {
                  warn('Confira o FEN ou a linha PGN de até 160 meios-lances.')
                }
              }}
            >
              <textarea aria-label="FEN ou PGN" name="input" required maxLength={12000} />
              <button className="outline">Carregar posição</button>
            </form>
          </details>
          {message && <p role="alert">{message}</p>}
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              const data: Study = {
                id: found?.id || crypto.randomUUID(),
                name: String(form.get('name')),
                notes: String(form.get('notes')),
                collection: String(form.get('collection')),
                fen,
                moves,
              }
              await save('studies', data)
              go('studies')
            }}
          >
            <label>
              Título
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={found?.name || source?.opening}
              />
            </label>
            <label>
              Coleção
              <input
                name="collection"
                required
                maxLength={60}
                defaultValue={found?.collection || 'Posições para lembrar'}
              />
            </label>
            <label>
              Plano e anotações
              <textarea name="notes" maxLength={2000} defaultValue={found?.notes} />
            </label>
            <button>Salvar estudo</button>
          </form>
          {found && (
            <div className="actions">
              {!!found.moves.length && (
                <a className="button" href={'#train/study-' + found.id}>
                  Treinar linha salva
                </a>
              )}
              <button className="outline" onClick={() => download('estudo.pgn', studyPgn(found))}>
                Exportar PGN salvo
              </button>
              <button
                className="plain"
                onClick={async () => {
                  if (confirm('Excluir este estudo?')) {
                    await write([], [{ collection: 'studies', id: found.id }])
                    go('studies')
                  }
                }}
              >
                Excluir estudo
              </button>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
