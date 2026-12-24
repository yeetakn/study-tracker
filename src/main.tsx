import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { I18nProvider } from './localization/i18n'
import { AppearanceProvider } from './appearance/AppearanceContext'
import { ConfirmProvider } from './components/ConfirmDialog'
import { PomodoroProvider } from './app/PomodoroProvider'
import { GoogleSyncProvider } from './app/GoogleSyncProvider'

if (/Android/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('android-ui')
}

const root = createRoot(document.getElementById('root')!)

function renderApp() {
  root.render(
    <StrictMode>
      <I18nProvider>
        <AppearanceProvider>
          <ConfirmProvider>
            <PomodoroProvider>
              <GoogleSyncProvider>
                <App />
              </GoogleSyncProvider>
            </PomodoroProvider>
          </ConfirmProvider>
        </AppearanceProvider>
      </I18nProvider>
    </StrictMode>,
  )
}

function renderOAuthDone() {
  root.render(
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f5] px-6 text-center text-sm text-slate-600">
      Google bağlantısı tamamlandı. Bu sekmeyi kapatıp uygulamaya dönebilirsin.
    </div>,
  )
}

const params = new URLSearchParams(window.location.search)
const mightBeOAuthCallback = params.has('code') || params.has('error')

if (mightBeOAuthCallback) {
  void import('./services/google/oauth')
    .then(({ completeWebOAuthRedirect }) => {
      if (completeWebOAuthRedirect()) renderOAuthDone()
      else renderApp()
    })
    .catch(() => renderApp())
} else {
  renderApp()
}
