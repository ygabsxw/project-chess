import { assertStartingPosition } from './pgn'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { Game, GameColor, GameResult } from './game'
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
  historical?: { white: string; black: string; year: number; result: GameResult }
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
    assertStartingPosition(chess, fen)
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
  if (headers.has('fen')) startingBoard(headers.get('fen')!)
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
  const historical = line.historical
  chess.setHeader('Result', historical?.result ?? '*')
  if (historical) {
    chess.setHeader('White', historical.white)
    chess.setHeader('Black', historical.black)
    chess.setHeader('Date', historical.year + '.??.??')
  }
  const comment = (text: string) => text.replace(/[{}\r\n]/gu, ' ').trim()
  if (line.notes.trim()) chess.setComment(comment(line.notes))
  line.moves.forEach((uci, i) => {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const idea = line.ideas?.[i + 1]
    if (idea) chess.setComment(comment(idea))
  })
  return chess.pgn().trimEnd() + '\n'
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
  example(
    'library-spanish', 'Jogo espanhol · Ruy López', 'w',
    'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3',
    'Prepare d4 com c3. A torre de e1 dá suporte ao centro enquanto o bispo permanece de olho na diagonal a2–g8.',
    { 5: 'Pressione a peça que sustenta o peão de e5.', 11: 'Reforce e4 antes de avançar no centro.' },
    ['Centro aberto'],
  ),
  example(
    'library-scotch', 'Jogo escocês', 'w',
    'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5',
    'Abra o centro cedo. A troca em c6 altera a estrutura das pretas e o avanço e5 ataca o cavalo.',
    { 5: 'Abra as colunas centrais antes que ambos os lados completem o desenvolvimento.' },
    ['Centro aberto'],
  ),
  example(
    'library-vienna', 'Jogo de Viena', 'w',
    'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3',
    'Explore o ataque ao centro com f4. Esteja pronto para reagir a ...d5 e tirar as peças menores com rapidez.',
    { 5: 'O avanço ataca e5 e abre a coluna f se os peões forem trocados.' },
    ['Gambito'],
  ),
  example(
    'library-evans', 'Gambito Evans', 'w',
    'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4',
    'Ofereça o peão de b para deslocar o bispo. Use c3 com tempo para preparar d4 e abrir linhas.',
    { 9: 'Ataque o bispo e construa o centro com o mesmo lance.' },
    ['Gambito'],
  ),
  example(
    'library-gk', 'Gambito do Rei', 'w',
    'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5',
    'Dispute e5 com o peão de f e desenvolva o cavalo. Quando as pretas avançarem os peões da ala, procure atividade no centro.',
    { 5: 'Nf3 desenvolve e impede o xeque imediato da dama em h4.' },
    ['Gambito'],
  ),
  example(
    'library-london', 'Sistema Londres', 'w',
    'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2',
    'Desenvolva o bispo de casas escuras antes de e3. Sustente d4 com c3 e observe a pressão de ...c5.',
    { 5: 'Tire o bispo da cadeia de peões antes de fechar sua diagonal.' },
    ['Estrutura sólida'],
  ),
  example(
    'library-catalan', 'Abertura catalã', 'w',
    'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O',
    'O bispo de g2 fica mais ativo quando o centro abre. Coordene o roque com a pressão em d5.',
    { 7: 'A diagonal longa mira o centro e pode ganhar alcance após as trocas.' },
    ['Fianqueto'],
  ),
  example(
    'library-english', 'Abertura inglesa · Siciliana invertida', 'w',
    'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O',
    'Controle d5 pelo flanco. Depois da troca central, o bispo de g2 e a coluna c semiaberta ajudam a criar pressão.',
    { 1: 'O peão de c controla d5 sem definir ainda o peão de d.' },
    ['Centro assimétrico'],
  ),
  example(
    'library-reti', 'Abertura Réti', 'w',
    'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O',
    'Comece pelo cavalo e desafie d5 com c4. Mantenha em aberto a escolha entre d4 e uma estrutura com d3.',
    { 3: 'Ataque d5 sem comprometer de imediato os peões centrais.' },
    ['Fianqueto'],
  ),
  example(
    'library-alapin', 'Siciliana · Variante Alapin', 'w',
    'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3',
    'Prepare d4 com c3. Se a dama preta recapturar em d5, desenvolva as peças e observe como ganhar tempo sobre ela.',
    { 3: 'c3 prepara o avanço d4 com apoio.' },
    ['Pressão central'],
  ),
  example(
    'library-french', 'Defesa francesa · Variante do Avanço', 'b',
    'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6',
    'Ataque a base da cadeia branca em d4. O cavalo e a dama aumentam a pressão depois de ...c5.',
    { 6: 'A ruptura em c5 ataca d4, que sustenta o peão de e5.' },
    ['Cadeia de peões'],
  ),
  example(
    'library-scandinavian', 'Defesa escandinava', 'b',
    'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6',
    'Troque o peão de e4 cedo. Reposicione a dama e desenvolva as peças menores para recuperar o tempo investido na recaptura.',
    { 6: 'A dama sai do ataque do cavalo e mantém pressão pela quinta fileira.' },
    ['Centro aberto'],
  ),
  example(
    'library-petroff', 'Defesa Petrov', 'b',
    'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5',
    'Contra-ataque e4. Expulse o cavalo branco com ...d6 antes de capturar o peão de e4.',
    { 6: 'Ataque o cavalo de e5 e abra caminho para o bispo de f8.' },
    ['Centro aberto'],
  ),
  example(
    'library-sicilian-dragon', 'Defesa Siciliana · Dragão', 'b',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7',
    'Fianquete o bispo em g7. A diagonal longa e a coluna c oferecem jogo ativo mesmo quando as brancas atacam a ala do rei.',
    { 10: 'Prepare o bispo de g7, que mira o centro e o flanco da dama.' },
    ['Fianqueto'],
  ),
  example(
    'library-pirc', 'Defesa Pirc', 'b',
    'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O',
    'Deixe as brancas ocupar espaço e mantenha o rei seguro. Procure a ruptura ...e5 ou ...c5 quando houver apoio suficiente.',
    { 8: 'O bispo atua pela diagonal longa e protege o rei após o roque.' },
    ['Fianqueto'],
  ),
  example(
    'library-slav', 'Defesa eslava', 'b',
    'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5',
    'Sustente d5 com ...c6. Depois da troca em c4, desenvolva o bispo de casas claras antes de ...e6.',
    { 10: 'O bispo se desenvolve fora da futura cadeia de peões.' },
    ['Estrutura sólida'],
  ),
  example(
    'library-kings-indian', 'Defesa Índia do Rei', 'b',
    'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5',
    'Complete o roque antes de desafiar o centro com ...e5. A reação das brancas define se o jogo abre ou se os planos migram para os flancos.',
    { 12: 'Ataque d4 e convide as brancas a decidir a estrutura central.' },
    ['Fianqueto'],
  ),
  example(
    'library-nimzo', 'Defesa Nimzo-Índia', 'b',
    'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5',
    'Use o bispo para limitar o cavalo de c3. Complete o roque antes de disputar o centro diretamente com ...d5.',
    { 6: 'A cravada reduz a influência imediata do cavalo sobre e4.' },
    ['Cravada'],
  ),
  example(
    'library-grunfeld', 'Defesa Grünfeld', 'b',
    'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7',
    'Permita que as brancas formem um centro amplo. Em seguida, direcione o bispo de g7 e prepare ...c5 para pressionar d4.',
    { 12: 'Desenvolva o bispo na diagonal que aponta para d4.' },
    ['Pressão central'],
  ),
  example(
    'library-dutch', 'Defesa holandesa · Leningrado', 'b',
    'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6',
    'Controle e4 com o peão de f e proteja o rei com o fianqueto. Prepare o avanço ...e5 sem abandonar o desenvolvimento.',
    { 2: 'Ganhe controle de e4, observando também as casas abertas perto do rei.' },
    ['Fianqueto'],
  ),
  example(
    'library-benko', 'Gambito Benko', 'b',
    'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6',
    'Ofereça um peão para abrir as colunas a e b. Ative o bispo e coloque as torres nessas colunas quando a posição permitir.',
    { 8: 'Desafie de novo o peão avançado para abrir as colunas da ala.' },
    ['Gambito'],
  ),
]

