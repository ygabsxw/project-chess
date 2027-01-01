'use client'

import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  GitFork,
  Lightbulb,
  Plus,
  Undo2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import Board from '@/components/Board'
import { date, download, opponent } from '@/domain/base'
import type { GameColor } from '@/domain/game'
import {
  colorName,
  classicGames,
  compareRepertoire,
  exportRepertoirePgn,
  importRepertoirePgn,
  MAX_REPERTOIRE_PGN_BYTES,
  MAX_REPERTOIRE_PLIES,
  openingLibrary,
  repertoireGroup,
  repertoireTaskId,
  repertoireTree,
  START_FEN,
  startingBoard,
  traceRepertoire,
  type RepertoireFrame,
  type RepertoireLine,
  type RepertoireNode,
} from '@/domain/repertoire'
import { schedule, type Attempt } from '@/domain/training'
import { go, useApp } from './store'
import { catalogLine, loadOpenings, matchingOpenings, normalizeOpeningQuery, type CatalogOpening } from './opening-catalog'
import styles from './Repertoire.module.css'

type EditorMode = { line: RepertoireLine; replace?: boolean }
type Feedback = { attempt: Attempt; played: string; revealed: boolean; response?: string; idea?: string }
const blank = (): RepertoireLine => ({
  id: '',
  name: '',
  repertoire: 'Meu repertório',
  color: 'w',
  initialFen: START_FEN,
  moves: [],
  tags: [],
  notes: '',
})

function latestAttempt(attempts: readonly Attempt[], exercise: string) {
  return attempts
    .filter((attempt) => attempt.exercise === exercise)
    .sort((a, b) => b.at.localeCompare(a.at))[0]
}

function validSavedLines(line: RepertoireLine) {
  return (
    typeof line.name === 'string' &&
    typeof line.repertoire === 'string' &&
    typeof line.notes === 'string' &&
    Array.isArray(line.tags) &&
    Array.isArray(line.moves) &&
    (line.color === 'w' || line.color === 'b')
  )
}

function MoveList({
  frames,
  ply,
  select,
}: {
  frames: RepertoireFrame[]
  ply: number
  select: (ply: number) => void
}) {
  return (
    <div className="moves" aria-label="Lances da linha">
      <button type="button" aria-current={ply === 0} onClick={() => select(0)}>
        Início
      </button>
      {frames.slice(1).map((frame, i) => {
        const fields = frames[i].fen.split(' ')
        const count = fields[5]
        const prefix = frames[i].side === 'w' ? count + '. ' : i === 0 ? count + '… ' : ''
        return (
          <button key={i} type="button" aria-current={i + 1 === ply} onClick={() => select(i + 1)}>
            {prefix}
            {frame.san}
          </button>
        )
      })}
    </div>
  )
}

