import { useEffect, useState } from 'react'
import { Chess } from 'chess.js'
import { ArrowRight, MessagesSquare } from 'lucide-react'
import Board from '@/components/Board'
import { questions, levels, type Answer } from '@/domain/coach'
import { critical, sanLine } from '@/domain/review'
import { complete } from '@/domain/runs'
import { date, opponent } from '@/domain/base'
import { api, go, useApp } from './store'

type Thread = { id: string; messages: { question: string; reply: Answer }[] }
export default function Coach() {
  const {
    games,
    user,
    analysis,
    profile,
    list,
    save,
    write,
    route: [, gameId, position, runId, mode],
  } = useApp()
  const [consent, allow] = useState(false),
    [model, configure] = useState<string>(),
    [level, choose] = useState(profile.level),
    [question, ask] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [variation, show] = useState<string[]>([])
  useEffect(() => {
    api<{ model: string }>('coach')
      .then((r) => configure(r.model))
      .catch(() => {})
  }, [])
  const available = games.filter((g) => complete(g, analysis.all)?.decisions.some((d) => d.reliable))
  const game = gameId ? games.find((g) => g.id === gameId) : available[0]
  const run = game && complete(game, runId ? analysis.all.filter((r) => r.id === runId) : analysis.all)
  const deep = mode === 'deep'
  const decisions =
    run?.decisions
      .map((x) => (deep && x.ply === Number(position) ? x.deeper : x))
      .filter((x): x is NonNullable<typeof x> => !!x?.reliable) || []
  const d =
    position && position !== '0'
      ? decisions.find((x) => x.ply === Number(position))
      : critical(decisions.filter((x) => x.side === game?.color))[0] || decisions[0]
  if (!game || !run || !d)
    return (
      <section className="panel stack summary">
        <MessagesSquare />
        <h2>Professor</h2>
        <p>
          {gameId
            ? 'Esta análise ou posição não possui evidência confiável disponível.'
            : 'Complete a análise de uma partida para conversar sobre uma posição com avaliação confiável.'}
        </p>
        <a href="#games" className="button">
          Escolher partida
        </a>
      </section>
    )
  const id = run.id + '.' + d.ply + (deep ? '.deep' : '')
  const messages = list<Thread>('threads').find((t) => t.id === id)?.messages || []
  const fen = game.moves[d.ply - 2]?.fen || game.initialFen
  const board = new Chess(fen)
  for (const m of variation) board.move(m)
  async function send(q: string) {
    if (!q.trim() || busy || !run || !d) return
    wait(true)
    warn('')
    try {
      const reply = await api<Answer>('coach', {
        owner: user?.id,
        run: run.id,
        deep,
        ply: d.ply,
        question: q,
        level,
        consent,
      })
      await save('threads', { id, messages: [...messages, { question: q, reply }].slice(-16) })
      ask('')
      show([])
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <header>
        <h1>Professor</h1>
        <a className="more" href={'#review/' + game.id + '/' + d.ply + '/' + run.id}>
          Abrir revisão <ArrowRight />
        </a>
      </header>
      <div className="workspace">
        <section>
          <Board
            fen={board.fen()}
            flipped={game.color === 'b'}
            lastMove={variation.at(-1)}
            arrow={!variation.length ? game.moves[d.ply - 1].uci : undefined}
          />
          <div className="between">
            <small>
              {variation.length
                ? 'Linha de análise · ' + sanLine(fen, variation).join(' ')
                : 'Posição antes de ' + game.moves[d.ply - 1].san + ' · seta do lance jogado'}
            </small>
            {!!variation.length && (
              <button className="plain" onClick={() => show([])}>
                Voltar
              </button>
            )}
          </div>
        </section>
        <aside>
          <div className="filters">
            <label>
              Partida
              <select value={game.id} onChange={(e) => go('coach/' + e.target.value)}>
                {(available.includes(game) ? available : [game, ...available]).map((g) => (
                  <option key={g.id} value={g.id}>
                    {opponent(g)} · {date(g.endedAt || g.playedOn)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Decisão
              <select
                value={d.ply}
                onChange={(e) => go('coach/' + game.id + '/' + e.target.value + '/' + run.id)}
              >
                {decisions.map((x) => (
                  <option key={x.ply} value={x.ply}>
                    {x.ply} · {game.moves[x.ply - 1].san} · {x.category}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <h3>
            {d.theme} · {game.moves[d.ply - 1].san}
          </h3>
          <div className="dialogue stack" aria-live="polite">
            {messages
              .slice()
              .reverse()
              .map(({ question: q, reply: r }, i) => (
                <div className="stack" key={i}>
                  <b>{q}</b>
                  <small>
                    {r.origin}
                    {r.warning ? ' · ' + r.warning : ''}
                  </small>
                  <p>{r.text}</p>
                  <div className="moves">
                    {sanLine(fen, r.line).map((m, j) => (
                      <button key={j} onClick={() => show(r.line.slice(0, j + 1))}>
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
          {!messages.length && (
            <p>
              Compare o lance jogado, a resposta adversária ou um método de treino. As respostas usam
              apenas esta posição analisada.
            </p>
          )}
          <div className="actions">
            {questions.map((q) => (
              <button className="outline" disabled={busy} key={q} onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              send(question)
            }}
          >
            <label>
              Detalhamento
              <select value={level} onChange={(e) => choose(e.target.value)}>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            {model ? (
              <label className="check">
                <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />
                Enviar pergunta, nível, posição e variantes ao Ollama do servidor ({model}) para orientar
                a explicação.
              </label>
            ) : (
              <small>
                O Stockfish calcula as avaliações e variantes. O Project Chess usa essas linhas e regras
                de xadrez para explicar o lance, a resposta do adversário ou uma ideia de treino.
              </small>
            )}
            <label>
              Sua pergunta
              <input
                maxLength={400}
                value={question}
                onChange={(e) => ask(e.target.value)}
                placeholder="O que eu poderia ter previsto?"
              />
            </label>
            <button disabled={busy || !question.trim()}>{busy ? 'Consultando…' : 'Perguntar'}</button>
          </form>
          {error && <p role="alert">{error}</p>}
          {messages.length > 0 && (
            <button
              disabled={busy}
              className="plain"
              onClick={async () => {
                if (confirm('Limpar esta conversa?')) {
                  await write([], [{ collection: 'threads', id }])
                  show([])
                }
              }}
            >
              Limpar conversa
            </button>
          )}
        </aside>
      </div>
    </>
  )
}
