import { BadgeCheck, Check, CheckCheck, CircleHelp, LockKeyhole, OctagonAlert, Shield, Target, TriangleAlert, X } from 'lucide-react'

const marks = {
  'Melhor lance': { Icon: Target, tone: 'best' },
  'Quase ótimo': { Icon: BadgeCheck, tone: 'good' },
  'Muito bom': { Icon: CheckCheck, tone: 'good' },
  'Sólido': { Icon: Shield, tone: 'good' },
  'Imprecisão': { Icon: TriangleAlert, tone: 'caution' },
  'Erro': { Icon: X, tone: 'error' },
  'Erro crítico': { Icon: OctagonAlert, tone: 'critical' },
  'Lance forçado': { Icon: LockKeyhole, tone: 'neutral' },
  'Análise inconclusiva': { Icon: CircleHelp, tone: 'neutral' },
} as const

export default function MoveBadge({ category, compact = false }: { category: string; compact?: boolean }) {
  const { Icon, tone } = Object.hasOwn(marks, category)
    ? marks[category as keyof typeof marks]
    : { Icon: Check, tone: 'neutral' }
  return (
    <span className="moveBadge" data-tone={tone} title={compact ? category : undefined}>
      <Icon aria-hidden="true" />
      {!compact && category}
    </span>
  )
}
