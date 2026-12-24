let cachedClientId: string | null | undefined
let cachedClientSecret: string | null | undefined

export function setCachedClientId(clientId: string | null): void {
  cachedClientId = clientId
}

export function setCachedClientSecret(clientSecret: string | null): void {
  cachedClientSecret = clientSecret
}

export function getCachedClientId(): string | null | undefined {
  return cachedClientId
}

export function getCachedClientSecret(): string | null | undefined {
  return cachedClientSecret
}

export function cacheResolvedClientId(clientId: string | null): string | null {
  cachedClientId = clientId
  return cachedClientId
}

export function cacheResolvedClientSecret(clientSecret: string | null): string | null {
  cachedClientSecret = clientSecret
  return cachedClientSecret
}
