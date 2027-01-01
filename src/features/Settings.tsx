import { Presets } from './analysis'
import { useState } from 'react'
import { api, useApp, go } from './store'
import { download } from '@/domain/base'
import { moveSoundEnabled, setMoveSound } from '@/components/board-sound'
export default function Settings() {
  const { profile, change, user, records } = useApp()
  const [sound, setSound] = useState(moveSoundEnabled)
  const [deleting, setDeleting] = useState(false),
    [error, msg] = useState(''),
    [busy, wait] = useState(false)
  async function submit(data: FormData, task: 'delete' | 'logout') {
    wait(true)
    msg('')
    try {
      await api('auth', {
        ...Object.fromEntries(data),
        action: task,
        ...(task === 'delete' ? { owner: user?.id } : {}),
      })
      go('today')
      location.reload()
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
          <a className="more" href="#profile">
            Meu perfil e contas vinculadas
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
          <label className="check">
            <input type="checkbox" checked={sound} onChange={(e) => {
              setSound(e.target.checked)
              setMoveSound(e.target.checked)
            }} />
            Som ao mover peças neste navegador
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
          <h3>Minha conta</h3>
          <p>{user?.email}</p>
          <button className="outline" disabled={busy} onClick={() => submit(new FormData(), 'logout')}>
            Sair da conta
          </button>
          {deleting && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                submit(new FormData(e.currentTarget), 'delete')
              }}
            >
              <label>
                Para apagar sua conta e todos os seus dados, digite EXCLUIR
                <input required name="confirmation" pattern="EXCLUIR" />
              </label>
              <label>
                Senha do Project Chess
                <input required type="password" name="password" autoComplete="current-password" />
              </label>
              <button disabled={busy}>Apagar definitivamente</button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="plain" disabled={busy} onClick={() => setDeleting(!deleting)}>
            {deleting ? 'Cancelar exclusão' : 'Excluir conta e dados'}
          </button>
        </section>
      </div>
    </>
  )
}