function LineList({ saved }: { saved: RepertoireLine[] }) {
  const { games } = useApp()
  const [library, showLibrary] = useState(!saved.length)
  const [color, setColor] = useState<GameColor | ''>('')
  const [book, setBook] = useState('')
  const [query, setQuery] = useState('')
  const term = normalizeOpeningQuery(query)
  const source = library ? openingLibrary : saved
  const visible = source.filter(
    (line) => (!color || line.color === color) && (library || !book || line.repertoire === book)
      && (!term || normalizeOpeningQuery([line.name, line.repertoire, ...line.tags].join(' ')).includes(term)),
  )
  const groups = [...new Set(saved.map((line) => line.repertoire))]
  const evidence = useMemo(() => {
    const observed = games.slice(0, 100)
    return library && observed.length
      ? new Map(openingLibrary.map((line) => [line.id, compareRepertoire([line], observed).matching]))
      : new Map<string, number>()
  }, [games, library])

  return (
    <>
      <a className="back" href="#learn">
        <ChevronLeft /> Aprender
      </a>
      <header className={styles.pageHeader}>
        <div className={styles.heading}>
          <h1>Aberturas e repertório</h1>
          <p>Estude as ideias de cada abertura e pratique as linhas que quer levar às suas partidas.</p>
        </div>
        <a className="button" href="#repertoire/new">
          <Plus /> Nova linha
        </a>
      </header>
      <div className={styles.listLayout}>
        <section className="stack">
          <div className={styles.listFilters}>
            <div className="tabs" aria-label="Origem das linhas">
              <button type="button" aria-current={!library} onClick={() => showLibrary(false)}>
                Minhas linhas
              </button>
              <button type="button" aria-current={library} onClick={() => showLibrary(true)}>
                Biblioteca
              </button>
              <a className="button outline" href="#repertoire/catalog">Catálogo ECO</a>
              <a className="button outline" href="#repertoire/classics">Partidas clássicas</a>
            </div>
            <select
              aria-label="Cor das linhas"
              value={color}
              onChange={(e) => setColor(e.target.value as GameColor | '')}
            >
              <option value="">Todas as cores</option>
              <option value="w">Brancas</option>
              <option value="b">Pretas</option>
            </select>
            {!library && groups.length > 1 && (
              <select aria-label="Repertório" value={book} onChange={(e) => setBook(e.target.value)}>
                <option value="">Todos os repertórios</option>
                {groups.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </div>
          <label>
            Buscar {library ? 'abertura' : 'linha'}
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className={styles.list}>
            {visible.map((line) => {
              const matching = evidence.get(line.id)
              return (
                <a className={styles.entry} href={'#repertoire/' + line.id} key={line.id}>
                  <span className={'stone' + (line.color === 'b' ? ' b' : '')} aria-hidden="true" />
                  <div className="grow">
                    <h3>{line.name}</h3>
                    <small>
                      {colorName(line.color)} · {library ? line.tags[0] : line.repertoire} ·{' '}
                      {line.moves.length} lances
                    </small>
                    {library && <p>{line.notes}</p>}
                    {!!matching && (
                      <small>
                        {matching} de {Math.min(100, games.length)} partidas com uma resposta desta linha após
                        o primeiro lance
                      </small>
                    )}
                  </div>
                  <ChevronRight aria-hidden="true" />
                </a>
              )
            })}
          </div>
          {!visible.length && (
            <div className="panel stack">
              <h2>{source.length ? 'Nenhuma linha nesse filtro' : 'Seu repertório começa com uma linha'}</h2>
              <p>
                {source.length
                  ? 'Altere a busca ou os filtros.'
                  : 'Monte uma sequência no tabuleiro, importe um PGN de estudo ou salve uma linha da biblioteca.'}
              </p>
              {!source.length && (
                <button type="button" className="outline" onClick={() => showLibrary(true)}>
                  Explorar biblioteca
                </button>
              )}
            </div>
          )}
        </section>
        <section className={'panel stack ' + styles.guide}>
          <BookOpen aria-hidden="true" />
          <h2>{library ? 'Primeiros planos' : 'Da preparação à partida'}</h2>
          <p>
            {library
              ? 'Cada linha apresenta uma ideia para o meio-jogo. Escolha pelas posições e planos que quer entender melhor.'
              : 'As linhas de uma mesma cor e repertório compartilham posições. Se você chegar a elas por outra ordem de lances, as respostas estudadas continuam disponíveis.'}
          </p>
          {library && <small>Seleção e comentários originais do Project Chess.</small>}
          {!library && <p>A prática de memória acrescenta as próximas revisões ao plano em Aprender.</p>}
        </section>
      </div>
    </>
  )
}

function Classics() {
  return (
    <>
      <a className="back" href="#repertoire"><ChevronLeft /> Aberturas e repertório</a>
      <header><h1>Partidas clássicas</h1></header>
      <section className="panel stack">
        {classicGames.map((line) => (
          <a className={styles.entry} href={'#repertoire/' + line.id} key={line.id}>
            <div className="grow">
              <h3>{line.name}</h3>
              <small>{line.historical!.white} × {line.historical!.black} · {line.historical!.year}</small>
              <p>{line.notes}</p>
            </div>
            <ChevronRight aria-hidden="true" />
          </a>
        ))}
      </section>
    </>
  )
}

const catalogPageSize = 24
function Catalog({ id, ply }: { id?: string; ply: number }) {
  const [entries, setEntries] = useState<CatalogOpening[]>([])
  const [error, setError] = useState('')
  const [retry, reload] = useState(0)
  const [query, search] = useState('')
  const [volume, filter] = useState('')
  const [page, paginate] = useState(0)
  useEffect(() => {
    let active = true
    loadOpenings().then((lines) => { if (active) setEntries(lines) })
      .catch(() => { if (active) setError('Não foi possível carregar o catálogo.') })
    return () => { active = false }
  }, [retry])
  const matches = useMemo(() => matchingOpenings(entries, query, volume), [entries, query, volume])
  if (id && entries.length) {
    const item = entries.find((entry) => entry.id === id)
    if (item) {
      const line = catalogLine(item)
      return <LineDetail line={line} group={[line]} library ply={ply} />
    }
  }
  const start = page * catalogPageSize
  return (
    <>
      <a className="back" href="#repertoire"><ChevronLeft /> Aberturas e repertório</a>
      <header><h1>Catálogo ECO</h1></header>
      <section className="panel stack">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => { setError(''); reload((value) => value + 1) }}>Tentar novamente</button>
          </>
        ) : !entries.length ? <p role="status">Carregando aberturas…</p> : (
          <>
            {id && <p role="status">Abertura não encontrada.</p>}
            <div className="split">
              <label>
                Nome ou código da abertura
                <input type="search" placeholder="Siciliana, Najdorf ou B90" value={query} onChange={(e) => {
                  search(e.target.value)
                  paginate(0)
                }} />
              </label>
              <label>
                Volume ECO
                <select value={volume} onChange={(e) => { filter(e.target.value); paginate(0) }}>
                  <option value="">Todos os volumes</option>
                  {['A', 'B', 'C', 'D', 'E'].map((value) => <option key={value} value={value}>{value}00–{value}99</option>)}
                </select>
              </label>
            </div>
            <small role="status">{matches.length.toLocaleString('pt-BR')} linhas · Nomes do catálogo Lichess</small>
            <div className={styles.list}>
              {matches.slice(start, start + catalogPageSize).map((entry) => (
                <a className={styles.entry} href={'#repertoire/' + entry.id} key={entry.id}>
                  <div className="grow">
                    <h3>{entry.name}</h3>
                    <small>{entry.eco} · {entry.moves.split(' ').length} meios-lances</small>
                  </div>
                  <ChevronRight aria-hidden="true" />
                </a>
              ))}
            </div>
            {!matches.length && <p>Experimente outro nome ou código ECO.</p>}
            {matches.length > catalogPageSize && (
              <div className="actions">
                <button className="outline" disabled={!page} onClick={() => paginate(page - 1)}>Página anterior</button>
                <small>{start + 1}–{Math.min(start + catalogPageSize, matches.length)}</small>
                <button className="outline" disabled={start + catalogPageSize >= matches.length} onClick={() => paginate(page + 1)}>Próxima página</button>
              </div>
            )}
          </>
        )}
        <small><a className="more" href="https://github.com/lichess-org/chess-openings">Dados de aberturas do Lichess · CC0</a></small>
      </section>
    </>
  )
}

