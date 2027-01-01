import { useState } from 'react'
import { Chess } from 'chess.js'
import { ChevronLeft, Lightbulb } from 'lucide-react'
import Board from '@/components/Board'
import { basic } from '@/domain/base'
import { useApp } from './store'
export default function Train() {
  const { save } = useApp()
  const [last, play] = useState(''),
    [help, hint] = useState(false)
  const c = new Chess(basic.fen)
  if (last) c.move(last)
  const correct = c.isCheckmate()
  return (
    <>
      <a className="back" href="#today">
        <ChevronLeft /> Hoje
      </a>
      <div className="workspace">
        <Board
          fen={c.fen()}
          lastMove={last}
          disabled={!!last}
          onMove={(uci) => {
            const game = new Chess(basic.fen)
            game.move(uci)
            play(uci)
            void save('attempts', {
              id: crypto.randomUUID(),
              exercise: basic.id,
              correct: game.isCheckmate(),
              at: new Date().toISOString(),
              uci,
              help,
            })
          }}
        />
        <aside>
          <span className="label">Tática · 1 de 1</span>
          <h2>{basic.title}</h2>
          <p>{basic.prompt}</p>
          {last ? (
            <div role="status">
              <h3>{correct ? 'Xeque-mate!' : 'Ainda há uma saída'}</h3>
              <p>
                {correct
                  ? 'A torre domina a fileira inteira. Os três peões bloqueiam a fuga do rei.'
                  : 'Confira se o rei está em xeque e sem casas para onde escapar.'}
              </p>
              {correct ? (
                <a className="button" href="#today">
                  Concluir treino
                </a>
              ) : (
                <button onClick={() => play('')}>Tentar novamente</button>
              )}
            </div>
          ) : help ? (
            <p className="notice">{basic.hint}</p>
          ) : (
            <button className="outline" onClick={() => hint(true)}>
              <Lightbulb />
              Pedir dica
            </button>
          )}
        </aside>
      </div>
    </>
  )
}
