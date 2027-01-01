import type { Provider, ProviderProfile } from '@/domain/game'
import type { Account } from '@/domain/profile'
import { api } from './store'

const requests = {
  chesscom: Promise.resolve(),
  lichess: Promise.resolve(),
}

export function providerRequest<T>(owner: string, provider: Provider, handle: string, action: 'ratings' | 'profile') {
  const next = requests[provider].then(() => api<T>('sync', { owner, provider, handle, action }))
  requests[provider] = next.then(() => {}, () => {})
  return next
}

export async function findAccount(owner: string, provider: Provider, handle: string, accounts: Account[]): Promise<Account> {
  const profile = await providerRequest<ProviderProfile>(owner, provider, handle.trim(), 'profile')
  const id = provider + ':' + profile.id
  return { ...accounts.find((account) => account.id === id), id, provider, handle: profile.handle }
}
