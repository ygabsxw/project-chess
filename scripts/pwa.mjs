import { build } from 'esbuild'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
mkdirSync('public/offline', { recursive: true })
const sounds = ['move', 'capture', 'check', 'promotion']
const audioFiles = sounds.map((sound) => sound + '.wav')
for (const file of [...audioFiles, ...sounds.map((sound) => sound + '.mp3')]) {
  copyFileSync('src/components/audio/' + file, 'public/offline/' + file)
}
for (const size of [180, 192, 512])
  await sharp('public/logo.svg', { density: 1024 })
    .resize(size, size)
    .png()
    .toFile('public/offline/' + size + '.png')
await build({
  entryPoints: ['src/offline/main.tsx'],
  bundle: true,
  minify: true,
  legalComments: 'linked',
  outfile: 'public/offline/study.js',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
})
writeFileSync(
  'public/offline/index.html',
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1b493b">
<meta name="apple-mobile-web-app-capable" content="yes">
<title>Project Chess · Offline</title><link rel="icon" href="/offline/192.png">
<link rel="stylesheet" href="/offline/study.css"></head><body><div id="root"></div>
<script src="/offline/study.js"></script></body></html>`,
)
const files = ['index.html', 'study.css', 'study.js', ...audioFiles, '180.png', '192.png', '512.png']
const hash = createHash('sha256')
for (const f of files) hash.update(readFileSync('public/offline/' + f))
const name = 'project-chess-offline-' + hash.digest('hex').slice(0, 16)
writeFileSync(
  'public/sw.js',
  'const name=' +
    JSON.stringify(name) +
    ';const files=' +
    JSON.stringify(files.map((f) => '/offline/' + f)) +
    ';\n' +
    readFileSync('scripts/sw.js', 'utf8'),
)
