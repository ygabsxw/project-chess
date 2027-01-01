import { useState, useEffect, useRef } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Repeat2 } from 'lucide-react'
import { Chess } from 'chess.js'
import { useApp } from './store'
import { type Decision, expectation, sanLine } from '@/domain/review'
import Insights, { Chart } from './Insights'
import { Notes } from './Games'
import Board from '@/components/Board'
import { playMoveSound } from '@/components/board-sound'
import MoveBadge from '@/components/MoveBadge'
import type { Game } from '@/domain/game'
import { sources } from '@/domain/base'
export default function Review({ game: g, start }: { game: Game; start: number }) {
  const [ply, select] = useState(Math.max(0, Math.min(start || 0, g.moves.length))),
    [flip, rotate] = useState(g.color === 'b'),
    [variation, explore] = useState<string[]>([])
  const { analysis, route } = useApp()
  const [selected, choose] = useState(route[3] || ''),
    [guided, guide] = useState<Decision>(),
    [attempt, answer] = useState(''),
    [hint, giveHint] = useState(false),
    [solution, showSolution] = useState(false),
    [original, toggleOriginal] = useState(false)
  const run = analysis.all.find((r) => r.gameId === g.id && (!selected || r.id === selected))
  const decision = run?.decisions[ply - 1]
  const category = (original ? decision : decision?.deeper ?? decision)?.category
  const solved = !!guided && attempt === guided.best.pv[0]
  const showAnswer = solved || solution
  const score = ply ? run?.decisions[ply - 1]?.played.score : run?.decisions[0]?.best.score
  const move = g.moves[ply - 1],
    fen = move?.fen || g.initialFen
  const boardPanel = useRef<HTMLElement>(null)
  function reveal(i: number) {
    seek(i)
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
  function seek(i: number) {
    guide(undefined)
    answer('')
    giveHint(false)
    showSolution(false)
    select(Math.max(0, Math.min(i, g.moves.length)))
    explore([])
  }
  function stepForward() {
    if (ply < g.moves.length) playMoveSound()
    seek(ply + 1)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, select')) return
      if (e.key === 'ArrowRight') stepForward()
      if (e.key === 'ArrowLeft') seek(ply - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const board = new Chess(fen)
  const line = variation.map((m) => board.move(m).san)
  const player = (black: boolean) => {
    const clock = g.moves
      .slice(0, ply)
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
            {score && !guided && !variation.length && (
              <div className="eval" style={{ flexDirection: flip ? 'column' : 'column-reverse' }}>
                <div style={{ height: expectation(score, 'w') * 100 + '%' }} />
              </div>
            )}
            <Board
              fen={board.fen()}
              flipped={flip}
              lastMove={variation.at(-1) || move?.uci}
              arrow={guided && showAnswer ? guided.best.pv[0] : undefined}
              disabled={!!guided && showAnswer}
              annotation={category && move && !guided && !variation.length ? {
                square: move.uci.slice(2, 4),
                mark: <MoveBadge category={category} compact />,
              } : undefined}
              onMove={(uci) => {
                if (guided) answer(uci)
                else explore([...variation, uci])
              }}
            />
          </div>
          {player(flip)}
          <div className="controls">
            {(
              [
                [0, ChevronFirst, 'Início'],
                [ply - 1, ChevronLeft, 'Anterior'],
                [ply + 1, ChevronRight, 'Próximo'],
                [g.moves.length, ChevronLast, 'Fim'],
              ] as const
            ).map(([to, Icon, label]) => (
              <button
                key={label}
                aria-label={label}
                disabled={to === ply || to < 0 || to > g.moves.length}
                onClick={label === 'Próximo' ? stepForward : () => seek(to)}
              >
                <Icon />
              </button>
            ))}
            <button aria-label="Girar tabuleiro" onClick={() => rotate(!flip)}>
              <Repeat2 />
            </button>
          </div>
          {run?.decisions.length && !guided && !variation.length ? (
            <Chart run={run} ply={ply} seek={seek} />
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
          {variation.length > 0 && (
            <div className="notice">
              Exploração · {line.join(' ')}{' '}
              <button className="plain" onClick={() => explore([])}>
                Voltar à partida
              </button>
            </div>
          )}
          {g.id === 'example' && (
            <p>
              Acompanhe o bispo e a dama das brancas. Os dois miram f7, uma casa que só o rei preto
              protege no início.
            </p>
          )}
          {variation.length > 0 && (
            <button className="outline" onClick={() => explore(variation.slice(0, -1))}>
              Desfazer lance
            </button>
          )}
          {!guided && !variation.length && g.id !== 'example' && (
            <Insights
              game={g}
              run={run}
              choose={choose}
              original={original}
              toggleOriginal={toggleOriginal}
              ply={ply}
              seek={reveal}
              variant={(i, v) => {
                reveal(i)
                explore(v)
              }}
              guide={(d) => {
                reveal(d.ply - 1)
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
