import { Chess, type Color } from 'chess.js'
import type { Exercise } from './training'

export const lessonTracks = ['Tática', 'Estratégia', 'Finais'] as const
export type LessonTrack = (typeof lessonTracks)[number]

export type Lesson = {
  exercise: Exercise
  track: LessonTrack
  principle: string
  practice?: string
}

type LessonInput = {
  id: string
  track: LessonTrack
  level: 1 | 2
  fen: string
  title: string
  principle: string
  prompt: string
  hint: string
  explanation: string
  solution: string[]
  acceptMates?: boolean
  practice?: string
}

function positionAfter(...moves: string[]): string {
  const chess = new Chess()
  for (const move of moves) chess.move(move)
  return chess.fen()
}

function createLesson(input: LessonInput): Lesson {
  const { id, track, fen, title, prompt, hint, explanation, solution, principle, practice } = input
  const otherMates = input.acceptMates
    ? new Chess(fen)
        .moves({ verbose: true })
        .filter((move) => move.san.endsWith('#') && move.lan !== solution[0])
        .map((move) => [move.lan])
    : []
  return {
    track,
    principle,
    practice,
    exercise: {
      id: 'lesson-' + id,
      fen,
      title,
      prompt,
      hint,
      explanation,
      solution: solution[0],
      lines: [solution, ...otherMates],
      theme: track,
      difficulty: input.level,
    },
  }
}

const oppositionFen = '8/4k3/8/3K4/4P3/8/8/8 w - - 0 1'
const rookPracticeFen = '8/8/8/8/4k3/7r/8/4K3 b - - 0 1'
const defenderFen = '8/8/8/8/8/pk6/8/1K6 w - - 0 1'

