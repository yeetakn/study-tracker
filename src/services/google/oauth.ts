import { invoke, isTauri } from '@tauri-apps/api/core'
import { getSettings } from '../../db/database'
import { GOOGLE_CLIENT_ID_KEY, GOOGLE_CLIENT_SECRET_KEY } from './constants'
import {
  cacheResolvedClientId,
  cacheResolvedClientSecret,
  getCachedClientId,
  getCachedClientSecret,
} from './clientCache'
import type { GoogleToken } from '../../types/google'
import {
  GOOGLE_AUTH_CHANGED_EVENT,
  GOOGLE_SCOPES,
} from './constants'

const WEB_TOKEN_STORAGE_KEY = 'calisma-defteri.google.oauth.token'
const WEB_OAUTH_MESSAGE_TYPE = 'calisma-google-oauth-callback'
const OAUTH_TIMEOUT_MS = 5 * 60 * 1000

/**
 * Google Desktop OAuth clients require the client secret at the token
 * endpoint. Android/iOS and web clients are public clients that authenticate
 * with PKCE only, so the secret must never be requested or stored there.
 */
export function isDesktopOAuthRuntime(): boolean {
  if (!isTauri()) return false
  if (typeof navigator === 'undefined') return true
  return !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64UrlEncode(randomBytes(32))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) }
}

export interface GoogleAuthUrlParams {
  clientId: string
  redirectUri: string
  challenge: string
  state: string
  scopes?: readonly string[]
}

export function buildGoogleAuthUrl(params: GoogleAuthUrlParams): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', (params.scopes ?? GOOGLE_SCOPES).join(' '))
  url.searchParams.set('code_challenge', params.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', params.state)
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('include_granted_scopes', 'true')
  return url.toString()
}

export function validateClientId(clientId: string): string {
  const trimmed = clientId.trim()
  if (!trimmed.endsWith('.apps.googleusercontent.com') || trimmed.length < 30) {
    throw new Error('Google OAuth Client ID "…apps.googleusercontent.com" biçiminde olmalıdır.')
  }
  return trimmed
}

export function buildGoogleAndroidRedirectUri(clientId: string): string {
  const prefix = clientId.trim().replace(/\.apps\.googleusercontent\.com$/i, '')
  return `com.googleusercontent.apps.${prefix}:/oauth2redirect`
}

function notifyAuthChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(GOOGLE_AUTH_CHANGED_EVENT))
  }
}

async function loadTokenFromStorage(): Promise<GoogleToken | null> {
  if (isTauri()) {
    const raw = await invoke<string | null>('google_token_load')
    if (!raw) return null
    try {
      return normalizeToken(JSON.parse(raw))
    } catch {
      return null
    }
  }
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(WEB_TOKEN_STORAGE_KEY)
  if (!raw) return null
  try {
    return normalizeToken(JSON.parse(raw))
  } catch {
    return null
  }
}

function normalizeToken(value: unknown): GoogleToken | null {
  if (!value || typeof value !== 'object') return null
  const token = value as Partial<GoogleToken>
  if (
    typeof token.accessToken !== 'string' ||
    typeof token.expiresAt !== 'number' ||
    typeof token.accountEmail !== 'string'
  ) {
    return null
  }
  return {
    accessToken: token.accessToken,
    ...(typeof token.refreshToken === 'string' && token.refreshToken
      ? { refreshToken: token.refreshToken }
      : {}),
    expiresAt: token.expiresAt,
    accountEmail: token.accountEmail,
    ...(typeof token.accountName === 'string' && token.accountName
      ? { accountName: token.accountName }
      : {}),
    scopes: Array.isArray(token.scopes)
      ? token.scopes.filter((scope): scope is string => typeof scope === 'string')
      : [...GOOGLE_SCOPES],
  }
}

async function saveTokenToStorage(token: GoogleToken): Promise<void> {
  const serialized = JSON.stringify(token)
  if (isTauri()) {
    await invoke<void>('google_token_save', { payload: serialized })
    return
  }
  if (typeof localStorage !== 'undefined') localStorage.setItem(WEB_TOKEN_STORAGE_KEY, serialized)
}

export async function loadGoogleToken(): Promise<GoogleToken | null> {
  return loadTokenFromStorage()
}

