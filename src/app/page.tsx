'use client'
import {
  Sun,
  MessagesSquare,
  ChartNoAxesCombined,
  BookOpen,
  House,
  Settings2,
  Moon,
  Layers,
} from 'lucide-react'
import { Context, useWorkspace, useApp } from '@/features/store'
import Connectivity from '@/features/Connectivity'
import Coach from '@/features/Coach'
import Progress from '@/features/Progress'
import Repertoire from '@/features/Repertoire'
import Library from '@/features/Library'
import Studies from '@/features/Studies'
import Learn from '@/features/Learn'
import Games from '@/features/Games'
import Today from '@/features/Today'
import Train from '@/features/Train'
import Review from '@/features/Review'
import Settings from '@/features/Settings'
import Profile, { Avatar } from '@/features/Profile'
import SignIn from '@/features/SignIn'
import { example } from '@/domain/base'
import { isRegistered } from '@/domain/profile'
const links = [
  ['today', 'Hoje', House],
  ['games', 'Partidas', Layers],
  ['learn', 'Aprender', BookOpen],
  ['progress', 'Evolução', ChartNoAxesCombined],
  ['coach', 'Professor', MessagesSquare],
] as const
function Screen() {
  const {
    route: [page, id, start, run, mode],
    games,
  } = useApp()
  const game = id === 'example' ? example : games.find((g) => g.id === id)
  if (page === 'review' && game)
    return <Review key={[id, start, run].join('/')} game={game} start={Number(start)} />
  if (page === 'train') return <Train />
  if (page === 'settings') return <Settings />
  if (page === 'profile') return <Profile />
  if (page === 'games') return <Games />
  if (page === 'repertoire') return <Repertoire key={id} />
  if (page === 'library') return <Library key={id} />
  if (page === 'studies') return <Studies key={id + '-' + start} />
  if (page === 'learn') return <Learn />
  if (page === 'coach') return <Coach key={[id, start, run, mode].join('/')} />
  if (page === 'progress') return <Progress />
  return <Today />
}
export default function Page() {
  const app = useWorkspace()
  const {
    user,
    ready,
    profile,
    identity,
    change,
    route: [page],
    error,
    report,
  } = app
  if (!ready || !isRegistered(user)) {
    return (
      <div className="shell">
        <div className="top">
          <div className="wrap bar">
            <div className="brand"><span /> Project Chess</div>
          </div>
        </div>
        {ready ? <SignIn user={user} /> : (
          <main className="wrap">
            {error ? <div role="alert">{error} <button onClick={() => location.reload()}>Tentar de novo</button></div>
              : <p role="status">Abrindo o Project Chess…</p>}
          </main>
        )}
      </div>
    )
  }
  return (
    <Context.Provider value={app}>
      <div className={profile.dark ? 'shell dark' : 'shell'}>
        <div className="top">
          <div className="wrap bar">
            <a href="#today" className="brand">
              <span />
              Project Chess
            </a>
            <nav>
              {links.map(([key, title, Icon]) => (
                <a
                  key={key}
                  href={'#' + key}
                  aria-current={
                    key ===
                    ({
                      review: 'games',
                      train: 'learn',
                      studies: 'learn',
                      library: 'learn',
                      repertoire: 'learn',
                    }[page] || page)
                  }
                >
                  <Icon />
                  {title}
                </a>
              ))}
            </nav>
            <div className="tools">
              <button
                className="icon"
                aria-label="Trocar tema"
                onClick={() => change({ dark: !profile.dark })}
              >
                {profile.dark ? <Sun /> : <Moon />}
              </button>
              <a className="icon" aria-label="Configurações" href="#settings">
                <Settings2 />
              </a>
              <a aria-label="Meu perfil" className="button avatar" href="#profile" aria-current={page === 'profile' ? 'page' : undefined}>
                <Avatar photo={identity?.avatar} name={identity?.name || user?.email || undefined} size={40} />
              </a>
            </div>
          </div>
        </div>
        <main className="wrap">
          <Connectivity />
          {app.analysis.current && app.analysis.current !== app.route[1] && (
            <div className="between notice">
              <a className="more" href={'#review/' + app.analysis.current}>
                Análise em andamento · Abrir
              </a>
              <button className="plain" onClick={app.analysis.stop}>
                Pausar
              </button>
            </div>
          )}
          {error && (
            <div className="notice" role="alert">
              {error}{' '}
              <button onClick={() => (user ? report('') : location.reload())}>
                {user ? 'Fechar' : 'Tentar de novo'}
              </button>
            </div>
          )}
          <Screen />
        </main>
      </div>
    </Context.Provider>
  )
}
