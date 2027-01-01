import { usePlan } from './plan'
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Flag,
  GraduationCap,
  History,
  Plus,
  Target,
} from 'lucide-react'
import { go, useApp } from './store'
import { pace, opponent, outcome, sources, date } from '@/domain/base'
import type { Game } from '@/domain/game'
export function GameLink({ game: g }: { game: Game }) {
  return (
    <a className="item" href={'#review/' + g.id}>
      <span className="tile">
        <span className={'stone ' + g.color} />
      </span>
      <div className="grow">
        <b>{opponent(g)}</b>
        <small>
          {sources[g.provider]} · {pace(g.speed)} · {date(g.endedAt || g.playedOn)}
        </small>
      </div>
      <strong>{outcome(g)}</strong>
      <ChevronRight size={17} />
    </a>
  )
}
export default function Today() {
  const { games, profile, list } = useApp()
  const { tasks, active, due, start } = usePlan()
  const now = new Date()
  const days = Array.from(
    { length: 7 },
    (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + i),
  )
  const sessions = list<{ id: string; at: string }>('attempts')
  const studied = days.map((d) => sessions.some((s) => date(s.at) === date(d.toISOString())))
  const n = studied.filter(Boolean).length
  return (
    <>
      <header>
        <div>
          <h1>Hoje</h1>
          <p className="calendar">
            {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <button className="outline" onClick={() => go('games/import')}>
          <Plus />
          Importar partida
        </button>
      </header>
      <div className="today">
        <section className="hero">
          <div className="illustration" />
          <div className="heroCopy">
            <span className="label">
              <Target />
              SESSÃO DIÁRIA
            </span>
            <h2>Treino do dia</h2>
            <p>
              {active
                ? 'Continue da posição em que parou.'
                : !tasks.length
                  ? 'Revisões em dia. Escolha um estudo para praticar.'
                  : tasks.length === 1 && !tasks[0].gameId
                    ? tasks[0].title + ' · Pratique em cerca de 2 minutos.'
                    : tasks.length +
                      ' exercícios · cerca de ' +
                      tasks.length * 2 +
                      ' min. ' +
                      (due.length
                        ? Math.min(due.length, tasks.length) + ' para revisar.'
                        : tasks.some((t) => t.gameId)
                          ? 'Revise suas decisões.'
                          : 'Pratique diferentes temas.')}
            </p>
            <button onClick={() => (active ? go('train/' + active.id) : start())}>
              {active ? 'Retomar sessão' : tasks.length ? 'Iniciar treino' : 'Escolher estudo'}
              <ArrowRight />
            </button>
          </div>
        </section>
        <section className="week">
          <div className="between">
            <h3>Sua semana</h3>
            <a href="#settings" aria-label="Ajustar meta">
              <Flag size={19} />
            </a>
          </div>
          <div className="weekCount">
            <b>{n}</b> de {profile.weekly} dias de treino
          </div>
          <div className="days">
            {days.map((d, i) => (
              <div key={i} className={d.getDay() === now.getDay() ? 'current' : ''}>
                <small>{'STQQSSD'[i]}</small>
                <span className={studied[i] ? 'done' : ''}>{studied[i] ? '✓' : d.getDate()}</span>
              </div>
            ))}
          </div>
          <a className="more" href="#progress">
            Ver evolução <ArrowRight />
          </a>
        </section>
        <section>
          <div className="between">
            <h3>Partidas recentes</h3>
            <a className="more" href="#games">
              Ver todas <ChevronRight />
            </a>
          </div>
          {games.length ? (
            games.slice(0, 3).map((g) => <GameLink game={g} key={g.id} />)
          ) : (
            <div className="empty">
              <History size={29} />
              <h4>Revise sua primeira partida</h4>
              <p>Conecte o Chess.com, o Lichess ou importe um PGN.</p>
              <a className="more" href="#games/import">
                Adicionar partida <ArrowRight />
              </a>
            </div>
          )}
        </section>
        <section>
          <div className="between">
            <h3>Estudo livre</h3>
            <a className="more" href="#learn">
              Ajustar plano
            </a>
          </div>
          <a className="item" href="#review/example">
            <span className="tile">
              <BookOpen />
            </span>
            <div className="grow">
              <b>Mate pastor</b>
              <small>Revisão de exemplo</small>
            </div>
            <ChevronRight />
          </a>
          <a className="item" href="#train">
            <span className="tile gold">
              <GraduationCap />
            </span>
            <div className="grow">
              <b>Última fileira</b>
              <small>Desafio de mate</small>
            </div>
            <ChevronRight />
          </a>
        </section>
      </div>
    </>
  )
}