export async function clearGoogleToken(): Promise<void> {
  if (isTauri()) {
    await invoke<void>('google_token_clear')
  } else if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(WEB_TOKEN_STORAGE_KEY)
  }
  notifyAuthChanged()
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  error?: string
  error_description?: string
}

async function exchangeAuthorizationCode(params: {
  clientId: string
  clientSecret?: string
  code: string
  verifier: string
  redirectUri: string
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    code: params.code,
    code_verifier: params.verifier,
    grant_type: 'authorization_code',
    redirect_uri: params.redirectUri,
  })
  if (isDesktopOAuthRuntime() && params.clientSecret) body.set('client_secret', params.clientSecret)
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await response.json().catch(() => ({})) as TokenResponse
  if (!response.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || 'Google yetkilendirme kodu değiştirilemedi.',
    )
  }
  return data
}

async function fetchAccountInfo(accessToken: string): Promise<{ email: string; name?: string }> {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new Error('Google hesap bilgisi alınamadı.')
  const data = await response.json() as { email?: string; name?: string }
  if (!data.email) throw new Error('Google hesabının e-posta adresi alınamadı.')
  return { email: data.email, ...(data.name ? { name: data.name } : {}) }
}

interface OAuthCallback {
  code?: string
  state?: string
  error?: string
  error_description?: string
}

/**
 * Runs in the OAuth popup window: forwards the authorization code to the app
 * window and closes the popup. Returns true when this window was a callback.
 */
export function completeWebOAuthRedirect(): boolean {
  if (isTauri() || typeof window === 'undefined') return false
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')
  if (!code && !error) return false
  const errorDescription = url.searchParams.get('error_description') ?? undefined
  if (window.opener && window.opener !== window) {
    window.opener.postMessage(
      { type: WEB_OAUTH_MESSAGE_TYPE, code, state, error, errorDescription },
      window.location.origin,
    )
    window.close()
  }
  url.search = ''
  window.history.replaceState({}, document.title, url.toString())
  return true
}

async function startDesktopCallbackListener(): Promise<{
  port: number
  redirectUri: string
}> {
  const port = await invoke<number>('oauth_loopback_start')
  return { port, redirectUri: `http://127.0.0.1:${port}` }
}

