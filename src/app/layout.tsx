import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/dm-sans/index.css'
import './global.css'
export const viewport: Viewport = { themeColor: '#1b493b', viewportFit: 'cover' }
export const metadata: Metadata = {
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent' },
  icons: { apple: '/offline/180.png' },
  title: 'Project Chess · Estudo pessoal',
  description: 'Revise suas partidas e treine com seus próprios lances.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  )
}
