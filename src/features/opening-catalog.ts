import { START_FEN, type RepertoireLine } from '@/domain/repertoire'

export type CatalogOpening = { id: string; eco: string; name: string; moves: string }

let request: Promise<CatalogOpening[]> | undefined

export function loadOpenings() {
  request ??= fetch('/chess-openings.json')
    .then((response) => {
      if (!response.ok) throw new Error('O catálogo de aberturas está indisponível.')
      return response.json() as Promise<CatalogOpening[]>
    })
    .catch((error) => {
      request = undefined
      throw error
    })
  return request
}

export function catalogLine(opening: CatalogOpening): RepertoireLine {
  return {
    id: opening.id,
    name: opening.name,
    repertoire: 'Catálogo ECO',
    color: 'w',
    initialFen: START_FEN,
    moves: opening.moves.split(' '),
    tags: [opening.eco],
    notes: '',
  }
}

export function normalizeOpeningQuery(value: string) {
  return value.normalize('NFD').replace(/[\p{M}'’]/gu, '').toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim()
}

const aliases = new Map([
  ['siciliana', 'sicilian'], ['francesa', 'french'], ['escandinava', 'scandinavian'],
  ['espanhola', 'ruy lopez'], ['espanhol', 'ruy lopez'], ['escoces', 'scotch'],
  ['italiano', 'italian'], ['holandesa', 'dutch'], ['inglesa', 'english'],
  ['catala', 'catalan'], ['gambito da dama', 'queens gambit'],
  ['india do rei', 'kings indian'], ['india da dama', 'queens indian'],
  ['eslava', 'slav'], ['defesa', 'defense'], ['variante', 'variation'],
])

export function matchingOpenings(entries: CatalogOpening[], query: string, volume: string) {
  let normalized = normalizeOpeningQuery(query)
  for (const [portuguese, english] of aliases)
    normalized = normalized.replace(new RegExp('\\b' + portuguese + '\\b', 'gu'), english)
  const words = normalized.split(' ').filter(Boolean)
  return entries.filter(({ eco, name }) => {
    if (volume && !eco.startsWith(volume)) return false
    if (!words.length) return true
    const terms = normalizeOpeningQuery(eco + ' ' + name)
    return words.every((word) => terms.includes(word))
  })
}
