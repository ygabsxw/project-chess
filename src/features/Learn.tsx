import { useState } from 'react'
import { BookOpen, GraduationCap, NotebookPen, ChevronRight, Repeat2 } from 'lucide-react'
import { useApp, go } from './store'
import { usePlan } from './plan'
import { date, opponent } from '@/domain/base'

export default function Learn() {
  const { profile, change, games } = useApp()
  const { pool, active, recent, last, due, tasks, start, sessions } = usePlan()
  const [filter, pick] = useState(''),
    [level, setLevel] = useState(0),
    [ignored, exclude] = useState<string[]>([])
  const [expanded, expand] = useState(false)
  const selected = tasks.filter((t) => !ignored.includes(t.id))
  const visible = pool.filter(
    (t) => (!filter || filter === t.theme) && (!level || t.difficulty === level),
  )
  return (
    <>
      <header>
        <h1>Aprender</h1>
        <a href="#progress" className="more">
          Evolução <ChevronRight />
        </a>
      </header>
      <div className="shelf">
        <a href="#repertoire">
          <span className="tile">
            <BookOpen />
          </span>
          <div>
            Repertório<small>Aberturas e suas linhas</small>
          </div>
          <ChevronRight />
        </a>
        <a href="#library">
          <span className="tile gold">
            <GraduationCap />
          </span>
          <div>
            Trilhas e finais<small>Conceitos e prática guiada</small>
          </div>
          <ChevronRight />
        </a>
        <a href="#studies">
          <span className="tile">
            <NotebookPen />
          </span>
          <div>
            Meus estudos<small>Posições e anotações</small>
          </div>
          <ChevronRight />
        </a>
      </div>
      <div className="today learn">
        <section className="stack">
          <div className="between">
            <h3>Exercícios</h3>
            <small>{due.length} para revisar</small>
          </div>
          <div className="filters">
            <select aria-label="Tema" value={filter} onChange={(e) => pick(e.target.value)}>
              <option value="">Todos os temas</option>
              {[...new Set(pool.map((t) => t.theme))].map((theme) => (
                <option key={theme}>{theme}</option>
              ))}
            </select>
            <select aria-label="Dificuldade" value={level} onChange={(e) => setLevel(+e.target.value)}>
              <option value={0}>Todos os níveis</option>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  Nível {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            {visible.slice(0, expanded ? undefined : 7).map((t) => (
              <a key={t.id} className="item" href={'#train/' + t.id}>
                <span className="tile">
                  <Repeat2 />
                </span>
                <div className="grow">
                  <b>{t.title}</b>
                  <small>
                    {t.gameId
                      ? 'Contra ' +
                        (games.filter((g) => g.id === t.gameId).map(opponent)[0] || 'adversário') +
                        ' · posição ' +
                        t.ply
                      : 'Estudo'}{' '}
                    · {t.theme} · Nível {t.difficulty}
                  </small>
                </div>
                <small>
                  {last(t.id) ? (due.includes(t) ? 'Revisar' : date(last(t.id)?.due)) : 'Novo'}
                </small>
                <ChevronRight />
              </a>
            ))}
          </div>
          {visible.length > 7 && (
            <button className="plain" onClick={() => expand(!expanded)}>
              {expanded ? 'Mostrar menos' : 'Ver todos os ' + visible.length + ' exercícios'}
            </button>
          )}
          {!visible.length && <p>Nenhum exercício neste filtro.</p>}
          {!pool.some((t) => t.gameId) && (
            <p>
              Analise uma{' '}
              <a className="more" href="#games">
                partida encerrada
              </a>
              . Quando houver um erro com solução confirmada, a posição aparecerá aqui.
            </p>
          )}
        </section>
        <section className="panel stack">
          <h3>Plano de hoje</h3>
          <label>
            Tempo disponível
            <select value={profile.minutes} onChange={(e) => change({ minutes: +e.target.value })}>
              {[5, 10, 15, 20, 25, 30, 40, 45, 60].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
          <label>
            Prioridade
            <select value={profile.focus} onChange={(e) => change({ focus: e.target.value })}>
              {['Equilibrado', 'Tática', 'Abertura', 'Finais', 'Estratégia', 'Defesa'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {active ? (
            <button onClick={() => go('train/' + active.id)}>Retomar sessão</button>
          ) : tasks.length ? (
            <>
              {tasks.map((t) => (
                <label className="check" key={t.id}>
                  <input
                    type="checkbox"
                    checked={!ignored.includes(t.id)}
                    onChange={(e) =>
                      exclude(
                        e.target.checked ? ignored.filter((id) => id !== t.id) : [...ignored, t.id],
                      )
                    }
                  />
                  {t.title}
                </label>
              ))}
              <button disabled={!selected.length} onClick={() => start(selected)}>
                Começar sessão · ~{selected.length * 2} min
              </button>
            </>
          ) : (
            <p>Revisões em dia. Você pode escolher qualquer exercício para praticar livremente.</p>
          )}
        </section>
        <section>
          <h3>Últimas tentativas</h3>
          {recent.length ? (
            recent.slice(0, 6).map((a) => (
              <div className="item" key={a.id}>
                <div className="grow">
                  <b>
                    {a.correct ? (a.help ? 'Com ajuda' : 'Sem ajuda') : 'Rever'} · {a.theme}
                  </b>
                  <small>
                    {date(a.at)} · {Math.round(a.elapsed / 1000)} s
                  </small>
                </div>
                <small>Revisão · {date(a.due)}</small>
              </div>
            ))
          ) : (
            <p>Resolva um exercício para agendar sua primeira revisão.</p>
          )}
        </section>
        <section>
          <h3>Diário</h3>
          {sessions.filter((s) => s.ended).length ? (
            sessions
              .filter((s) => s.ended)
              .slice(0, 5)
              .map((s) => (
                <a key={s.id} href={'#train/' + s.id} className="item">
                  <div>
                    <b>{date(s.started)}</b>
                    <p>{s.reflection || 'Registrar reflexão'}</p>
                  </div>
                </a>
              ))
          ) : (
            <p>Ao fechar uma sessão, registre o que quer lembrar.</p>
          )}
        </section>
      </div>
    </>
  )
}
