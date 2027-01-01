import Image from 'next/image'
import { Camera, RefreshCw, UserRound } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { pace, sources } from '@/domain/base'
import type { Provider } from '@/domain/game'
import {
  avatarFormat, avatarLimit, displayNameLimit, handlePattern, identityId, pendingId, providers,
  type Account, type Identity, type PendingLink, type PublicRating,
} from '@/domain/profile'
import { findAccount, providerRequest } from './accounts'
import { row, useApp } from './store'

export function Avatar({ photo, name, size }: { photo?: string; name?: string; size: number }) {
  return photo && avatarFormat.test(photo)
    ? <Image className="profilePhoto" src={photo} width={size} height={size} alt="" unoptimized />
    : name?.trim() ? Array.from(name.trim())[0].toLocaleUpperCase('pt-BR') : <UserRound aria-hidden />
}

async function resizePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Escolha uma imagem JPG, PNG ou WebP de até 8 MB.')
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Não foi possível abrir a foto.')
  })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível preparar a foto.')
    const crop = Math.min(image.width, image.height)
    context.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, 256, 256)
    const photo = canvas.toDataURL('image/webp', 0.85)
    if (!avatarFormat.test(photo) || photo.length > avatarLimit) throw new Error('Não foi possível redimensionar a foto.')
    return photo
  } finally {
    image.close()
  }
}

function PersonalDetails() {
  const { identity, save, user } = useApp()
  const [photo, setPhoto] = useState(identity?.avatar)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function choosePhoto(file: File) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      setPhoto(await resizePhoto(file))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function submit(data: FormData) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const name = String(data.get('name') ?? '').trim()
      await save<Identity>('profiles', { id: identityId, name: name || undefined, avatar: photo })
      setNotice('Perfil salvo.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel stack">
      <div className="profileCardHeader">
        <div className="profilePortrait" aria-hidden>
          <Avatar photo={photo} name={identity?.name || user?.email || undefined} size={72} />
        </div>
        <div>
          <h2>{identity?.name || 'Dados pessoais'}</h2>
          <p>{user?.email}</p>
        </div>
      </div>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        void submit(new FormData(e.currentTarget))
      }}>
        <label>
          Nome de exibição
          <input name="name" autoComplete="nickname" maxLength={displayNameLimit} defaultValue={identity?.name} />
        </label>
        <label>
          <span className="label"><Camera /> Foto de perfil</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void choosePhoto(file)
            }} />
        </label>
        <div className="actions">
          <button disabled={busy}>Salvar perfil</button>
          {photo && <button className="plain" type="button" disabled={busy} onClick={() => {
            setPhoto(undefined)
            setNotice('')
          }}>Remover foto</button>}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}

type Ratings = { ratings: PublicRating[]; checkedAt: string }

function RatingCard({ account, onUnlink, disabled }: {
  account: Account
  onUnlink: () => void
  disabled: boolean
}) {
  const { user } = useApp()
  const [snapshot, setSnapshot] = useState<Ratings>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [attempt, refresh] = useState(0)
  const { provider, handle } = account
  const owner = user!.id

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      providerRequest<Ratings>(owner, provider, handle, 'ratings')
        .then((data) => { if (active) setSnapshot(data) })
        .catch((e) => { if (active) setError(e.message) })
        .finally(() => { if (active) setBusy(false) })
    }, 0)
    return () => { active = false; clearTimeout(timer) }
  }, [owner, provider, handle, attempt])

  const root = provider === 'chesscom' ? 'https://www.chess.com/member/' : 'https://lichess.org/@/'
  return (
    <div className="profileAccount stack">
      <h4><a className="more" href={root + encodeURIComponent(handle)}>{handle}</a></h4>
      {!!snapshot?.ratings.length && (
        <dl className="ratingList">
          {snapshot.ratings.map(({ speed, value, provisional }) => (
            <div key={speed}>
              <dt>{pace(speed)}</dt>
              <dd>{value.toLocaleString('pt-BR')}{provisional && <small>Provisório</small>}</dd>
            </div>
          ))}
        </dl>
      )}
      {busy ? <small role="status">Consultando ratings…</small> : error ? (
        <small role="status">{error}</small>
      ) : snapshot && !snapshot.ratings.length ? <small>Sem ratings disponíveis.</small> : null}
      {snapshot && <small>Consultado em {new Date(snapshot.checkedAt).toLocaleString('pt-BR')}</small>}
      <div className="actions">
        <button className="outline" disabled={busy || disabled} onClick={() => {
          setBusy(true)
          setError('')
          refresh((count) => count + 1)
        }}>
          <RefreshCw /> Atualizar ratings
        </button>
        <button className="plain" disabled={disabled} onClick={onUnlink}>Desvincular</button>
      </div>
    </div>
  )
}

function Platform({ provider }: { provider: Provider }) {
  const { list, user, write } = useApp()
  const accounts = list<Account>('accounts').filter((account) => account.provider === provider)
  const pending = list<PendingLink>('profiles').find((record) => record.id === pendingId(provider))
  const [handle, setHandle] = useState(pending?.handle ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const pendingHandle = pending?.handle

  async function connect(username: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const account = await findAccount(user!.id, provider, username, accounts)
      await write([row('accounts', account)], pending ? [{ collection: 'profiles', id: pending.id }] : [])
      setHandle('')
      setNotice(account.handle + ' vinculado.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const applyPendingLink = useEffectEvent(connect)
  useEffect(() => {
    if (!pendingHandle) return
    const timer = setTimeout(() => { void applyPendingLink(pendingHandle) }, 0)
    return () => clearTimeout(timer)
  }, [pendingHandle])

  async function unlink(account: Account) {
    if (!confirm('Desvincular ' + account.handle + ' e manter as partidas importadas?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await write([], [{ collection: 'accounts', id: account.id }])
      setNotice(account.handle + ' desvinculado.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel stack">
      <h3>{sources[provider]}</h3>
      {accounts.map((account) => <RatingCard
        key={account.id + ':' + account.handle}
        account={account}
        onUnlink={() => { void unlink(account) }}
        disabled={busy}
      />)}
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        void connect(handle)
      }}>
        <label>
          Nome público no {sources[provider]}
          <input required pattern={handlePattern} maxLength={40} autoCapitalize="none" spellCheck={false}
            autoComplete="off" disabled={busy} value={handle} onChange={(e) => setHandle(e.target.value)} />
        </label>
        <button className="outline" disabled={busy}>{busy ? 'Aguarde…' : 'Vincular ' + sources[provider]}</button>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  )
}

export default function Profile() {
  return (
    <>
      <header>
        <h1>Meu perfil</h1>
      </header>
      <div className="split">
        <PersonalDetails />
        <section className="stack">
          <h2>Contas vinculadas</h2>
          <p>Veja os ratings públicos por modalidade e importe partidas pelo histórico.</p>
          {providers.map((provider) => <Platform key={provider} provider={provider} />)}
          <a className="more" href="#games/import">Importar partidas de contas vinculadas</a>
        </section>
      </div>
    </>
  )
}
