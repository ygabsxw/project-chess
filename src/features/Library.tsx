'use client'

import { useEffect, useRef, useState } from 'react'
import { Chess, type Color } from 'chess.js'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Lightbulb,
  RotateCcw,
  Target,
} from 'lucide-react'
import Board from '@/components/Board'
import { date } from '@/domain/base'
import { Engine } from '@/domain/engine'
import {
  curriculum,
  endgames,
  endgameResult,
  lessonTracks,
  replayEndgame,
  type Endgame,
  type EndgameResult,
  type Lesson,
  type LessonTrack,
} from '@/domain/lessons'
import { schedule, type Attempt } from '@/domain/training'
import { useApp } from './store'

const trackInfo = {
  Tática: {
    Icon: Target,
    description: 'Encontre duas ameaças no mesmo lance e reconheça peças cravadas.',
  },
  Estratégia: { Icon: BookOpen, description: 'Dê função às peças e ganhe tempo no desenvolvimento.' },
  Finais: {
    Icon: Flag,
    description: 'Converta vantagens, promova peões e reconheça posições de empate.',
  },
}
const levelName = (level: number) => (level === 1 ? 'Iniciante' : 'Intermediário')
const colorName = (side: Color) => (side === 'w' ? 'Brancas' : 'Pretas')

function latestAttempts(attempts: Attempt[]): Map<string, Attempt> {
  const latest = new Map<string, Attempt>()
  for (const attempt of attempts) {
    const previous = latest.get(attempt.exercise)
    if (!previous || previous.at < attempt.at) latest.set(attempt.exercise, attempt)
  }
  return latest
}