function Editor({
  initial,
  onCancel,
  onSave,
}: {
  initial: RepertoireLine
  onCancel: () => void
  onSave: (line: RepertoireLine) => Promise<void>
}) {
  const { list } = useApp()
  const books = [
    ...new Set(
      list<RepertoireLine>('lines')
        .filter(validSavedLines)
        .map((line) => line.repertoire),
    ),
  ]
  const [draft, change] = useState(initial)
  const [tags, changeTags] = useState(initial.tags.join(', '))
  const [fen, changeFen] = useState(initial.initialFen)
  const [pgn, changePgn] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const frames = traceRepertoire(draft.initialFen, draft.moves)
  const last = frames.at(-1)!
  const undo = (ply: number) =>
    change((prior) => ({
      ...prior,
      moves: prior.moves.slice(0, ply),
      ideas: Object.fromEntries(
        Object.entries(prior.ideas ?? {}).filter(([index]) => Number(index) <= ply),
      ),
    }))

  function add(uci: string) {
    if (draft.moves.length >= MAX_REPERTOIRE_PLIES) return
    const moves = [...draft.moves, uci]
    try {
      traceRepertoire(draft.initialFen, moves)
      change({ ...draft, moves })
      setMessage('')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  function applyFen() {
    try {
      const initialFen = startingBoard(fen).fen()
      if (draft.initialFen !== initialFen) change({ ...draft, initialFen, moves: [], ideas: {} })
      changeFen(initialFen)
      setMessage('')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  function importPgn() {
    try {
      const imported = importRepertoirePgn(pgn)
      change({
        ...draft,
        ...imported,
        name: draft.name || imported.name,
        notes: draft.notes || imported.notes,
      })
      changeFen(imported.initialFen)
      setMessage('Linha principal importada. Confira os lances e salve a linha.')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  async function save() {
    const name = draft.name.trim()
    const repertoire = draft.repertoire.trim()
    if (!name || !repertoire || !draft.moves.length) {
      setMessage('Preencha o nome, o repertório e jogue pelo menos um lance no tabuleiro.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await onSave({
        ...draft,
        name,
        repertoire,
        notes: draft.notes.trim(),
        tags: [
          ...new Set(
            tags
              .split(',')
              .map((tag) => tag.trim().slice(0, 28))
              .filter(Boolean),
          ),
        ].slice(0, 8),
      })
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button className="back plain" type="button" disabled={busy} onClick={onCancel}>
        <ChevronLeft /> Repertório
      </button>
      <header>
        <h1>{initial.id ? 'Editar linha' : 'Nova linha de abertura'}</h1>
      </header>
      <div className="workspace">
        <section className="stack">
          <Board
            fen={last.fen}
            flipped={draft.color === 'b'}
            lastMove={last.uci}
            onMove={add}
            disabled={busy}
          />
          <div className="controls">
            <button
              type="button"
              disabled={!draft.moves.length || busy}
              onClick={() => undo(draft.moves.length - 1)}
            >
              <Undo2 /> Desfazer lance
            </button>
          </div>
          <p className={styles.lineText}>
            {frames
              .slice(1)
              .map((frame) => frame.san)
              .join(' ') || 'Mova as peças para montar sua linha.'}
          </p>
        </section>
        <aside aria-label="Editor de repertório">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <label>
              Nome da linha
              <input
                value={draft.name}
                maxLength={90}
                required
                onChange={(e) => change({ ...draft, name: e.target.value })}
              />
            </label>
            <div className={styles.editorFields}>
              <label>
                Repertório
                <input
                  list="saved-repertoires"
                  value={draft.repertoire}
                  maxLength={56}
                  required
                  onChange={(e) => change({ ...draft, repertoire: e.target.value })}
                />
              </label>
              <datalist id="saved-repertoires">
                {books.map((name) => (
                  <option value={name} key={name} />
                ))}
              </datalist>
              <label>
                Cor
                <select
                  value={draft.color}
                  onChange={(e) => change({ ...draft, color: e.target.value as GameColor })}
                >
                  <option value="w">Brancas</option>
                  <option value="b">Pretas</option>
                </select>
              </label>
            </div>
            <label>
              Etiquetas separadas por vírgula
              <input
                value={tags}
                maxLength={230}
                onChange={(e) => changeTags(e.target.value)}
                placeholder="Desenvolvimento, centro"
              />
            </label>
            <label>
              Plano da linha
              <textarea
                value={draft.notes}
                onChange={(e) => change({ ...draft, notes: e.target.value })}
                maxLength={1200}
              />
            </label>
            {!!draft.moves.length && (
              <label>
                Ideia de {last.san}
                <input
                  value={draft.ideas?.[draft.moves.length] ?? ''}
                  maxLength={400}
                  onChange={(e) =>
                    change({ ...draft, ideas: { ...draft.ideas, [draft.moves.length]: e.target.value } })
                  }
                />
              </label>
            )}
            <details>
              <summary>Importar PGN ou ajustar posição inicial</summary>
              <div className="stack">
                <label>
                  Arquivo PGN
                  <input
                    type="file"
                    accept=".pgn,.txt"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      if (file.size > MAX_REPERTOIRE_PGN_BYTES) {
                        setMessage('Use um PGN de até 64 KiB.')
                        return
                      }
                      try {
                        changePgn(await file.text())
                      } catch {
                        setMessage('Não foi possível abrir o arquivo.')
                      }
                    }}
                  />
                </label>
                <label>
                  PGN de estudo
                  <textarea
                    value={pgn}
                    onChange={(e) => changePgn(e.target.value)}
                    maxLength={MAX_REPERTOIRE_PGN_BYTES}
                  />
                </label>
                <button className="outline" type="button" onClick={importPgn} disabled={!pgn.trim()}>
                  Usar linha principal do PGN
                </button>
                <label>
                  FEN inicial
                  <input value={fen} onChange={(e) => changeFen(e.target.value)} maxLength={140} />
                </label>
                <button className="outline" type="button" onClick={applyFen}>
                  Usar posição inicial e limpar os lances
                </button>
              </div>
            </details>
            {message && (
              <p role="status" className="notice">
                {message}
              </p>
            )}
            <button disabled={busy || !draft.moves.length}>{busy ? 'Salvando…' : 'Salvar linha'}</button>
          </form>
        </aside>
      </div>
    </>
  )
}

function Branches({
  node,
  current,
  next,
  lines,
  select,
}: {
  node?: RepertoireNode
  current: RepertoireLine
  next?: string
  lines: RepertoireLine[]
  select: (lineId: string, ply: number) => void
}) {
  if (!node?.edges.size) return null
  return (
    <div className="stack">
      <h3>Respostas salvas</h3>
      <div className={styles.branches}>
        {[...node.edges.values()].map((edge) => {
          const ref =
            edge.references.find((r) => r.lineId === current.id && edge.uci === next) ??
            edge.references.find((r) => r.lineId !== current.id) ??
            edge.references[0]
          const target = lines.find((line) => line.id === ref.lineId)
          return (
            <button
              key={edge.uci}
              type="button"
              className="outline"
              onClick={() => select(ref.lineId, ref.ply)}
            >
              <strong>{edge.san}</strong>
              <span>{ref.idea || target?.name}</span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Study({
  line,
  group,
  isLibrary,
  initialPly = 0,
  edit,
  practice,
  remove,
}: {
  line: RepertoireLine
  group: RepertoireLine[]
  isLibrary: boolean
  initialPly?: number
  edit: (mode: EditorMode) => void
  practice: () => void
  remove: () => Promise<void>
}) {
  const { games } = useApp()
  const frames = traceRepertoire(line.initialFen, line.moves)
  const [ply, select] = useState(
    Math.min(frames.length - 1, Number.isSafeInteger(initialPly) ? Math.max(0, initialPly) : 0),
  )
  const [showComparison, toggleComparison] = useState(false)
  const [removing, setRemoving] = useState(false)
  const frame = frames[ply]
  const tree = repertoireTree(group)
  const node = tree.get(frame.key)
  const next = line.moves[ply]
  const comparison = showComparison ? compareRepertoire(group, games) : undefined
  const catalog = line.id.startsWith('eco-')
  const historical = line.historical
  const origin = historical ? 'Partidas clássicas' : catalog ? 'Catálogo ECO' : 'Repertório'
  const returnPath = historical ? '/classics' : catalog ? '/catalog' : ''

  function selectBranch(id: string, position: number) {
    if (id === line.id) select(position)
    else go('repertoire/' + id + '/' + position)
  }

  return (
    <>
      <a className="back" href={'#repertoire' + returnPath}>
        <ChevronLeft /> {origin}
      </a>
      <header className={styles.pageHeader}>
        <div className={styles.heading}>
          <h1>{line.name}</h1>
          <p>
            {historical
              ? historical.white + ' × ' + historical.black + ' · ' + historical.year + ' · ' + historical.result
              : catalog ? 'Catálogo ECO · ' + line.tags[0]
                : colorName(line.color) + ' · ' + (isLibrary ? 'Biblioteca de aberturas' : line.repertoire)}
          </p>
        </div>
        {!historical && (
          <button
            type="button"
            onClick={
              isLibrary ? () => edit({ line: { ...line, id: '', name: line.name.slice(0, 90), repertoire: 'Meu repertório' } }) : practice
            }
          >
            {isLibrary ? (
              <>
                <Plus /> Adicionar ao repertório
              </>
            ) : (
              <>
                <BookOpen /> Praticar de memória
              </>
            )}
          </button>
        )}
      </header>
      <div className="workspace">
        <section className="stack">
          <Board fen={frame.fen} flipped={line.color === 'b'} lastMove={frame.uci} arrow={next} />
          <div className="controls">
            <button type="button" disabled={ply === 0} onClick={() => select(ply - 1)}>
              <ChevronLeft /> Anterior
            </button>
            <button type="button" disabled={ply === frames.length - 1} onClick={() => select(ply + 1)}>
              Próximo <ChevronRight />
            </button>
          </div>
        </section>
        <aside aria-label="Estudo da linha">
          <MoveList frames={frames} ply={ply} select={select} />
          {line.notes && (
            <div>
              <h3>{historical ? 'O que observar' : 'Plano da linha'}</h3>
              <p>{line.notes}</p>
            </div>
          )}
          {line.ideas?.[ply] && (
            <p className={styles.idea}>
              <strong>{frame.san}</strong> {line.ideas[ply]}
            </p>
          )}
          {(node?.parents.size ?? 0) > 1 && (
            <p className={styles.transposition}>
              <GitFork aria-hidden="true" /> Esta posição também aparece por outra ordem de lances.
            </p>
          )}
          <Branches node={node} current={line} next={next} lines={group} select={selectBranch} />
          {line.tags.length > 0 && (
            <p className={styles.tagList}>
              {line.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </p>
          )}
          {!isLibrary && (
            <div className="actions">
              <button type="button" className="outline" onClick={() => edit({ line, replace: true })}>
                Editar
              </button>
              <button
                type="button"
                className="outline"
                onClick={() =>
                  edit({
                    line: {
                      ...line,
                      id: '',
                      name: (line.name + ' · variação').slice(0, 90),
                      moves: line.moves.slice(0, ply),
                      ideas: Object.fromEntries(
                        Object.entries(line.ideas ?? {}).filter(([index]) => Number(index) <= ply),
                      ),
                    },
                  })
                }
              >
                <GitFork /> Criar variação daqui
              </button>
            </div>
          )}
          <div className="actions">
            <button
              type="button"
              className="plain"
              onClick={() => download(line.id + '.pgn', exportRepertoirePgn(line))}
            >
              <Download /> Exportar PGN
            </button>
            {!isLibrary && (
              <button
                type="button"
                className="plain"
                disabled={removing}
                onClick={async () => {
                  if (!confirm('Remover esta linha do seu repertório?')) return
                  setRemoving(true)
                  try {
                    await remove()
                  } finally {
                    setRemoving(false)
                  }
                }}
              >
                Remover linha
              </button>
            )}
          </div>
        </aside>
      </div>
      {!isLibrary && (
        <section className={'stack ' + styles.matchHistory}>
          <div className="between">
            <div className={styles.heading}>
              <h2>Nas suas partidas</h2>
              <p>Compare os lances jogados com as respostas que você preparou.</p>
            </div>
            <button
              type="button"
              className="outline"
              aria-expanded={showComparison}
              onClick={() => toggleComparison(!showComparison)}
            >
              {showComparison ? 'Ocultar comparação' : 'Comparar repertório'}
            </button>
          </div>
          {comparison && (
            <div className="stack">
              <p>
                {comparison.covered} {comparison.covered === 1 ? 'partida alcançou' : 'partidas alcançaram'}{' '}
                uma posição deste repertório. {comparison.decisions}{' '}
                {comparison.decisions === 1 ? 'decisão comparada' : 'decisões comparadas'} e{' '}
                {comparison.deviations.length} {comparison.deviations.length === 1 ? 'partida' : 'partidas'}{' '}
                com desvio.
              </p>
              {comparison.deviations.length > 0 && (
                <small>
                  Sair da preparação pode ser uma boa escolha. A comparação indica apenas diferenças entre o
                  que você salvou e o que jogou.
                </small>
              )}
              {comparison.deviations.slice(0, 8).map(({ gameId, ply, played, prepared, returnsToBook }) => {
                const game = games.find((item) => item.id === gameId)!
                return (
                  <a href={'#review/' + gameId + '/' + ply} key={gameId} className="item">
                    <div className="grow">
                      <strong>
                        Contra {opponent(game)} · {played}
                      </strong>
                      <small>
                        No repertório · {prepared.join(', ')}
                        {returnsToBook ? ' · Voltou a uma linha depois' : ''}
                      </small>
                    </div>
                    <ChevronRight aria-hidden="true" />
                  </a>
                )
              })}
              {!comparison.covered && (
                <p>
                  Nenhuma partida da cor deste repertório atingiu uma posição com resposta preparada.{' '}
                  <a className="more" href="#games">
                    Abrir histórico
                  </a>
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </>
  )
}

function opponentMove(line: RepertoireLine, tree: Map<string, RepertoireNode>, moves: string[]) {
  if (moves.length >= MAX_REPERTOIRE_PLIES) return undefined
  const frame = traceRepertoire(line.initialFen, moves).at(-1)!
  if (frame.side === line.color) return undefined
  const replies = [...(tree.get(frame.key)?.edges.values() ?? [])]
  return replies.find((reply) => reply.references.some((ref) => ref.lineId === line.id)) ?? replies[0]
}

function Practice({
  line,
  group,
  back,
}: {
  line: RepertoireLine
  group: RepertoireLine[]
  back: () => void
}) {
  const { list, save } = useApp()
  const tree = repertoireTree(group)
  const [moves, advance] = useState(() => {
    const first = opponentMove(line, tree, [])
    return first ? [first.uci] : []
  })
  const [feedback, give] = useState<Feedback>()
  const [message, setMessage] = useState('')
  const [hint, giveHint] = useState(false)
  const [pending, wait] = useState(false)
  const [tries, count] = useState(0)
  const lock = useRef(false)
  const elapsed = useRef(0)
  const started = useRef(0)
  const frames = traceRepertoire(line.initialFen, moves)
  const current = frames.at(-1)!
  const node = tree.get(current.key)
  const edges = [...(node?.edges.values() ?? [])]
  const finished = current.side !== line.color || !edges.length || moves.length >= MAX_REPERTOIRE_PLIES
  const reference = edges[0]?.references.find((ref) => ref.lineId === line.id) ?? edges[0]?.references[0]
  const exercise = repertoireTaskId(repertoireGroup(line), current.key)
  const prior = latestAttempt(list<Attempt>('attempts'), exercise)

  useEffect(() => {
    elapsed.current = 0
    started.current = 0
    function visibility() {
      const now = performance.now()
      if (started.current) elapsed.current += now - started.current
      started.current = document.hidden ? 0 : now
    }
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [exercise, tries])

  async function attempt(uci: string, reveal = false) {
    if (finished || lock.current) return
    lock.current = true
    wait(true)
    setMessage('')
    try {
      const at = new Date().toISOString()
      const elapsedTime = Math.round(
        elapsed.current + (started.current ? performance.now() - started.current : 0),
      )
      const edge = node?.edges.get(uci)
      const correct = !!edge && !reveal
      const help = hint || reveal
      const saved: Attempt = {
        id: crypto.randomUUID(),
        exercise,
        at,
        correct,
        help,
        uci,
        elapsed: elapsedTime,
        theme: 'Abertura',
        ...schedule(prior, correct, help, at),
      }
      const played = traceRepertoire(current.fen, [uci]).at(-1)?.san ?? uci
      const nextMoves = [...moves, uci]
      const answer = edge ? opponentMove(line, tree, nextMoves) : undefined
      await save('attempts', saved)
      const idea =
        edge?.references.find((ref) => ref.lineId === line.id)?.idea ??
        edge?.references.find((ref) => ref.idea)?.idea
      give({ attempt: saved, played, revealed: reveal, response: answer?.san, idea })
      count((value) => value + 1)
      if (edge) {
        giveHint(false)
        advance(answer ? [...nextMoves, answer.uci] : nextMoves)
      }
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      lock.current = false
      wait(false)
    }
  }

  return (
    <>
      <button type="button" className="back plain" onClick={back}>
        <ChevronLeft /> Voltar ao estudo
      </button>
      <header className={styles.pageHeader}>
        <div className={styles.heading}>
          <h1>Prática de memória</h1>
          <p>
            {line.name} · {colorName(line.color)}
          </p>
        </div>
      </header>
      <div className="workspace">
        <section className="stack">
          <Board
            fen={current.fen}
            flipped={line.color === 'b'}
            lastMove={current.uci}
            onMove={attempt}
            disabled={finished || pending}
          />
          <small className={styles.lineText}>
            {frames
              .slice(1)
              .map((frame) => frame.san)
              .join(' ') || 'Posição inicial'}
          </small>
        </section>
        <aside aria-label="Prática de abertura">
          <h2>{finished ? 'Fim da linha preparada' : 'Qual resposta você preparou?'}</h2>
          {!finished && (
            <p>
              {colorName(line.color)} jogam. Use o tabuleiro para recuperar um lance salvo nesta posição.
            </p>
          )}
          {finished && (
            <p>
              Você chegou ao final desta sequência. Volte ao estudo para adicionar uma continuação ou
              explorar outra linha.
            </p>
          )}
          {feedback && (
            <div role="status" className={feedback.attempt.correct ? styles.idea : 'notice'}>
              <strong>
                {feedback.attempt.correct
                  ? 'Lance do repertório'
                  : feedback.revealed
                    ? 'Resposta do repertório'
                    : 'Revise este lance'}{' '}
                · {feedback.played}
              </strong>
              {!feedback.attempt.correct && !feedback.revealed && (
                <p>Esse lance não estava nas suas respostas salvas para esta posição.</p>
              )}
              {feedback.response && <p>Resposta automática · {feedback.response}</p>}
              {feedback.idea && <p>{feedback.idea}</p>}
              <small>Revisão agendada para {date(feedback.attempt.due)}</small>
            </div>
          )}
          {!finished && hint && (
            <p className="notice">{reference?.idea || 'Lembre-se da peça que planejou ativar.'}</p>
          )}
          {message && <p role="alert">{message}</p>}
          {!finished ? (
            <div className="actions">
              <button
                type="button"
                className="outline"
                disabled={pending || hint}
                onClick={() => giveHint(true)}
              >
                <Lightbulb /> Pedir dica
              </button>
              <button
                type="button"
                className="plain"
                disabled={pending}
                onClick={() => attempt(edges[0].uci, true)}
              >
                Ver resposta e continuar
              </button>
            </div>
          ) : (
            <button type="button" onClick={back}>
              Voltar ao estudo
            </button>
          )}
        </aside>
      </div>
    </>
  )
}

function LineDetail({
  line,
  group,
  library,
  ply,
}: {
  line: RepertoireLine
  group: RepertoireLine[]
  library: boolean
  ply: number
}) {
  const { save, write, report } = useApp()
  const [editor, edit] = useState<EditorMode>()
  const [practice, startPractice] = useState(false)
  const framesValid = (() => {
    try {
      return traceRepertoire(line.initialFen, line.moves).length > 1
    } catch {
      return false
    }
  })()
  if (!framesValid)
    return (
      <div className="panel stack">
        <h2>Linha indisponível</h2>
        <p>Os lances salvos não formam uma linha legal.</p>
        <a className="more" href="#repertoire">
          Voltar ao repertório
        </a>
      </div>
    )
  if (editor)
    return (
      <Editor
        initial={editor.line}
        onCancel={() => edit(undefined)}
        onSave={async (draft) => {
          const id = editor.replace ? draft.id : crypto.randomUUID()
          await save('lines', { ...draft, id })
          edit(undefined)
          go('repertoire/' + id)
        }}
      />
    )
  if (practice) return <Practice line={line} group={group} back={() => startPractice(false)} />
  return (
    <Study
      line={line}
      group={group}
      isLibrary={library}
      initialPly={ply}
      edit={edit}
      practice={() => startPractice(true)}
      remove={async () => {
        try {
          await write([], [{ collection: 'lines', id: line.id }])
          go('repertoire')
        } catch (error) {
          report((error as Error).message)
        }
      }}
    />
  )
}

export default function Repertoire() {
  const {
    list,
    route: [, id, ply],
    save,
  } = useApp()
  const saved = list<RepertoireLine>('lines').filter(validSavedLines)
  if (!id) return <LineList saved={saved} />
  if (id === 'catalog' || id.startsWith('eco-')) return <Catalog id={id === 'catalog' ? undefined : id} ply={Number(ply)} />
  if (id === 'classics') return <Classics />
  if (id === 'new')
    return (
      <Editor
        key={id}
        initial={blank()}
        onCancel={() => go('repertoire')}
        onSave={async (draft) => {
          const id = crypto.randomUUID()
          await save('lines', { ...draft, id })
          go('repertoire/' + id)
        }}
      />
    )
  const library = openingLibrary.find((line) => line.id === id) ?? classicGames.find((line) => line.id === id)
  const line = library ?? saved.find((line) => line.id === id)
  if (!line)
    return (
      <div className="panel stack">
        <h2>Linha não encontrada</h2>
        <a className="more" href="#repertoire">
          Voltar ao repertório
        </a>
      </div>
    )
  const group = library
    ? [library]
    : saved.filter((item) => repertoireGroup(item) === repertoireGroup(line))
  return (
    <LineDetail
      key={line.id + '-' + (ply ?? '')}
      line={line}
      group={group}
      library={!!library}
      ply={Number(ply)}
    />
  )
}
