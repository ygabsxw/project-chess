import { useState } from 'react'
import { sources } from '@/domain/base'
import { displayNameLimit, handlePattern, providers } from '@/domain/profile'
import { api, go, type User } from './store'

export default function SignIn({ user }: { user?: User }) {
  const [action, setAction] = useState<'register' | 'login'>(user?.conversionPending ? 'register' : 'login')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const finishing = user?.conversionPending
  const registering = action === 'register'

  async function submit(data: FormData) {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      let owner = user?.id
      if (registering && !owner) {
        owner = (await api<{ user: User }>('auth', { action: 'guest' })).user.id
      }
      const fields = Object.fromEntries([...data].filter(([, value]) => String(value).trim() !== ''))
      const response = await api<{ user: User | null; notice?: string }>('auth', {
        ...fields, action, ...(registering ? { owner } : {}),
      })
      if (response.user && !response.user.guest && !response.user.conversionPending) {
        go(registering ? 'profile' : 'today')
        location.reload()
      } else if (response.notice) {
        setNotice(response.notice)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function deleteGuest() {
    if (!user?.guest || !confirm('Apagar definitivamente os estudos deste perfil de visitante?')) return
    setBusy(true)
    try {
      await api('auth', { action: 'delete', owner: user.id, confirmation: 'EXCLUIR' })
      location.reload()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="wrap authPage">
      <section className="panel stack">
        <h1>{finishing ? 'Concluir cadastro' : registering ? 'Crie sua conta' : 'Entre na sua conta'}</h1>
        {!finishing && (
          <div className="tabs">
            {(['login', 'register'] as const).map((option) => (
              <button key={option} disabled={busy} aria-current={action === option} onClick={() => {
                setAction(option)
                setNotice('')
                setError('')
              }}>
                {option === 'login' ? 'Entrar' : 'Criar conta'}
              </button>
            ))}
          </div>
        )}
        {user?.guest && registering && <p>O cadastro mantém os estudos deste perfil de visitante.</p>}
        <form className="stack" key={action} onSubmit={(e) => {
          e.preventDefault()
          void submit(new FormData(e.currentTarget))
        }}>
          <label>
            E-mail
            <input type="email" name="email" autoComplete="email" required
              defaultValue={finishing ? user.email ?? undefined : undefined} readOnly={finishing} />
          </label>
          <label>
            {registering ? 'Senha do Project Chess (mín. 12 caracteres)' : 'Senha do Project Chess'}
            <input type="password" name="password" required maxLength={72}
              minLength={registering ? 12 : 1} autoComplete={registering ? 'new-password' : 'current-password'} />
          </label>
          {registering && !finishing && (
            <>
              <label>
                Nome de exibição (opcional)
                <input name="name" maxLength={displayNameLimit} autoComplete="nickname" />
              </label>
              <fieldset className="signupLinks stack">
                <legend>Vincular contas (opcional)</legend>
                {providers.map((provider) => (
                  <label key={provider}>
                    Nome público no {sources[provider]}
                    <input name={provider} pattern={handlePattern} maxLength={40}
                      autoCapitalize="none" autoComplete="off" spellCheck={false} />
                  </label>
                ))}
              </fieldset>
            </>
          )}
          <button disabled={busy}>{busy ? 'Aguarde…' : registering ? 'Cadastrar' : 'Acessar conta'}</button>
        </form>
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {user?.guest && (
          <button className="plain" disabled={busy} onClick={deleteGuest}>Apagar dados de visitante</button>
        )}
      </section>
    </main>
  )
}