const lessonCatalog: LessonInput[] = [
  {
    id: 'fork',
    track: 'Tática',
    level: 1,
    fen: '4k3/8/8/3N3q/8/8/8/K7 w - - 0 1',
    title: 'Garfo de cavalo',
    principle: 'Um garfo cria duas ameaças com a mesma peça. O xeque torna uma delas obrigatória.',
    prompt: 'Dê xeque com o cavalo e ataque a dama de h5 ao mesmo tempo.',
    hint: 'Procure uma casa que fique a um salto do rei e da dama.',
    explanation: 'Em f6 o cavalo ataca e8 e h5. Se o rei for para f8, o cavalo captura a dama.',
    solution: ['d5f6', 'e8f8', 'f6h5'],
  },
  {
    id: 'pin',
    track: 'Tática',
    level: 1,
    fen: '4k3/4n3/8/2B5/8/8/8/K3R3 w - - 0 1',
    title: 'Cravada ao rei',
    principle: 'Uma peça cravada ao rei não pode sair da linha de ataque se isso o deixar em xeque.',
    prompt: 'Capture o cavalo de e7 com o bispo. Confira se o rei adversário pode recapturar.',
    hint: 'Veja o que a torre branca protege na coluna e.',
    explanation:
      'O bispo captura em e7, casa protegida pela torre branca. As pretas precisam manter o rei fora dessa casa.',
    solution: ['c5e7', 'e8f7'],
  },
  {
    id: 'discovery',
    track: 'Tática',
    level: 2,
    fen: '4k3/8/8/7q/8/8/4B3/K3R3 w - - 0 1',
    title: 'Ataque descoberto',
    principle:
      'Ao sair de uma linha, uma peça pode abrir um ataque de torre, bispo ou dama e agir ao mesmo tempo.',
    prompt: 'Capture a dama preta com o bispo e libere o xeque da torre.',
    hint: 'O bispo branco já aponta para a dama. Observe o que aparece atrás dele.',
    explanation:
      'Ao capturar em h5, o bispo libera a coluna e para a torre. O próprio bispo também dá xeque pela diagonal h5–e8.',
    solution: ['e2h5', 'e8d8'],
  },
  {
    id: 'castle',
    track: 'Estratégia',
    level: 1,
    fen: positionAfter('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'),
    title: 'Rei seguro, torre ativa',
    principle:
      'O roque pode reunir duas tarefas de desenvolvimento. Antes de rocar, confira xeques e casas atacadas pelo caminho.',
    prompt:
      'Em um lance, leve o rei branco para trás dos peões da ala do rei e traga a torre de h1 para f1.',
    hint: 'O caminho entre o rei e a torre está livre. Mova o rei duas casas.',
    explanation: 'Com o roque curto, o rei chega a g1, atrás de f2, g2 e h2, e a torre entra em f1.',
    solution: ['e1g1'],
  },
  {
    id: 'tempo',
    track: 'Estratégia',
    level: 1,
    fen: positionAfter('e4', 'd5', 'exd5', 'Qxd5'),
    title: 'Desenvolva com ritmo',
    principle:
      'Um lance de desenvolvimento com ameaça pode ganhar tempo quando obriga o adversário a responder.',
    prompt: 'Desenvolva o cavalo de b1 atacando a dama preta em d5.',
    hint: 'Encontre uma casa para o cavalo de b1 que controle d5.',
    explanation:
      'O cavalo chega a c3, aproxima-se do centro e ataca a dama. Na linha de estudo, a dama volta para d8.',
    solution: ['b1c3', 'd5d8'],
  },
  {
    id: 'open-file',
    track: 'Estratégia',
    level: 2,
    fen: '4k2r/ppp1pppp/8/8/8/8/PPP1PPPP/R3K3 w - - 0 1',
    title: 'Torre na coluna aberta',
    principle:
      'Uma coluna sem peões dá alcance à torre e pode oferecer uma entrada na posição adversária.',
    prompt: 'Ocupe com a torre branca a única coluna completamente livre de peões.',
    hint: 'Percorra as colunas de a até h e procure uma que esteja aberta dos dois lados.',
    explanation:
      'Em d1, a torre controla a coluna d inteira. Os peões das colunas vizinhas restringem a atividade lateral.',
    solution: ['a1d1'],
  },
  {
    id: 'rook-mate',
    track: 'Finais',
    level: 1,
    fen: '8/8/8/8/8/4k2r/8/4K3 b - - 0 1',
    title: 'Mate de rei e torre',
    principle:
      'Use a torre para cortar o tabuleiro. O seu rei controla as casas de fuga que a torre sozinha não alcança.',
    prompt: 'Jogue de pretas e dê xeque-mate em um lance.',
    hint: 'O rei preto já controla d2, e2 e f2. A torre pode atacar a primeira fileira.',
    explanation:
      'A torre em h1 dá xeque pela primeira fileira. O rei preto controla as três casas de saída na segunda.',
    solution: ['h3h1'],
    acceptMates: true,
    practice: 'ending-rook',
  },
  {
    id: 'avoid-stalemate',
    track: 'Finais',
    level: 1,
    fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1',
    title: 'Xeque-mate ou afogamento?',
    principle:
      'Se o adversário não tiver lance legal e estiver fora de xeque, é empate. Com o rei em xeque, é mate.',
    prompt: 'Encontre um xeque-mate imediato. Compare com o que aconteceria se a dama fosse para f7.',
    hint: 'A dama em f7 deixaria o rei sem lances e fora de xeque. Procure um xeque com a proteção do seu rei.',
    explanation:
      'Em g7, a dama dá xeque em h8 e fica protegida pelo rei branco. Já em f7, a dama fecha as saídas sem dar xeque, e a partida empata.',
    solution: ['g6g7'],
    acceptMates: true,
  },
  {
    id: 'opposition',
    track: 'Finais',
    level: 2,
    fen: oppositionFen,
    title: 'Oposição dos reis',
    principle:
      'Com uma casa entre os reis na mesma coluna, quem precisa jogar costuma ceder passagem. Veja também as casas de entrada à direita e à esquerda.',
    prompt: 'Coloque o rei branco em oposição direta ao rei preto, ficando à frente de seu peão.',
    hint: 'Os reis devem terminar na mesma coluna, com exatamente uma casa entre eles.',
    explanation:
      'Com o rei branco em e5, as pretas precisam ceder passagem. Se forem para f7, as brancas entram por d6. Se forem para d7, podem entrar por f6.',
    solution: ['d5e5', 'e7f7', 'e5d6'],
    practice: 'ending-opposition',
  },
  {
    id: 'pawn-square',
    track: 'Finais',
    level: 2,
    fen: '8/6k1/8/8/1P6/8/8/1K6 w - - 0 1',
    title: 'Quadrado do peão',
    principle:
      'Imagine um quadrado cujo lado liga o peão à casa de promoção. Veja se, no próprio lance, o rei adversário pode entrar nesse quadrado.',
    prompt: 'Comece a corrida com o peão branco. Descubra se ele pode chegar a b8 sem ajuda do rei.',
    hint: 'Depois de b5, o adversário teria de entrar no quadrado delimitado pelas colunas b e e e pelas fileiras 5 e 8.',
    explanation:
      'Depois de b5, o rei de g7 não consegue chegar à coluna e em um lance. Na linha, o peão promove em b8 antes de ser alcançado.',
    solution: ['b4b5', 'g7f6', 'b5b6', 'f6e6', 'b6b7', 'e6d6', 'b7b8q'],
  },
  {
    id: 'rook-pawn',
    track: 'Finais',
    level: 2,
    fen: defenderFen,
    title: 'Defenda o canto da promoção',
    principle:
      'Contra um peão isolado na coluna a ou h, defender a casa de promoção pode salvar a partida. Procure alcançar o canto antes do rei adversário.',
    prompt:
      'Leve o rei branco à casa de promoção do peão preto e veja como um avanço imediato pode terminar em empate.',
    hint: 'O peão preto corre pela coluna a em direção à primeira fileira.',
    explanation:
      'Em a1, o rei bloqueia a promoção. Se as pretas jogarem a2, as brancas não ficam em xeque, mas não têm lance legal.',
    solution: ['b1a1', 'a3a2'],
    practice: 'ending-defense',
  },
]

