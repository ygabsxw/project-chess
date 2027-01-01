import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { Game, GameColor } from './game'
import type { Exercise } from './training'

export type RepertoireLine = {
  id: string
  name: string
  repertoire: string
  color: GameColor
  initialFen: string
  moves: string[]
  tags: string[]
  notes: string
  ideas?: Record<number, string>
}

type Position = {
  fen: string
  key: string
  side: GameColor
}
export type RepertoireFrame = Position & {
  san?: string
  uci?: string
}
type Reference = { lineId: string; ply: number; idea?: string }
export type RepertoireEdge = {
  uci: string
  san: string
  to: string
  references: Reference[]
}
export type RepertoireNode = Position & {
  depth: number
  edges: Map<string, RepertoireEdge>
  parents: Set<string>
}

export const MAX_REPERTOIRE_PLIES = 80
export const MAX_REPERTOIRE_PGN_BYTES = 64 * 1024
export const START_FEN = DEFAULT_POSITION
export const colorName = (color: GameColor) => (color === 'w' ? 'Brancas' : 'Pretas')

const uciPattern = /^[a-h][1-8][a-h][1-8][qrbn]?$/u

function regularKey(fen: string) {
  // chess.js omits en passant when no pawn can legally capture.
  return fen.split(' ').slice(0, 4).join(' ')
}

function positionHistory() {
  let repeated = false
  const seen = new Set<string>()
  return (fen: string, prefix: string[]) => {
    const key = regularKey(fen)
    repeated ||= seen.has(key)
    seen.add(key)
    // Once a position repeats, keep the concrete move order separate.
    return repeated ? key + '|' + prefix.join(',') : key
  }
}

export function startingBoard(fen: string) {
  try {
    const chess = new Chess(fen.trim())
    const side = chess.turn()
    const king = chess
      .board()
      .flat()
      .find((piece) => piece?.type === 'k' && piece.color !== side)
    if (!king || chess.isAttacked(king.square, side)) throw new Error()
    return chess
  } catch {
    throw new Error('Informe um FEN com uma posição inicial legal.')
  }
}

export function traceRepertoire(initialFen: string, moves: readonly string[]): RepertoireFrame[] {
  if (moves.length > MAX_REPERTOIRE_PLIES) throw new Error('Use até 80 meios-lances por linha.')
  const chess = startingBoard(initialFen)
  const positionKey = positionHistory()
  const prefix: string[] = []
  const fen = chess.fen()
  const frames: RepertoireFrame[] = [{ fen, key: positionKey(fen, prefix), side: chess.turn() }]
  for (const uci of moves) {
    if (!uciPattern.test(uci) || chess.isGameOver()) throw new Error('A linha contém um lance ilegal.')
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      prefix.push(uci)
      frames.push({
        fen: move.after,
        key: positionKey(move.after, prefix),
        side: chess.turn(),
        san: move.san,
        uci,
      })
    } catch {
      throw new Error('A linha contém um lance ilegal.')
    }
  }
  return frames
}

export function repertoireGroup(line: Pick<RepertoireLine, 'repertoire' | 'color'>): string {
  return line.color + ':' + line.repertoire.trim().toLocaleLowerCase('pt-BR')
}

function addMove(
  graph: Map<string, RepertoireNode>,
  from: RepertoireFrame,
  to: RepertoireFrame,
  line: RepertoireLine,
  ply: number,
) {
  const node = graph.get(from.key)!
  const previous = node.edges.get(to.uci!)
  const reference = { lineId: line.id, ply, idea: line.ideas?.[ply] }
  if (previous) previous.references.push(reference)
  else node.edges.set(to.uci!, { uci: to.uci!, san: to.san!, to: to.key, references: [reference] })
  graph.get(to.key)!.parents.add(from.key)
}

export function repertoireTree(lines: readonly RepertoireLine[]): Map<string, RepertoireNode> {
  const graph = new Map<string, RepertoireNode>()
  for (const line of lines) {
    let frames: RepertoireFrame[]
    try {
      frames = traceRepertoire(line.initialFen, line.moves)
    } catch {
      // A malformed saved draft should not block study of other lines.
      continue
    }
    frames.forEach((frame, index) => {
      const existing = graph.get(frame.key)
      if (existing) existing.depth = Math.min(existing.depth, index)
      else graph.set(frame.key, { ...frame, depth: index, edges: new Map(), parents: new Set() })
      if (index) addMove(graph, frames[index - 1], frame, line, index)
    })
  }
  return graph
}

export function repertoireTaskId(group: string, key: string): string {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(group + '\n' + key)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }
  return 'opening-' + hash.toString(16).padStart(16, '0')
}

