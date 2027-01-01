import '@fontsource-variable/dm-sans/index.css'
import './global.css'
export const viewport = { themeColor: '#1b493b' }
export const metadata = {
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
