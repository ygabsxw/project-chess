import { Presets } from './analysis'
import { useState } from 'react'
import { api, useApp, go } from './store'
import { download } from '@/domain/base'
export default function Settings() {
  const { profile, change, user, records } = useApp()
  const [action, pick] = useState('register'),
    [error, msg] = useState(''),
    [busy, wait] = useState(false)
  async function submit(data: FormData, task = action) {
    wait(true)
    msg('')
    try {
      const response = await api<{ notice?: string }>('auth', {
        ...Object.fromEntries(data),
        action: task,
        ...(task === 'delete' || task === 'register' ? { owner: user?.id } : {}),
      })
      if (response.notice) msg(response.notice)
      else {
        go('today')
        location.reload()
      }
    } catch (e) {
      msg((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <header>
        <h1>Configurações</h1>
      </header>
      <div className="split">
        <section className="panel stack">
          <h3>Preferências de estudo</h3>
          <a className="more" href="#games/import">
            Gerenciar perfis conectados
          </a>
          <label>
            Nível
            <select value={profile.level} onChange={(e) => change({ level: e.target.value })}>
              {['Iniciante', 'Intermediário', 'Avançado'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Meta semanal
            <select value={profile.weekly} onChange={(e) => change({ weekly: +e.target.value })}>
              {[1, 2, 3, 4, 5, 6, 7].map((x) => (
                <option value={x} key={x}>
                  {x} {x === 1 ? 'dia' : 'dias'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Análise padrão
            <Presets value={profile.preset || 'Rápida'} onChange={(preset) => change({ preset })} />
          </label>
          <label>
            Aparência
            <select value={+profile.dark} onChange={(e) => change({ dark: !!+e.target.value })}>
              <option value="0">Clara</option>
              <option value="1">Escura</option>
            </select>
          </label>
          <small>
            Stockfish.js 19 Lite ·{' '}
            <a className="more" href="/engine/GPL.txt">
              GPLv3
            </a>{' '}
            ·{' '}
            <a
              className="more"
              href="https://github.com/nmrugg/stockfish.js/tree/6ab3d63f7fe06d609b113f1caff2eac039542843"
            >
              Código-fonte
            </a>
          </small>
          <button
            className="outline"
            onClick={() => download('meus-estudos.json', JSON.stringify(records))}
          >
            Exportar meus dados
          </button>
        </section>
        <section className="panel stack">
          <h3>{user?.email || 'Perfil de visitante'}</h3>
          {user?.conversionPending ? (
            <p>Confirme o cadastro definindo a senha para este e-mail.</p>
          ) : user?.guest ? (
            <>
              <p>
                Crie uma conta do Project Chess para manter seus estudos se perder o acesso a este
                navegador. Entrar em outra conta não transfere dados de visitante.
              </p>
              <div className="tabs">
                <button aria-current={action === 'register'} onClick={() => pick('register')}>
                  Criar conta
                </button>
                <button aria-current={action === 'login'} onClick={() => pick('login')}>
                  Entrar
                </button>
              </div>
            </>
          ) : (
            <button className="outline" disabled={busy} onClick={() => submit(new FormData(), 'logout')}>
              Sair da conta
            </button>
          )}
          {(user?.guest || user?.conversionPending || action === 'delete') && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                submit(new FormData(e.currentTarget))
              }}
            >
              {action === 'delete' ? (
                <label>
                  Para apagar sua conta e todos os seus dados, digite EXCLUIR
                  <input required name="confirmation" pattern="EXCLUIR" />
                </label>
              ) : (
                <label>
                  E-mail
                  <input
                    type="email"
                    required
                    name="email"
                    defaultValue={user?.email ?? undefined}
                    autoComplete="email"
                  />
                </label>
              )}
              {(action !== 'delete' || !user?.guest) && (
                <label>
                  Senha do Project Chess (mín. 12 no cadastro)
                  <input
                    required
                    type="password"
                    minLength={action === 'register' ? 12 : 1}
                    name="password"
                    autoComplete={action === 'register' ? 'new-password' : 'current-password'}
                  />
                </label>
              )}
              <button disabled={busy}>
                {action === 'delete'
                  ? 'Apagar definitivamente'
                  : action === 'login'
                    ? 'Entrar'
                    : 'Cadastrar'}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="plain" onClick={() => pick(action === 'delete' ? 'register' : 'delete')}>
            {action === 'delete' ? 'Cancelar exclusão' : 'Excluir conta e dados'}
          </button>
        </section>
      </div>
    </>
  )
}