export function repertoireTasks(lines: RepertoireLine[]): Exercise[] {
  const groups = new Map<string, RepertoireLine[]>()
  for (const line of lines) {
    if (!line?.repertoire || !['w', 'b'].includes(line.color)) continue
    const group = repertoireGroup(line)
    const saved = groups.get(group) ?? []
    saved.push(line)
    groups.set(group, saved)
  }
  const tasks: Exercise[] = []
  for (const [group, selected] of groups) {
    const { repertoire, color } = selected[0]
    const graph = repertoireTree(selected)
    const names = new Map(selected.map((line) => [line.id, line.name]))
    for (const node of graph.values()) {
      if (node.side !== color || !node.edges.size) continue
      const edges = [...node.edges.values()].sort((a, b) => a.san.localeCompare(b.san))
      const lines = edges.map((edge) => {
        const reply = graph.get(edge.to)?.edges.values().next().value
        return reply ? [edge.uci, reply.uci] : [edge.uci]
      })
      const labels = [
        ...new Set(edges.flatMap((edge) => edge.references.map((ref) => ref.idea).filter(Boolean))),
      ]
      tasks.push({
        id: repertoireTaskId(group, node.key),
        fen: node.fen,
        title:
          repertoire +
          ' · ' +
          names.get(edges[0].references[0].lineId) +
          ' (' +
          (Math.floor(node.depth / 2) + 1) +
          'º lance)',
        prompt: colorName(color) + ' jogam. Jogue uma resposta que você salvou nessa posição.',
        hint: labels[0] ?? 'Lembre-se dos lances que anotou para essa posição no seu repertório.',
        explanation: labels.length
          ? labels.join(' ')
          : 'As respostas salvas nesta posição são ' + edges.map((edge) => edge.san).join(', ') + '.',
        solution: edges[0].uci,
        lines,
        difficulty: node.depth < 6 ? 1 : node.depth < 14 ? 2 : 3,
        theme: 'Abertura',
      })
    }
  }
  return tasks
}

export type RepertoireDeviation = {
  gameId: string
  ply: number
  played: string
  prepared: string[]
  returnsToBook: boolean
}

export function compareRepertoire(lines: readonly RepertoireLine[], games: readonly Game[]) {
  const graph = repertoireTree(lines)
  const color = lines[0]?.color
  const deviations: RepertoireDeviation[] = []
  let covered = 0
  let decisions = 0
  let matching = 0
  for (const game of games) {
    if (game.color !== color) continue
    let deviation: RepertoireDeviation | undefined
    let found = false
    let playedPrepared = false
    const positionKey = positionHistory()
    const prefix: string[] = []
    const start = game.initialFen
    for (let i = 0; i < Math.min(game.moves.length, MAX_REPERTOIRE_PLIES); i++) {
      const before = i ? game.moves[i - 1].fen : start
      const node = graph.get(positionKey(before, prefix))
      const move = game.moves[i]
      prefix.push(move.uci)
      if (node?.side !== color || !node.edges.size) continue
      found = true
      decisions++
      if (node.edges.has(move.uci)) {
        if (node.depth >= 2) playedPrepared = true
        if (deviation) deviation.returnsToBook = true
      } else if (!deviation) {
        deviation = {
          gameId: game.id,
          ply: i + 1,
          played: move.san,
          prepared: [...node.edges.values()].map((edge) => edge.san),
          returnsToBook: false,
        }
      }
    }
    if (found) covered++
    if (playedPrepared) matching++
    if (deviation) deviations.push(deviation)
  }
  return { covered, decisions, matching, deviations }
}

export function importRepertoirePgn(
  pgn: string,
): Pick<RepertoireLine, 'name' | 'initialFen' | 'moves' | 'ideas' | 'notes'> {
  if (new TextEncoder().encode(pgn).length > MAX_REPERTOIRE_PGN_BYTES) {
    throw new Error('Use um PGN de até 64 KiB.')
  }
  const board = new Chess()
  try {
    board.loadPgn(pgn.trim())
  } catch {
    throw new Error('Cole um PGN válido com uma única linha principal legal.')
  }

  const headers = new Map(
    Object.entries(board.getHeaders()).map(([key, value]) => [key.toLowerCase(), value]),
  )
  const variant = headers.get('variant')?.trim().toLowerCase()
  if (variant && !['standard', 'chess', 'normal', 'from position'].includes(variant)) {
    throw new Error('Use um estudo com regras de xadrez padrão.')
  }
  const recorded = board.history({ verbose: true })
  if (!recorded.length) throw new Error('O PGN precisa ter pelo menos um lance.')
  const initialFen = recorded[0].before
  const moves = recorded.map((move) => move.lan)
  traceRepertoire(initialFen, moves)
  const comments = new Map(board.getComments().map(({ fen, comment }) => [fen, comment]))
  const ideas = Object.fromEntries(
    recorded.flatMap((move, i) => {
      const comment = comments
        .get(move.after)
        ?.replace(/\[%\w+ [^\]]+\]/gu, '')
        .trim()
        .slice(0, 400)
      return comment ? [[i + 1, comment]] : []
    }),
  )
  const name = headers.get('opening') || headers.get('event')
  return {
    name: name && name !== '?' ? name.trim().slice(0, 90) : '',
    initialFen,
    moves,
    ideas,
    notes: comments.get(initialFen)?.trim().slice(0, 1200) ?? '',
  }
}