function isAndroidOAuthRuntime(): boolean {
  return isTauri() && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

async function waitForAndroidCallback(): Promise<OAuthCallback> {
  const deadline = Date.now() + OAUTH_TIMEOUT_MS
  while (Date.now() < deadline) {
    const raw = await invoke<string | null>('oauth_deep_link_take')
    if (raw) {
      const url = new URL(raw)
      const callback: OAuthCallback = {
        ...(url.searchParams.get('code') ? { code: url.searchParams.get('code') ?? undefined } : {}),
        ...(url.searchParams.get('state') ? { state: url.searchParams.get('state') ?? undefined } : {}),
        ...(url.searchParams.get('error') ? { error: url.searchParams.get('error') ?? undefined } : {}),
        ...(url.searchParams.get('error_description')
          ? { error_description: url.searchParams.get('error_description') ?? undefined }
          : {}),
      }
      return callback
    }
    await delay(400)
  }
  throw new Error('Google bağlantısı zaman aşımına uğradı.')
}

async function authorize(params: {
  clientId: string
  challenge: string
  state: string
}): Promise<{ callback: OAuthCallback; redirectUri: string }> {
  if (isAndroidOAuthRuntime()) {
    const redirectUri = buildGoogleAndroidRedirectUri(params.clientId)
    const authUrl = buildGoogleAuthUrl({
      clientId: params.clientId,
      redirectUri,
      challenge: params.challenge,
      state: params.state,
    })
    await invoke<void>('open_external_url', { url: authUrl })
    const callback = await waitForAndroidCallback()
    return { callback, redirectUri }
  }

  if (isTauri()) {
    const { port, redirectUri } = await startDesktopCallbackListener()
    const authUrl = buildGoogleAuthUrl({
      clientId: params.clientId,
      redirectUri,
      challenge: params.challenge,
      state: params.state,
    })
    await invoke<void>('open_external_url', { url: authUrl })
    const callback = await invoke<OAuthCallback>('oauth_loopback_wait', { port })
    return { callback, redirectUri }
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`
  const authUrl = buildGoogleAuthUrl({
    clientId: params.clientId,
    redirectUri,
    challenge: params.challenge,
    state: params.state,
  })
  return new Promise((resolve, reject) => {
    const popup = window.open(
      authUrl,
      'google-oauth',
      'width=520,height=680,menubar=no,toolbar=no,location=yes,resizable=yes,scrollbars=yes,status=no',
    )
    if (!popup) {
      reject(new Error('Google bağlantı penceresi açılamadı. Açılır pencereleri etkinleştir.'))
      return
    }
    const openedPopup = popup

    const startedAt = Date.now()
    const cleanup = () => {
      window.removeEventListener('message', onMessage)
      window.clearInterval(poll)
      window.clearTimeout(timeout)
    }
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return
      const data = event.data as { type?: string; code?: string; state?: string; error?: string; errorDescription?: string } | null
      if (!data || data.type !== WEB_OAUTH_MESSAGE_TYPE) return
      cleanup()
      try { openedPopup.close() } catch { /* ignore */ }
      if (data.error) {
        reject(new Error(data.errorDescription || data.error))
        return
      }
      if (data.state !== params.state) {
        reject(new Error('Google güvenlik doğrulaması (state) eşleşmedi.'))
        return
      }
      resolve({ callback: { code: data.code, state: data.state }, redirectUri })
    }
    const poll = window.setInterval(() => {
      if (Date.now() - startedAt > OAUTH_TIMEOUT_MS) {
        cleanup()
        reject(new Error('Google bağlantısı zaman aşımına uğradı.'))
        return
      }
      if (openedPopup.closed) {
        cleanup()
        reject(new Error('Google bağlantı penceresi kapatıldı.'))
      }
    }, 500)
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error('Google bağlantısı zaman aşımına uğradı.'))
    }, OAUTH_TIMEOUT_MS)
    window.addEventListener('message', onMessage)
  })
}

export async function connectGoogleAccount(rawClientId: string, rawClientSecret = ''): Promise<GoogleToken> {
  const clientId = validateClientId(rawClientId)
  const clientSecret = isDesktopOAuthRuntime() ? rawClientSecret.trim() : ''
  if (isDesktopOAuthRuntime() && !clientSecret) {
    throw new Error('Google masaüstü istemcileri için Client Secret gerekli. Console\'daki masaüstü istemcinin Client Secret değerini gir.')
  }
  const { verifier, challenge } = await createPkcePair()
  const state = base64UrlEncode(randomBytes(24))
  const { callback, redirectUri } = await authorize({ clientId, challenge, state })
  if (callback.error) {
    throw new Error(callback.error_description || callback.error)
  }
  if (!callback.code) throw new Error('Google yetkilendirme kodu alınamadı.')
  if (callback.state !== state) {
    throw new Error('Google güvenlik doğrulaması (state) eşleşmedi.')
  }

  const tokens = await exchangeAuthorizationCode({
    clientId,
    ...(clientSecret ? { clientSecret } : {}),
    code: callback.code,
    verifier,
    redirectUri,
  })
  if (!tokens.access_token) throw new Error('Google erişim anahtarı alınamadı.')
  const account = await fetchAccountInfo(tokens.access_token)
  const token: GoogleToken = {
    accessToken: tokens.access_token,
    ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    accountEmail: account.email,
    ...(account.name ? { accountName: account.name } : {}),
    scopes: (tokens.scope ?? GOOGLE_SCOPES.join(' ')).split(/\s+/).filter(Boolean),
  }
  await saveTokenToStorage(token)
  notifyAuthChanged()
  return token
}

export async function disconnectGoogleAccount(): Promise<void> {
  const token = await loadTokenFromStorage()
  if (token) {
    const revocable = token.refreshToken || token.accessToken
    try {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: revocable }),
      })
    } catch {
      // Revocation is best-effort; local credentials are cleared regardless.
    }
  }
  await clearGoogleToken()
}

export async function refreshGoogleToken(token: GoogleToken): Promise<GoogleToken> {
  if (!token.refreshToken) {
    await clearGoogleToken()
    throw new Error('Google oturumu sona erdi. Hesabı yeniden bağlamalısın.')
  }
  const clientId = await getStoredClientId()
  if (!clientId) {
    await clearGoogleToken()
    throw new Error('Google Client ID bulunamadı. Ayarlardan yeniden bağlan.')
  }
  const clientSecret = isDesktopOAuthRuntime() ? await getStoredClientSecret() : null
  const body = new URLSearchParams({
    client_id: clientId,
    refresh_token: token.refreshToken,
    grant_type: 'refresh_token',
  })
  if (clientSecret) body.set('client_secret', clientSecret)
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await response.json().catch(() => ({})) as TokenResponse
  if (!response.ok || !data.access_token) {
    await clearGoogleToken()
    throw new Error(
      data.error_description || data.error || 'Google oturumu yenilenemedi. Hesabı yeniden bağla.',
    )
  }
  const updated: GoogleToken = {
    ...token,
    accessToken: data.access_token,
    ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    ...(data.scope ? { scopes: data.scope.split(/\s+/).filter(Boolean) } : {}),
  }
  await saveTokenToStorage(updated)
  return updated
}

async function getStoredClientId(): Promise<string | null> {
  const cached = getCachedClientId()
  if (cached !== undefined) return cached
  const settings = await getSettings()
  const stored = settings.find((setting) => setting.key === GOOGLE_CLIENT_ID_KEY)?.value
  const envValue = typeof import.meta.env.VITE_GOOGLE_CLIENT_ID === 'string'
    ? import.meta.env.VITE_GOOGLE_CLIENT_ID
    : ''
  const value = typeof stored === 'string' && stored.trim() ? stored.trim() : envValue.trim()
  return cacheResolvedClientId(value || null)
}

async function getStoredClientSecret(): Promise<string | null> {
  const cached = getCachedClientSecret()
  if (cached !== undefined) return cached
  const settings = await getSettings()
  const stored = settings.find((setting) => setting.key === GOOGLE_CLIENT_SECRET_KEY)?.value
  const envValue = typeof import.meta.env.VITE_GOOGLE_CLIENT_SECRET === 'string'
    ? import.meta.env.VITE_GOOGLE_CLIENT_SECRET
    : ''
  const value = typeof stored === 'string' && stored.trim() ? stored.trim() : envValue.trim()
  return cacheResolvedClientSecret(value || null)
}

export async function getValidAccessToken(forceRefresh = false): Promise<string> {
  const token = await loadTokenFromStorage()
  if (!token) throw new Error('Google hesabı bağlı değil.')
  if (!forceRefresh && token.expiresAt > Date.now() + 60_000) return token.accessToken
  const refreshed = await refreshGoogleToken(token)
  return refreshed.accessToken
}

export interface GoogleFetchOptions extends RequestInit {
  retryCount?: number
}

export async function googleFetch(url: string, init: GoogleFetchOptions = {}): Promise<Response> {
  const { retryCount = 3, ...requestInit } = init
  let attempt = 0
  let refreshed = false
  let lastError: unknown

  while (attempt <= retryCount) {
    try {
      const accessToken = await getValidAccessToken(false)
      const headers = new Headers(requestInit.headers)
      headers.set('Authorization', `Bearer ${accessToken}`)
      const response = await fetch(url, { ...requestInit, headers })

      if (response.status === 401 && !refreshed) {
        refreshed = true
        await getValidAccessToken(true)
        continue
      }
      if (response.status === 429 || response.status >= 500) {
        if (attempt < retryCount) {
          await delay(400 * 2 ** attempt)
          attempt += 1
          continue
        }
      }
      return response
    } catch (caught) {
      lastError = caught
      if (attempt < retryCount) {
        await delay(400 * 2 ** attempt)
        attempt += 1
        continue
      }
    }
  }
  throw new Error(
    lastError instanceof Error && lastError.message
      ? lastError.message
      : 'Google sunucularına bağlanılamadı. İnternet bağlantını kontrol et.',
  )
}

export async function readGoogleError(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json() as { error?: { message?: string } | string; error_description?: string }
    if (typeof data.error === 'string') return data.error_description || data.error
    if (data.error && typeof data.error === 'object' && data.error.message) return data.error.message
  } catch {
    // Ignore non-JSON error bodies.
  }
  return `${fallback} (HTTP ${response.status})`
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms))
}
