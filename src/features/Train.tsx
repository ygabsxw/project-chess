import { useState, useEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import { ChevronLeft, Lightbulb, ArrowRight } from 'lucide-react'
import Board from '@/components/Board'
import { Engine } from '@/domain/engine'
import { sanLine } from '@/domain/review'
import { date } from '@/domain/base'
import { schedule, acceptable, type Attempt, type Exercise } from '@/domain/training'
import { usePlan, type Session, starter } from './plan'
import { useApp, go, row } from './store'

export default function Train() {
  const {
    route: [, id],
    save,
  } = useApp()
  const { sessions, pool, recent } = usePlan()
  const session = sessions.find((s) => s.id === id)
  if (session?.ended) {
    const trials = recent.filter((a) => a.session === id)
    return (
      <section className="panel stack summary">
        <h2>Sessão concluída</h2>
        <p>
          {trials.filter((a) => a.correct && !a.help).length} acertos sem ajuda em {trials.length}{' '}
          tentativas. {session.skipped} posições puladas.
        </p>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            await save('sessions', {
              ...session,
              reflection: String(new FormData(e.currentTarget).get('reflection')),
            })
            go('today')
          }}
        >
          <label>
            O que você vai observar na próxima partida?
            <textarea maxLength={1000} name="reflection" defaultValue={session.reflection} />
          </label>
          <button>Salvar reflexão</button>
        </form>
        <a href="#progress" className="more">
          Ver evolução <ArrowRight />
        </a>
      </section>
    )
  }
  const task =
    session?.tasks[session.index] || pool.find((e) => e.id === id) || (!id ? starter : undefined)
  if (!task)
    return (
      <a className="button" href="#learn">
        Escolher outro exercício
      </a>
    )
  return <Solve key={id + '-' + session?.index} task={task} session={session} />
}
function Solve({ task: t, session: s }: { task: Exercise; session?: Session }) {
  const { games, save, write, report, list } = useApp()
  const savedFeedback = s?.feedback
  const restored = savedFeedback && (savedFeedback.trial.correct || !savedFeedback.trial.uci)
    ? savedFeedback : undefined
  const [hint, help] = useState(0),
    [busy, wait] = useState(false),
    [trial, record] = useState<Attempt | undefined>(restored?.trial),
    [line, show] = useState<string[]>(restored?.line || []),
    [frame, step] = useState(restored ? 1 : 0),
    [miss, reject] = useState(''),
    [retry, again] = useState(0)
  const ref = useRef<Engine | null>(null)
  const elapsed = useRef(0),
    start = useRef(0)
  useEffect(() => {
    elapsed.current = 0
    const visibility = () => {
      const now = performance.now()
      if (start.current) elapsed.current += now - start.current
      start.current = document.hidden ? 0 : now
    }
    start.current = 0
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      ref.current?.stop()
      ref.current = null
    }
  }, [retry])
  const c = new Chess(t.fen)
  const side = c.turn()
  for (const u of line.slice(0, frame)) c.move(u)
  const game = games.find((g) => g.id === t.gameId)
  const prev = list<Attempt>('attempts')
    .filter((a) => a.exercise === t.id && a.id !== trial?.id)
    .sort((a, b) => b.at.localeCompare(a.at))[0]
  async function play(uci: string, reveal = false) {
    if (busy || trial) return
    wait(true)
    reject('')
    const time = elapsed.current + (start.current ? performance.now() - start.current : 0)
    try {
      let match = t.lines.find((l) => l[0] === uci)
      if (!match && game && t.ply) {
        const engine = new Engine()
        ref.current = engine
        try {
          await engine.init()
          const { lines, played } = await engine.compare(game, t.ply, 'Completa', uci)
          if (acceptable(lines[0], played, side)) match = played.pv
        } finally {
          engine.stop()
          ref.current = null
        }
      }
      const at = new Date().toISOString(),
        correct = !!match && !reveal
      const a: Attempt = {
        id: crypto.randomUUID(),
        exercise: t.id,
        at,
        correct,
        help: hint > 0 || reveal,
        uci: reveal ? '' : uci,
        elapsed: Math.round(time),
        theme: t.theme,
        session: s?.id,
        ...schedule(prev, correct, hint > 0 || reveal, at),
      }
      const solution = match || t.lines[0]
      const completed = correct || reveal
      await write([
        row('attempts', a),
        row('exercises', t),
        ...(s && (completed || s.feedback) ? [row('sessions', {
          ...s, feedback: completed ? { trial: a, line: solution } : undefined,
        })] : []),
      ])
      if (!completed) {
        reject(sanLine(t.fen, [uci])[0])
        return
      }
      record(a)
      show(solution)
      step(correct ? Math.min(2, solution.length) : 1)
    } catch (e) {
      report((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function advance(skip = false) {
    if (!s) {
      go('learn')
      return
    }
    const add = trial && !trial.correct && !s.retries.includes(t.id)
    const tasks = add ? [...s.tasks, t] : s.tasks
    const next = {
      ...s,
      feedback: undefined,
      index: s.index + 1,
      tasks,
      retries: add ? [...s.retries, t.id] : s.retries,
      skipped: s.skipped + Number(skip),
      ended: s.index + 1 >= tasks.length ? new Date().toISOString() : undefined,
    }
    await save('sessions', next)
  }
  async function grade(level: 'easy' | 'hard') {
    if (!trial) return
    const next = { ...trial, ...schedule(prev, trial.correct, trial.help, trial.at, level) }
    await write([
      row('attempts', next),
      ...(s ? [row('sessions', { ...s, feedback: { trial: next, line } })] : []),
    ])
    record(next)
  }
  return (
    <>
      <a className="back" href="#learn">
        <ChevronLeft /> Aprender
      </a>
      <div className="workspace">
        <section>
          <Board
            fen={c.fen()}
            flipped={side === 'b'}
            onMove={play}
            lastMove={line[frame - 1]}
            disabled={busy || !!trial}
            arrow={!trial && hint >= 3 ? t.solution : undefined}
          />
          {trial && (
            <div className="controls">
              <button onClick={() => step(0)}>Início</button>
              <button disabled={!frame} onClick={() => step(frame - 1)}>
                Anterior
              </button>
              <button disabled={frame === line.length} onClick={() => step(frame + 1)}>
                Próximo
              </button>
            </div>
          )}
        </section>
        <aside>
          <span className="label">
            {t.theme} · {s ? s.index + 1 + ' de ' + s.tasks.length : 'Prática livre'}
          </span>
          <h2>{t.title}</h2>
          {!trial ? (
            <>
              <p>{t.prompt}</p>
              {!t.gameId && <b>{side === 'w' ? 'Brancas' : 'Pretas'} jogam</b>}
              {miss && <p className="notice" role="status">{miss} não resolveu a posição. Tente outro lance.</p>}
              {hint > 0 && (
                <p className="notice">
                  {hint === 1
                    ? t.hint
                    : hint === 2
                      ? 'Observe a peça em ' + t.solution.slice(0, 2) + '.'
                      : 'Siga a seta para testar a solução.'}
                </p>
              )}
              {busy ? (
                <p role="status">Conferindo o lance…</p>
              ) : (
                <div className="actions">
                  {hint < 3 && (
                    <button className="outline" onClick={() => help(hint + 1)}>
                      <Lightbulb />
                      {hint ? 'Outra dica' : 'Pedir dica'}
                    </button>
                  )}
                  <button className="plain" onClick={() => play(t.solution, true)}>
                    Ver solução
                  </button>
                  {s && (
                    <button className="plain" onClick={() => advance(true)}>
                      Pular
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <h3 role="status">
                {trial.correct
                  ? trial.help
                    ? 'Resolvido com ajuda'
                    : 'Muito bem!'
                  : 'Vamos rever a posição'}
              </h3>
              <p>
                {trial.correct
                  ? 'Linha aceita'
                  : !trial.uci
                    ? 'Solução'
                    : 'Sua tentativa · ' + sanLine(t.fen, [trial.uci])[0] + ' · Linha de estudo'}{' '}
                <b>{sanLine(t.fen, line).join(' ')}</b>
              </p>
              <p>{t.explanation}</p>
              <div className="notice">Próxima revisão · {date(trial.due)}</div>
              {trial.correct && !trial.help && (
                <div className="actions">
                  <button className="outline" onClick={() => grade('hard')}>
                    Difícil
                  </button>
                  <button className="outline" onClick={() => grade('easy')}>
                    Fácil
                  </button>
                </div>
              )}
              {!trial.correct && (
                <button
                  className="outline"
                  onClick={() => {
                    record(undefined)
                    help(0)
                    show([])
                    step(0)
                    reject('')
                    again(retry + 1)
                  }}
                >
                  Tentar novamente
                </button>
              )}
              <button onClick={() => advance()}>
                {s ? 'Continuar' : 'Concluir treino'}
                <ArrowRight />
              </button>
              {game && (
                <a className="more" href={'#review/' + game.id + '/' + t.ply}>
                  Reabrir partida de origem
                </a>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  )
}