export const classicGames: readonly RepertoireLine[] = [
  {
    ...example('classic-opera', 'A partida da Ópera', 'w',
      'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
      'Siga a entrada das torres pela coluna d. Antes do último lance de dama, procure onde a torre poderá dar mate.',
      { 23: 'O roque longo desenvolve a torre diretamente na coluna aberta.', 31: 'O xeque obriga o cavalo a deixar de controlar d8.' },
      ['Desenvolvimento', 'Mate com torre']),
    historical: { white: 'Paul Morphy', black: 'Duque de Brunswick e conde Isouard', year: 1858, result: '1-0' },
  },
  {
    ...example('classic-immortal', 'A partida Imortal', 'w',
      'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
      'Observe como os cavalos avançam ao redor do rei preto. Na posição final, o bispo e os cavalos cobrem as casas de fuga.',
      { 37: 'O peão de e5 corta a defesa da dama pela diagonal que passa por c3.', 43: 'O xeque de dama atrai o cavalo para f6 e permite Be7#.' },
      ['Gambito do Rei', 'Peças menores']),
    historical: { white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', year: 1851, result: '1-0' },
  },
  {
    ...example('classic-evergreen', 'A Sempre-Viva', 'w',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
      'Compare a ameaça da dama preta com os xeques forçados das brancas. A sequência final depende do alinhamento da torre de d1 com o rei.',
      { 37: 'A torre entra na coluna d e prepara o xeque descoberto após a saída do bispo.', 43: 'A saída do bispo abre a coluna da torre e também dá xeque.' },
      ['Gambito Evans', 'Xeque duplo']),
    historical: { white: 'Adolf Anderssen', black: 'Jean Dufresne', year: 1852, result: '1-0' },
  },
]
