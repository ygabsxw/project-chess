import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Project Chess',
    short_name: 'Project Chess',
    description: 'Revise partidas e pratique seus próprios erros.',
    lang: 'pt-BR',
    id: '/',
    start_url: '/',
    scope: '/',
    background_color: '#f8f9f6',
    theme_color: '#1b493b',
    display: 'standalone',
    icons: [192, 512].map((n) => ({
      src: '/offline/' + n + '.png',
      type: 'image/png',
      sizes: n + 'x' + n,
    })),
  }
}
