import '@fontsource-variable/dm-sans/index.css'
import './global.css'
export const metadata = {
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
