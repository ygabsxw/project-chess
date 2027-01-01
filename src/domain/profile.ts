import type { Provider } from './game'

export const providers = ['chesscom', 'lichess'] as const
export const handlePattern = '[a-zA-Z0-9_\\-]{2,40}'
export const handleFormat = new RegExp('^' + handlePattern + '$')
export const identityId = 'identity'
export const displayNameLimit = 60
export const avatarLimit = 160 * 1024
export const avatarFormat = /^data:image\/webp;base64,[a-zA-Z0-9+/]+={0,2}$/

export type Identity = { id: typeof identityId; name?: string; avatar?: string }
export type PendingLink = { id: string; handle: string }
export const pendingId = (provider: Provider) => 'pending:' + provider
export const isRegistered = (user?: { guest: boolean; conversionPending?: boolean } | null) =>
  !!user && !user.guest && !user.conversionPending

export type Account = {
  id: string
  provider: Provider
  handle: string
  cursor?: string
  at?: string
  more?: boolean
  direction?: string
  message?: string
}

export type PublicRating = {
  speed: string
  value: number
  provisional?: boolean
}