export function exportRepertoirePgn(line: RepertoireLine): string {
  const chess = startingBoard(line.initialFen)
  traceRepertoire(line.initialFen, line.moves)
  chess.setHeader('Event', line.name.replace(/["\r\n]/gu, ' ').trim())
  chess.setHeader('Result', '*')
  const comment = (text: string) => text.replace(/[{}\r\n]/gu, ' ').trim()
  if (line.notes.trim()) chess.setComment(comment(line.notes))
  line.moves.forEach((uci, i) => {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const idea = line.ideas?.[i + 1]
    if (idea) chess.setComment(comment(idea))
  })
  return chess.pgn({ maxWidth: 88 }) + '\n'
}

function example(
  id: string,
  name: string,
  color: GameColor,
  san: string,
  notes: string,
  ideas: Record<number, string>,
  tags: string[],
): RepertoireLine {
  const board = new Chess()
  const moves = san.split(' ').map((move) => board.move(move).lan)
  return {
    id,
    name,
    color,
    initialFen: DEFAULT_POSITION,
    moves,
    notes,
    ideas,
    tags,
    repertoire: 'Biblioteca',
  }
}

/** Original teaching notes on traditional opening move orders. */
export const openingLibrary: readonly RepertoireLine[] = [
  example(
    'library-italian',
    'Jogo italiano',
    'w',
    'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6',
    'Desenvolva as peças, coloque o rei em segurança e mantenha a opção de disputar o centro mais tarde com c3 e d4.',
    {
      3: 'O cavalo sai com ganho de tempo ao atacar o peão de e5.',
      5: 'O bispo ganha uma diagonal ativa e mira f7.',
      7: 'Proteja e4 para poder rocar em seguida.',
      9: 'O roque protege o rei e aproxima a torre do centro.',
    },
    ['Centro aberto', 'Desenvolvimento'],
  ),
  example(
    'library-qg',
    'Gambito da Dama',
    'w',
    'd4 d5 c4 e6 Nf3 Nf6 Nc3 Be7 Bg5 O-O e3',
    'Pressione d5 com c4. Nesta estrutura, desenvolva os cavalos e observe se uma troca em d5 ajuda a definir seu plano.',
    {
      3: 'O peão de c4 ataca d5 e desafia o centro adversário.',
      7: 'O cavalo reforça a pressão sobre d5.',
      11: 'O lance abre caminho para o bispo de f1 e sustenta d4.',
    },
    ['Pressão central', 'Estrutura de peões'],
  ),
  example(
    'library-caro',
    'Defesa Caro-Kann',
    'b',
    'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6',
    'Prepare a reação no centro com ...d5. Desenvolva o bispo de casas claras antes de prender sua diagonal com ...e6.',
    {
      2: 'O peão de c6 dá suporte a ...d5.',
      4: 'As pretas contestam imediatamente os dois peões centrais.',
      8: 'O bispo sai com ataque ao cavalo de e4.',
      10: 'O bispo mantém a diagonal e fica fora da cadeia de peões.',
    },
    ['Estrutura sólida', 'Desenvolvimento'],
  ),
  example(
    'library-sicilian',
    'Defesa Siciliana · Najdorf',
    'b',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
    'A troca em d4 deixa as pretas com a coluna c semiaberta. Antes de decidir entre ...e5 e ...e6, veja como as brancas desenvolveram as peças.',
    {
      2: 'O peão de c5 disputa d4 pelo flanco.',
      6: 'A troca remove o peão central de d4 e libera a coluna c das pretas.',
      8: 'O cavalo se desenvolve atacando e4.',
      10: 'O peão em a6 controla b5 e prepara a possibilidade de ...b5.',
    },
    ['Centro assimétrico', 'Coluna semiaberta'],
  ),
]
