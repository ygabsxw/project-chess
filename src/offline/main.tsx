import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Chess } from 'chess.js'
import { curriculum } from '@/domain/lessons'
import Board from '@/components/Board'
import './offline.css'

function Offline() {
  const [index, select] = useState(0),
    [move, play] = useState(''),
    [miss, reject] = useState(0),
    [hint, help] = useState(false)
  const { exercise: e, principle } = curriculum[index]
  const board = new Chess(e.fen),
    flipped = board.turn() === 'b'
  if (move) board.move(move)
  const [revealed, reveal] = useState(false)
  function attempt(uci: string) {
    if (e.lines.some((line) => line[0] === uci)) play(uci)
    else reject((count) => count + 1)
  }
  function reset() {
    play('')
    help(false)
    reject(0)
    reveal(false)
  }
  return (
    <main>
      <h1>Project Chess · Offline</h1>
      <p>As lições estão disponíveis para prática livre. As tentativas offline não são salvas.</p>
      <div className="layout">
        <Board fen={board.fen()} lastMove={move} flipped={flipped} onMove={attempt} disabled={!!move} />
        <section>
          <label>
            Escolha uma lição
            <select
              value={index}
              onChange={(ev) => {
                reset()
                select(Number(ev.target.value))
              }}
            >
              {curriculum.map(({ exercise: x }, i) => (
                <option key={x.id} value={i}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <h2>{e.title}</h2>
          <p>{principle}</p>
          <strong>{flipped ? 'Pretas' : 'Brancas'} jogam</strong>
          <p>{e.prompt}</p>
          {move ? (
            <div role="status">
              <b>{revealed ? 'Solução' : 'Muito bem!'}</b>
              <p>{e.explanation}</p>
              <button
                onClick={() => {
                  reset()
                  if (!revealed) select((index + 1) % curriculum.length)
                }}
              >
                {revealed ? 'Repetir' : 'Próxima lição'}
              </button>
            </div>
          ) : (
            <>
              {!!miss && <p key={miss} role="status">Tente outro lance.</p>}
              {hint ? <p>{e.hint}</p> : <button onClick={() => help(true)}>Pedir dica</button>}
              <button onClick={() => {
                reveal(true)
                play(e.solution)
              }}>Ver solução</button>
            </>
          )}
        </section>
      </div>
      <button onClick={() => location.replace('/')}>Tentar reconectar</button>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Offline />)
