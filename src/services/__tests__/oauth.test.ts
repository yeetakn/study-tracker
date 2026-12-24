import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../db/database', () => ({
  getSettings: async () => [],
}))

const tauriState = vi.hoisted(() => ({ isTauri: false }))
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => tauriState.isTauri,
  invoke: async () => undefined,
}))

import { refreshGoogleToken } from '../google/oauth'

function mockTokenFetch() {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({
    access_token: 'new-token',
    expires_in: 3600,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

const token = {
  accessToken: 'old-token',
  refreshToken: 'refresh-token',
  expiresAt: 0,
  accountEmail: 'user@example.com',
  scopes: [],
}

describe('refreshGoogleToken', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    tauriState.isTauri = false
  })

  it('falls back to the environment client id', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'env-client.apps.googleusercontent.com')
    vi.stubEnv('VITE_GOOGLE_CLIENT_SECRET', 'env-secret')
    const fetchMock = mockTokenFetch()
    vi.stubGlobal('fetch', fetchMock)

    const refreshed = await refreshGoogleToken(token)

    expect(refreshed.accessToken).toBe('new-token')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams
    expect(body.get('client_id')).toBe('env-client.apps.googleusercontent.com')
  })

  it('falls back to the environment client secret on desktop', async () => {
    tauriState.isTauri = true
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'env-client.apps.googleusercontent.com')
    vi.stubEnv('VITE_GOOGLE_CLIENT_SECRET', 'env-secret')
    const fetchMock = mockTokenFetch()
    vi.stubGlobal('fetch', fetchMock)

    await refreshGoogleToken(token)

    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams
    expect(body.get('client_secret')).toBe('env-secret')
  })
})