export const curriculum: Lesson[] = lessonCatalog.map(createLesson)
export const lessons: Exercise[] = curriculum.map(({ exercise }) => exercise)

export type Endgame = {
  id: string
  lessonId: string
  fen: string
  title: string
  goal: 'mate' | 'promotion' | 'draw'
  prompt: string
  hint: string
}

export const endgames: Endgame[] = [
  {
    id: 'ending-rook',
    lessonId: 'lesson-rook-mate',
    fen: rookPracticeFen,
    goal: 'mate',
    title: 'Prática de mate de torre',
    prompt: 'Jogue de pretas e dê xeque-mate com rei e torre.',
    hint: 'Aproxime o seu rei. Quando os reis se encararem na mesma coluna com uma casa entre eles, procure um xeque de torre que feche a última fileira.',
  },
  {
    id: 'ending-opposition',
    lessonId: 'lesson-opposition',
    fen: oppositionFen,
    goal: 'promotion',
    title: 'Prática de oposição',
    prompt: 'Jogue de brancas e promova o peão e4 sem entregar a peça promovida.',
    hint: 'Se o rei preto ceder um lado, use o outro para chegar a d6 ou f6. Depois, avance o peão com o seu rei na frente.',
  },
  {
    id: 'ending-defense',
    lessonId: 'lesson-rook-pawn',
    fen: defenderFen,
    goal: 'draw',
    title: 'Prática de defesa no canto',
    prompt: 'Jogue de brancas e obtenha um empate contra rei e peão de torre.',
    hint: 'Defenda a casa a1. Se o peão chegar a a2 e seu rei ficar sem lance legal e fora de xeque, é empate por afogamento.',
  },
]

export function replayEndgame(fen: string, moves: readonly string[]): Chess {
  const chess = new Chess(fen)
  for (const move of moves) chess.move(move)
  return chess
}

export type EndgameResult = {
  success: boolean
  reason: 'mate' | 'promotion' | 'stalemate' | 'repetition' | 'fifty-moves' | 'material' | 'captured'
}

export function endgameResult(game: Chess, player: Color, goal: Endgame['goal']): EndgameResult | null {
  if (game.isCheckmate()) {
    return { success: game.turn() !== player && goal !== 'draw', reason: 'mate' }
  }
  const drawReason = game.isStalemate()
    ? 'stalemate'
    : game.isThreefoldRepetition()
      ? 'repetition'
      : game.isDrawByFiftyMoves()
        ? 'fifty-moves'
        : game.isInsufficientMaterial()
          ? 'material'
          : null
  if (drawReason) return { success: goal === 'draw', reason: drawReason }
  if (goal !== 'promotion') return null

  const playerMoves = game.history({ verbose: true }).filter((move) => move.color === player)
  const promotion = playerMoves.find((move) => move.promotion)
  if (promotion) {
    const promotedPiece = game.get(promotion.to)
    if (game.turn() !== player && promotedPiece?.color === player) {
      const canCapture = game
        .moves({ verbose: true })
        .some((move) => move.to === promotion.to && move.captured)
      if (!canCapture) return { success: true, reason: 'promotion' }
      return null
    }
    return {
      success: promotedPiece?.color === player,
      reason: promotedPiece?.color === player ? 'promotion' : 'captured',
    }
  }
  const hasPawn = game
    .board()
    .some((rank) => rank.some((piece) => piece?.color === player && piece.type === 'p'))
  return hasPawn ? null : { success: false, reason: 'captured' }
}
