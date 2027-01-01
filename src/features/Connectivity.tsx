import { useEffect, useState } from 'react'
export default function Connectivity() {
  const [offline, set] = useState(false),
    [ready, enable] = useState(false)
  useEffect(() => {
    const update = () => set(!navigator.onLine)
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => enable(true))
        .catch(() => enable(false))
    }
    update()
    window.addEventListener('offline', update)
    window.addEventListener('online', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return offline ? (
    <div className="notice" role="status">
      Sem conexão. O salvamento está indisponível.{' '}
      {ready && (
        <a className="more" href="/offline/index.html">
          Abrir lições offline
        </a>
      )}
    </div>
  ) : null
}
