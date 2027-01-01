import { useState } from 'react'
import { ArrowRight, RefreshCw, Upload } from 'lucide-react'
import { api, row, useApp } from './store'
import { sources, opponent } from '@/domain/base'
import type { parsePgnBatch } from '@/domain/pgn'
import type { Game, ProviderProfile, Provider, SyncPage, GameSource, GameColor } from '@/domain/game'
function parseFile(pgn: string, color: GameColor) {
  return new Promise<ReturnType<typeof parsePgnBatch>>((resolve, reject) => {
    const worker = new Worker(new URL('../domain/parse.worker.ts', import.meta.url))
    const timer = window.setTimeout(fail, 30000)
    function done() {
      clearTimeout(timer)
      worker.terminate()
    }
    function fail() {
      done()
      reject(new Error('Não foi possível ler o PGN. Confira o arquivo ou tente um lote menor.'))
    }
    worker.onerror = fail
    worker.onmessage = (e) => {
      done()
      resolve(e.data)
    }
    worker.postMessage({ pgn, color })
  })
}
export type Account = {
  id: string
  provider: Provider
  handle: string
  cursor?: string
  at?: string
  more?: boolean
  direction?: string
  message?: string
}
export default function Import() {
  const { games, user, write, list, save } = useApp()
  const accounts = list<Account>('accounts')
  const [source, pick] = useState<GameSource>('chesscom'),
    [handle, setHandle] = useState(''),
    [pgn, text] = useState(''),
    [color, side] = useState<GameColor>('w')
  const [busy, wait] = useState(false),
    [notice, show] = useState(''),
    [first, link] = useState<Game>()
  async function sync(account?: Account, direction: 'recent' | 'older' = 'recent') {
    wait(true)
    show('')
    link(undefined)
    const job = {
      id: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      source: account?.provider || source,
      direction,
    }
    try {
      let incoming: Game[],
        message = ''
      if (!account && source === 'pgn') {
        const parsed = await parseFile(pgn, color)
        incoming = parsed.games
        message = parsed.errors
          .slice(0, 3)
          .map((e) => 'Partida ' + e.index + ' · ' + e.message)
          .join(' ')
      } else {
        if (!account) {
          const profile = await api<ProviderProfile>('sync', {
            owner: user!.id,
            provider: source,
            handle: handle.trim(),
            action: 'profile',
          })
          const id = source + ':' + profile.id
          account = accounts.find((a) => a.id === id) || {
            id,
            provider: source as Provider,
            handle: profile.handle,
          }
        }
        const { provider, handle: username, cursor } = account
        const page = await api<SyncPage>('sync', {
          owner: user!.id,
          provider,
          handle: username,
          action: 'games',
          cursor,
          direction,
        })
        incoming = page.games
        const { invalid, unfinished, unsupported } = page.skipped
        if (invalid + unfinished + unsupported)
          message =
            'Ignoradas por formato inválido (' +
            invalid +
            '), em andamento (' +
            unfinished +
            ') ou variante (' +
            unsupported +
            ').'
        account = {
          ...account,
          cursor: page.cursor,
          more: page.hasMore,
          direction,
          at: new Date().toISOString(),
        }
      }
      const known = new Map(games.map((g) => [g.id, g]))
      const unique = [...new Map(incoming.map((g) => [g.id, g])).values()]
      const changes: ReturnType<typeof row>[] = unique.map((g) => {
        const prior = known.get(g.id)
        const ids = new Set(prior?.accountIds)
        if (account) ids.add(account.id)
        return row('games', { ...g, ...prior, accountIds: [...ids] })
      })
      const count = unique.filter((g) => !known.has(g.id)).length
      const repeated=incoming.length-count
      const status = count + (count===1?' nova partida':' novas partidas')+' · '+repeated+(repeated===1?' repetida. ':' repetidas. ')+message
      if (account) changes.push(row('accounts', { ...account, message: status }))
      changes.push(row('syncs', { ...job, at: new Date().toISOString(), count, status }))
      if (!account) {
        // Keep batches under the API byte limit, including reconstructed positions.
        while (changes.length > 6) await write(changes.splice(0, 6))
      }
      await write(changes)
      show(status)
      link(unique[0])
    } catch (e) {
      const error = (e as Error).message
      show(error)
      await save('syncs', { ...job, at: new Date().toISOString(), error })
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="split">
        <section className="stack panel">
          <h3>Origem da partida</h3>
          <div className="tabs">
            {(Object.keys(sources) as GameSource[]).map((k) => (
              <button
                disabled={busy}
                aria-current={k === source}
                onClick={() => {
                  pick(k)
                  show('')
                  link(undefined)
                }}
                key={k}
              >
                {sources[k]}
              </button>
            ))}
          </div>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              void sync()
            }}
          >
            {source === 'pgn' ? (
              <>
                <label>
                  Arquivo PGN (até 40 partidas e 768 KiB)
                  <input
                    type="file"
                    accept=".pgn,.txt"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        if (f.size > 768 * 1024) {
                          show('Use um arquivo de até 768 KiB.')
                          text('')
                        } else {
                          text(await f.text())
                          show('')
                        }
                      }
                    }}
                  />
                </label>
                <label>
                  Ou cole o PGN da partida encerrada
                  <textarea
                    required
                    value={pgn}
                    onChange={(e) => text(e.target.value)}
                    placeholder={'[Event "…"]'}
                  />
                </label>
                <label>
                  Minha cor
                  <select value={color} onChange={(e) => side(e.target.value as GameColor)}>
                    <option value="w">Brancas</option>
                    <option value="b">Pretas</option>
                  </select>
                </label>
              </>
            ) : (
              <>
                <label>
                  Nome público no {sources[source]}
                  <input
                    autoComplete="off"
                    required
                    maxLength={50}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="Seu nome de usuário"
                  />
                </label>
                <p>
                  Usamos só o histórico público de partidas encerradas. O vínculo por nome não comprova a
                  posse do perfil.
                </p>
              </>
            )}
            <button disabled={busy}>
              <Upload />
              {busy ? 'Importando…' : source === 'pgn' ? 'Importar PGN' : 'Conectar e importar'}
            </button>
          </form>
          {notice && (
            <div role="status" className="notice stack">
              {notice}
              {first && (
                <a className="more" href={'#review/' + first.id}>
                  Revisar contra {opponent(first)} <ArrowRight />
                </a>
              )}
            </div>
          )}
          <small>Projeto independente, sem afiliação com Chess.com ou Lichess.</small>
        </section>
        <section className="stack">
          <h3>Perfis conectados</h3>
          {!accounts.length && (
            <p>
              Ao conectar seu primeiro perfil, você poderá buscar partidas novas e carregar meses
              anteriores aqui.
            </p>
          )}
          {accounts.map((a) => (
            <div className="panel stack" key={a.id}>
              <h4>
                {a.handle} · {sources[a.provider]}
              </h4>
              <small>
                {a.at && new Date(a.at).toLocaleString('pt-BR')} · {a.message}
              </small>
              <div className="actions">
                <button disabled={busy} onClick={() => sync(a)}>
                  <RefreshCw />
                  {a.more && a.direction === 'recent' ? 'Continuar sincronização' : 'Sincronizar'}
                </button>
                <button className="outline" disabled={busy} onClick={() => sync(a, 'older')}>
                  Mais antigas
                </button>
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Desvincular este perfil e manter suas partidas?'))
                      void write([], [{ collection: 'accounts', id: a.id }])
                  }}
                >
                  Desvincular
                </button>
              </div>
            </div>
          ))}
          <div className="panel stack">
            <h4>Como começar</h4>
            <p>
              Escolha uma partida no histórico para percorrer os lances. Indique seu nível e a meta de
              dias de estudo para personalizar o treino.
            </p>
            <a className="more" href="#settings">
              Ajustar preferências <ArrowRight />
            </a>
          </div>
        </section>
      </div>
    </>
  )
}