function Overview() {
  const { list } = useApp()
  const latest = latestAttempts(list<Attempt>('attempts'))
  const [track, setTrack] = useState<LessonTrack | ''>('')
  const sections = track ? [track] : lessonTracks

  return (
    <>
      <header>
        <div className="stack">
          <a className="more" href="#learn">
            <ChevronLeft /> Aprender
          </a>
          <h1>Biblioteca</h1>
          <p>Estude um conceito e aplique-o no tabuleiro.</p>
        </div>
      </header>
      <nav className="tabs" aria-label="Trilhas de estudo">
        <button
          type="button"
          aria-pressed={track === ''}
          aria-current={track === ''}
          onClick={() => setTrack('')}
        >
          Todas
        </button>
        {lessonTracks.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={track === name}
            aria-current={track === name}
            onClick={() => setTrack(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      <div className="split">
        <div className="stack">
          {sections.map((name) => {
            const entries = curriculum.filter((lesson) => lesson.track === name)
            const { Icon, description } = trackInfo[name]
            const completed = entries.filter(({ exercise }) => latest.get(exercise.id)?.correct).length

            return (
              <section key={name} aria-label={name}>
                <div className="between">
                  <h2>{name}</h2>
                  <small>
                    {completed} de {entries.length} resolvidos
                  </small>
                </div>
                <p>{description}</p>
                <div>
                  {entries.map(({ exercise, practice }) => {
                    const attempt = latest.get(exercise.id)
                    return (
                      <a className="item" href={'#library/' + exercise.id} key={exercise.id}>
                        <span className="tile">{attempt?.correct ? <Check /> : <Icon />}</span>
                        <div className="grow">
                          <b>{exercise.title}</b>
                          <small>
                            {levelName(exercise.difficulty)}
                            {practice && ' · Exercício e prática'}
                          </small>
                        </div>
                        {attempt && <small>{attempt.correct ? 'Resolvido' : 'Rever'}</small>}
                        <ChevronRight aria-hidden="true" />
                      </a>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
        <aside className="panel stack" aria-label="Finais contra o motor">
          <h2>Jogue o final</h2>
          <p>Pratique posições originais até cumprir o objetivo. O Stockfish joga do outro lado.</p>
          <div>
            {endgames.map((practice) => {
              const attempt = latest.get(practice.id)
              return (
                <a className="item" href={'#library/' + practice.id} key={practice.id}>
                  <div className="grow">
                    <b>{practice.title}</b>
                    <small>{attempt ? 'Revisão · ' + date(attempt.due) : 'Contra o motor local'}</small>
                  </div>
                  <ChevronRight aria-hidden="true" />
                </a>
              )
            })}
          </div>
        </aside>
      </div>
    </>
  )
}

function LessonDetail({ lesson }: { lesson: Lesson }) {
  const { exercise, track, principle, practice } = lesson
  const side = new Chess(exercise.fen).turn()
  return (
    <>
      <a className="back" href="#library">
        <ChevronLeft /> Biblioteca
      </a>
      <div className="workspace">
        <section aria-label="Posição da lição">
          <Board fen={exercise.fen} flipped={side === 'b'} />
        </section>
        <aside className="stack">
          <p className="label">
            {track} · {levelName(exercise.difficulty)}
          </p>
          <h1>{exercise.title}</h1>
          <p>{principle}</p>
          <div className="notice stack">
            <b>{colorName(side)} jogam</b>
            <p>{exercise.prompt}</p>
          </div>
          <div className="actions">
            <a className="button" href={'#train/' + exercise.id}>
              Resolver exercício <ArrowRight />
            </a>
            {practice && (
              <a className="more" href={'#library/' + practice}>
                Jogar contra o motor <ChevronRight />
              </a>
            )}
          </div>
        </aside>
      </div>
    </>
  )
}

const finishText: Record<EndgameResult['reason'], string> = {
  mate: 'O rei em xeque ficou sem saída. A posição terminou em xeque-mate.',
  promotion: 'O peão promoveu e a nova peça ficou a salvo.',
  stalemate: 'Empate por afogamento. O lado a jogar não tem lance legal e seu rei está fora de xeque.',
  repetition: 'Empate. A mesma posição ocorreu três vezes com o mesmo lado a jogar.',
  'fifty-moves': 'Empate pela regra dos 50 lances sem captura ou movimento de peão.',
  material: 'Empate por material insuficiente para dar xeque-mate.',
  captured: 'O peão ou a peça recém-promovida foi capturado.',
}

function EndgamePractice({ practice, restart }: { practice: Endgame; restart: () => void }) {
  const { list, save } = useApp()
  const [history, setHistory] = useState<string[]>([])
  const [hint, setHint] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState<Attempt>()
  const [saved, setSaved] = useState(false)
  const engine = useRef<Engine | null>(null)
  const working = useRef(false)
  const disposed = useRef(false)
  const activeSince = useRef(0)
  const activeTime = useRef(0)

  useEffect(() => {
    disposed.current = false
    activeTime.current = 0
    activeSince.current = 0
    const measure = () => {
      const now = performance.now()
      if (activeSince.current) activeTime.current += now - activeSince.current
      activeSince.current = document.hidden ? 0 : now
    }
    measure()
    document.addEventListener('visibilitychange', measure)
    return () => {
      disposed.current = true
      document.removeEventListener('visibilitychange', measure)
      engine.current?.stop()
      engine.current = null
    }
  }, [])

  const game = replayEndgame(practice.fen, history)
  const player = new Chess(practice.fen).turn()
  const result = endgameResult(game, player, practice.goal)
  const playerTurn = game.turn() === player

  async function persist(trial: Attempt) {
    setFailure('')
    try {
      await save('attempts', trial)
      if (!disposed.current) setSaved(true)
    } catch (error) {
      if (!disposed.current) setFailure((error as Error).message)
    }
  }

  async function finish(board: Chess, moves: string[]) {
    const outcome = endgameResult(board, player, practice.goal)
    if (!outcome) return false
    engine.current?.stop()
    engine.current = null

    const previous = latestAttempts(list<Attempt>('attempts')).get(practice.id)
    const at = new Date().toISOString()
    const trial: Attempt = {
      id: crypto.randomUUID(),
      exercise: practice.id,
      at,
      correct: outcome.success,
      help: hint,
      uci: moves[0],
      elapsed: Math.round(
        activeTime.current + (activeSince.current ? performance.now() - activeSince.current : 0),
      ),
      theme: 'Finais',
      ...schedule(previous, outcome.success, hint, at),
    }
    setAttempt(trial)
    await persist(trial)
    return true
  }

  async function reply(moves: string[]) {
    if (working.current || disposed.current) return
    working.current = true
    setBusy(true)
    setFailure('')
    try {
      const position = replayEndgame(practice.fen, moves)
      const legal = position.moves({ verbose: true })
      let response: string
      if (legal.length === 1) {
        response = legal[0].lan
      } else {
        if (!engine.current) {
          engine.current = new Engine()
          await engine.current.init()
        }
        const [line] = await engine.current.search(practice.fen, moves, { ms: 250, pv: 1 })
        response = line.pv[0]
      }
      if (disposed.current) return
      position.move(response)
      const next = [...moves, response]
      setHistory(next)
      await finish(position, next)
    } catch (error) {
      engine.current?.stop()
      engine.current = null
      if (!disposed.current) setFailure((error as Error).message)
    } finally {
      working.current = false
      if (!disposed.current) setBusy(false)
    }
  }

  async function play(move: string) {
    if (working.current || result || !playerTurn) return
    const position = replayEndgame(practice.fen, history)
    position.move(move)
    const next = [...history, move]
    setHistory(next)
    if (endgameResult(position, player, practice.goal)) {
      working.current = true
      setBusy(true)
      try {
        await finish(position, next)
      } finally {
        working.current = false
        if (!disposed.current) setBusy(false)
      }
    } else {
      await reply(next)
    }
  }

  return (
    <>
      <a className="back" href={'#library/' + practice.lessonId}>
        <ChevronLeft /> Voltar à lição
      </a>
      <div className="workspace">
        <section className="stack" aria-label="Tabuleiro da prática">
          <Board
            fen={game.fen()}
            flipped={player === 'b'}
            lastMove={history.at(-1)}
            onMove={play}
            disabled={busy || !!result || !playerTurn}
          />
          {history.length > 0 && (
            <details>
              <summary>Histórico de lances</summary>
              <p>{game.history().join(' · ')}</p>
            </details>
          )}
        </section>
        <aside className="stack">
          <p className="label">Finais · Prática</p>
          <h1>{practice.title}</h1>
          <p>{practice.prompt}</p>
          <div className="notice stack" role="status" aria-live="polite">
            {result ? (
              <>
                <b>{result.success ? 'Objetivo cumprido' : 'Fim da prática'}</b>
                <p>{finishText[result.reason]}</p>
              </>
            ) : (
              <b>
                {playerTurn
                  ? 'Sua vez · ' + colorName(player)
                  : 'Vez do Stockfish · ' + colorName(game.turn())}
              </b>
            )}
            {saved && <small>Próxima revisão · {date(attempt?.due)}</small>}
          </div>
          {hint && !result && <p>{practice.hint}</p>}
          {failure && <p role="alert">{failure}</p>}
          <div className="actions">
            {!result && (
              <button
                type="button"
                className="outline"
                onClick={() => setHint(true)}
                disabled={hint || busy}
              >
                <Lightbulb /> Pedir dica
              </button>
            )}
            {!result && failure && !playerTurn && (
              <button type="button" onClick={() => void reply(history)}>
                Tentar resposta novamente
              </button>
            )}
            {result && attempt && failure && !saved && (
              <button type="button" onClick={() => void persist(attempt)}>
                Tentar salvar novamente
              </button>
            )}
            {history.length > 0 && (
              <button type="button" className="outline" onClick={restart}>
                <RotateCcw /> {result ? 'Jogar novamente' : 'Reiniciar posição'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </>
  )
}

function EndgameScreen({ practice }: { practice: Endgame }) {
  const [round, changeRound] = useState(0)
  return <EndgamePractice key={round} practice={practice} restart={() => changeRound(round + 1)} />
}

export default function Library() {
  const {
    route: [, id],
  } = useApp()
  const practice = endgames.find((entry) => entry.id === id)
  if (practice) return <EndgameScreen key={practice.id} practice={practice} />
  const lesson = curriculum.find((entry) => entry.exercise.id === id)
  if (lesson) return <LessonDetail lesson={lesson} />
  return <Overview />
}
