import { useState, useEffect, useMemo, useRef } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Repeat2, Target } from 'lucide-react'
import { Chess } from 'chess.js'
import { useApp } from './store'
import { type Decision, decidePosition, expectation, formatScore, sanLine } from '@/domain/review'
import { presets } from '@/domain/engine'
import Insights, { Chart } from './Insights'
import { Notes } from './Games'
import Board from '@/components/Board'
import { playMoveSound, preloadMoveSound } from '@/components/board-sound'
import MoveBadge from '@/components/MoveBadge'
import type { Game } from '@/domain/game'
import { sources } from '@/domain/base'
import { useReviewSearch } from './useReviewSearch'
export default function Review({ game: g, start }: { game: Game; start: number }) {
  const [ply, select] = useState(Math.max(0, Math.min(start || 0, g.moves.length))),
    [flip, rotate] = useState(g.color === 'b'),
    [variation, explore] = useState<string[]>([]),
    [returnPly, resumeAt] = useState<number>()
  const { analysis, route } = useApp()
  const [selected, choose] = useState(route[3] || ''),
    [guided, guide] = useState<Decision>(),
    [attempt, answer] = useState(''),
    [hint, giveHint] = useState(false),
    [solution, showSolution] = useState(false),
    [original, toggleOriginal] = useState(false),
    [showBest, toggleBest] = useState(false),
    [audioUnavailable, showAudioUnavailable] = useState(false)
  useEffect(preloadMoveSound, [])
  const run = analysis.all.find((r) => r.gameId === g.id && (!selected || r.id === selected))
  const decision = run?.decisions[ply - 1]
  const solved = !!guided && attempt === guided.best.pv[0]
  const showAnswer = solved || solution
  const inVariation = variation.length > 0
  const previewPly = !inVariation && ply > 0 ? ply - 1 : ply
  const boardPly = showBest ? previewPly : ply
  const move = g.moves[boardPly - 1]
  const { board, history, moves } = useMemo(() => {
    const position = new Chess(g.initialFen)
    const previous = g.moves.slice(0, boardPly).map(({ uci }) => uci)
    for (const uci of previous) position.move(uci)
    const moves = variation.map((uci) => position.move(uci))
    return { board: position, history: [...previous, ...variation], moves }
  }, [g.initialFen, g.moves, boardPly, variation])
  const fen = board.fen()
  const positionEnd = board.isCheckmate() ? 'Xeque-mate' : board.isDraw() ? 'Empate' : undefined
  const triedMove = moves.at(-1)
  const line = moves.map(({ san }) => san)
  const comparison = useReviewSearch(triedMove ? ply + ':' + variation.join(' ') : undefined, async (engine) => {
    const { before, lan } = triedMove!
    const { lines, played } = await engine.comparePosition(g.initialFen, history.slice(0, -1), before, lan, 'Completa')
    return decidePosition(before, history.length, lan, lines, played)
  })
  const saved = showBest && !inVariation ? run?.decisions[boardPly] : undefined
  const savedBest = (original ? saved : saved?.deeper ?? saved)?.best
  const knownBest = savedBest && sanLine(fen, savedBest.pv).length ? savedBest : undefined
  // Complete the move comparison first so the suggestion doesn't start a competing search.
  const canSearchBest = showBest && !positionEnd && !knownBest && !comparison.busy
  const suggestion = useReviewSearch(canSearchBest ? history.join(' ') : undefined, async (engine) => {
    const [best] = await engine.search(g.initialFen, history, presets.Completa)
    if (!best || !sanLine(fen, best.pv).length) throw new Error('O motor ainda não confirmou um lance legal.')
    return best
  })
  const best = showBest && !positionEnd ? knownBest ?? suggestion.value : undefined
  const bestSan = best && sanLine(fen, best.pv)[0]
  const detail = inVariation ? comparison.value : original ? decision : decision?.deeper ?? decision
  const category = inVariation || !showBest ? detail?.category : undefined
  const destination = triedMove?.to ?? move?.uci.slice(2, 4)
  const score = best?.score ?? (inVariation ? comparison.value?.played.score
    : boardPly ? run?.decisions[boardPly - 1]?.played.score : run?.decisions[0]?.best.score)
  const balance = positionEnd === 'Xeque-mate' ? Number(board.turn() === 'b')
    : positionEnd === 'Empate' ? 0.5 : score ? expectation(score, 'w') : undefined
  const boardPanel = useRef<HTMLElement>(null)
  function reveal(i: number, playAudio = true) {
    seek(i, playAudio)
    if (window.matchMedia('(max-width: 880px)').matches) {
      boardPanel.current?.focus({ preventScroll: true })
      boardPanel.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }
  const movesPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = movesPanel.current
    if (!panel) return
    const current = panel.querySelector<HTMLElement>('[aria-current=true]')
    if (current) {
      const dy = current.getBoundingClientRect().top - panel.getBoundingClientRect().top
      if (dy < 0 || dy + current.offsetHeight > panel.clientHeight)
        panel.scrollTop += dy - panel.clientHeight / 2
    } else panel.scrollTop = 0
  }, [ply])
  function playReviewSound(san: string) {
    void playMoveSound(san).then((played) => {
      if (played !== undefined) showAudioUnavailable(!played)
    })
  }
  function seek(i: number, playAudio = false) {
    const next = Math.max(0, Math.min(i, g.moves.length))
    const recorded = g.moves[next - 1]
    if (playAudio && recorded && (next !== boardPly || inVariation)) playReviewSound(recorded.san)
    guide(undefined)
    answer('')
    giveHint(false)
    showSolution(false)
    toggleBest(false)
    select(next)
    explore([])
    resumeAt(undefined)
  }
  function startVariation(position: number, moves: string[]) {
    const san = sanLine(g.moves[position - 1]?.fen ?? g.initialFen, moves).at(-1)
    if (san) playReviewSound(san)
    reveal(position, false)
    resumeAt(ply)
    explore(moves)
  }
  function tryMove(uci: string) {
    if (guided) {
      answer(uci)
      return
    }
    if (!inVariation && g.moves[boardPly]?.uci === uci) {
      seek(boardPly + 1)
      return
    }
    toggleBest(false)
    if (!inVariation) {
      resumeAt(ply)
      select(boardPly)
    }
    explore([...variation, uci])
  }
  function undoVariation() {
    if (variation.length === 1) seek(returnPly ?? ply)
    else {
      toggleBest(false)
      explore(variation.slice(0, -1))
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, select')) return
      if (e.key === 'ArrowRight') seek(boardPly + 1, true)
      if (e.key === 'ArrowLeft') seek(boardPly - 1, true)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const player = (black: boolean) => {
    const clock = g.moves
      .slice(0, boardPly)
      .findLast((m) => m.fen.split(' ')[1] === (black ? 'w' : 'b'))?.clockMs
    return (
      <div className="player">
        <span className={'stone ' + (black ? 'b' : 'w')} />
        <b>{black ? g.black : g.white}</b>
        <small>{black ? g.blackRating : g.whiteRating}</small>
        {clock != null && (
          <time>
            {Math.floor(clock / 60000)}:{String(Math.floor(clock / 1000) % 60).padStart(2, '0')}
          </time>
        )}
      </div>
    )
  }
  return (
    <>
      <a className="back" href="#games">
        <ChevronLeft /> Partidas
      </a>
      <div className="workspace">
        <section
          ref={boardPanel}
          tabIndex={-1}
          style={{ scrollMarginTop: 72 }}
          aria-label="Posição em revisão"
        >
          {player(!flip)}
          <div className="boardFrame">
            {!guided && (balance !== undefined || inVariation) && (
              <div className="eval" aria-hidden="true" style={{ flexDirection: flip ? 'column' : 'column-reverse' }}>
                <div style={{ height: (balance ?? 0.5) * 100 + '%' }} />
              </div>
            )}
            <Board
              fen={fen}
              flipped={flip}
              lastMove={variation.at(-1) || move?.uci}
              arrow={guided ? showAnswer ? guided.best.pv[0] : undefined : best?.pv[0]}
              disabled={!!positionEnd || (!!guided && showAnswer)}
              annotation={category && destination && !guided ? {
                square: destination,
                mark: <MoveBadge category={category} compact />,
              } : undefined}
              onMove={tryMove}
            />
          </div>
          {player(flip)}
          <div className="controls">
            {(
              [
                [0, ChevronFirst, 'Início'],
                [boardPly - 1, ChevronLeft, 'Anterior'],
                [boardPly + 1, ChevronRight, 'Próximo'],
                [g.moves.length, ChevronLast, 'Fim'],
              ] as const
            ).map(([to, Icon, label]) => (
              <button
                key={label}
                aria-label={label}
                disabled={to === boardPly || to < 0 || to > g.moves.length}
                onClick={() => seek(to, true)}
              >
                <Icon />
              </button>
            ))}
            <button aria-label="Girar tabuleiro" onClick={() => rotate(!flip)}>
              <Repeat2 />
            </button>
          </div>
          {audioUnavailable && <p role="status">O navegador não conseguiu reproduzir o som deste lance.</p>}
          {!guided && (
            <div className="reviewSuggestion">
              {(!positionEnd || showBest || (!inVariation && ply > 0)) && (
                <button type="button" className="outline" aria-pressed={showBest} onClick={() => toggleBest(!showBest)}>
                  <Target /> {showBest ? 'Ocultar melhor lance' : 'Ver melhor lance'}
                </button>
              )}
              {showBest && (
                <div className="reviewSuggestionText" role="status">
                  {!inVariation && ply > 0 && <small>Posição antes de {g.moves[ply - 1].san}</small>}
                  {bestSan && best ? <b>{bestSan} · {formatScore(best.score)}</b>
                    : positionEnd ? <small>{positionEnd}. A posição terminou.</small>
                      : suggestion.error ? <small>{suggestion.error}</small>
                        : <small>Buscando o melhor lance…</small>}
                </div>
              )}
              {showBest && suggestion.error && (
                <button type="button" className="plain" onClick={suggestion.retry}>Buscar novamente</button>
              )}
              {!showBest && triedMove && (
                <div className="reviewSuggestionText" role="status">
                  {comparison.value ? <b className="moveHeading">
                    {triedMove.san} <MoveBadge category={comparison.value.category} />
                  </b> : comparison.busy ? <small>Avaliando {triedMove.san}…</small>
                    : <small>A análise de {triedMove.san} precisa ser repetida.</small>}
                </div>
              )}
            </div>
          )}
          {run?.decisions.length && !guided ? (
            <Chart run={run} ply={ply} seek={(i) => seek(i, true)} variation={inVariation} />
          ) : null}
        </section>
        <aside>
          <span className="label">
            {g.id === 'example' ? 'Exemplo didático' : sources[g.provider]} · {g.result}
          </span>
          <h2>{g.opening || 'Revisão da partida'}</h2>
          {guided && (
            <div className="stack">
              <h4>Como você jogaria de {guided.side === 'w' ? 'brancas' : 'pretas'}?</h4>
              {showAnswer ? (
                <>
                  <b role="status">{solved ? 'Você encontrou a primeira escolha do motor.' : 'Veja a resposta indicada pela seta.'}</b>
                  <p>{guided.explanation}</p>
                </>
              ) : (
                <>
                  {attempt && <p role="status">{sanLine(fen, [attempt])[0]} não foi a primeira escolha do motor. Tente outro lance.</p>}
                  {hint && <p className="notice">Examine as possibilidades da peça em {guided.best.pv[0]?.slice(0, 2)}.</p>}
                </>
              )}
              <div className="actions">
                {!showAnswer && !hint && <button className="outline" onClick={() => giveHint(true)}>Pedir dica</button>}
                {showAnswer ? (
                  <button className="outline" onClick={() => seek(guided.ply)}>Ver comparação</button>
                ) : (
                  <button className="plain" onClick={() => showSolution(true)}>Revelar resposta</button>
                )}
              </div>
            </div>
          )}
          {inVariation && (
            <section className="stack reviewVariation" aria-labelledby="reviewVariationHeading">
              <h3 id="reviewVariationHeading">Análise da variante</h3>
              <div className="actions">
                <button className="outline" onClick={undoVariation}>Desfazer lance</button>
                <button className="plain" onClick={() => seek(returnPly ?? ply)}>Voltar à partida</button>
              </div>
              <small className="reviewVariationLine">{line.join(' · ')}</small>
              {comparison.value && triedMove && (
                <div className="stack">
                  <h4 className="moveHeading">{triedMove.san} <MoveBadge category={comparison.value.category} /></h4>
                  <p>{comparison.value.explanation}</p>
                  <small>Avaliação das brancas · {positionEnd ?? formatScore(comparison.value.played.score)}</small>
                  <small>
                    Linha avaliada · {sanLine(triedMove.before, comparison.value.played.pv).slice(0, 6).join(' ')}
                  </small>
                </div>
              )}
              {comparison.error && (
                <>
                  <p role="alert">{comparison.error}</p>
                  <button className="outline" onClick={comparison.retry}>Reavaliar lance</button>
                </>
              )}
              {analysis.current === g.id && (
                <div className="between">
                  <small>Partida · {run?.decisions.length ?? 0} de {g.moves.length} lances analisados</small>
                  <button className="plain" onClick={analysis.stop}>Pausar análise</button>
                </div>
              )}
            </section>
          )}
          {g.id === 'example' && (
            <p>
              Acompanhe o bispo e a dama das brancas. Os dois miram f7, uma casa que só o rei preto
              protege no início.
            </p>
          )}
          {!guided && !inVariation && g.id !== 'example' && (
            <Insights
              game={g}
              run={run}
              choose={choose}
              original={original}
              toggleOriginal={toggleOriginal}
              ply={ply}
              seek={reveal}
              variant={startVariation}
              guide={(d) => {
                reveal(d.ply - 1, false)
                rotate(d.side === 'b')
                guide(d)
              }}
            />
          )}
          {!guided && (
            <>
              <h4>Lances</h4>
              <div ref={movesPanel} className="moves">
                {g.moves.map((m, i) => {
                  const [, turn, , , , full] = (g.moves[i - 1]?.fen || g.initialFen).split(' ')
                  const base = run?.decisions[i]
                  const label = (original ? base : base?.deeper ?? base)?.category
                  const notation = (turn === 'w' ? full + '. ' : !i ? full + '… ' : '') + m.san
                  return (
                    <button key={i} aria-current={ply === i + 1} onClick={() => reveal(i + 1)}
                      aria-label={label ? notation + ' · ' + label : undefined}>
                      {notation}
                      {label && <MoveBadge category={label} compact />}
                    </button>
                  )
                })}
              </div>
              <p>Mova uma peça para explorar uma variante. Use ← e → para percorrer a partida.</p>
              <a className="more" href={'#studies/new/' + g.id + '/' + ply}>
                Salvar posição da partida como estudo
              </a>
              {g.id !== 'example' && <Notes game={g} />}
            </>
          )}
        </aside>
      </div>
    </>
  )
}
