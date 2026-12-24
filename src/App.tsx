import {
  useI18n,
  type Language,
  type TranslationKey,
} from './localization/i18n'
import { lazy, Suspense, useEffect, useState } from 'react'
import { seedDefaultYksCurriculum } from './services/yksCurriculum'
import { formatLongDateDisplay } from './utils/datetime'
import { useHashRoute } from './app/useHashRoute'
import type { LucideIcon } from 'lucide-react'
import OverviewPage from './pages/OverviewPage'

const PAGE_LOADERS = {
  calendar: () => import('./pages/CalendarPage'),
  topics: () => import('./pages/TopicsPage'),
  yks: () => import('./pages/YksPage'),
  pomodoro: () => import('./pages/PomodoroPage'),
  schedule: () => import('./pages/SchedulePage'),
  reports: () => import('./pages/ReportsPage'),
  settings: () => import('./pages/SettingsPage'),
} as const

type LazyPageId = keyof typeof PAGE_LOADERS

const CalendarPage = lazy(PAGE_LOADERS.calendar)
const TopicsPage = lazy(PAGE_LOADERS.topics)
const YksPage = lazy(PAGE_LOADERS.yks)
const PomodoroPage = lazy(PAGE_LOADERS.pomodoro)
const SchedulePage = lazy(PAGE_LOADERS.schedule)
const ReportsPage = lazy(PAGE_LOADERS.reports)
const SettingsPage = lazy(PAGE_LOADERS.settings)

function prefetchPage(page: PageId): void {
  if (page === 'overview') return
  void PAGE_LOADERS[page as LazyPageId]().catch(() => undefined)
}
import {
  BookOpen,
  CalendarDays,
  CalendarClock,
  ChevronRight,
  FileText,
  LayoutDashboard,
  ListChecks,
  Settings,
  Timer,
  GraduationCap,
} from 'lucide-react'



type PageId = 'overview' | 'calendar' | 'topics' | 'yks' | 'pomodoro' | 'schedule' | 'reports' | 'settings'

const PAGE_IDS: readonly PageId[] = [
  'overview',
  'calendar',
  'topics',
  'yks',
  'pomodoro',
  'schedule',
  'reports',
  'settings',
]

type NavigationItem = {
  id: PageId
  labelKey: TranslationKey
  icon: LucideIcon
}

const navigation: NavigationItem[] = [
  { id: 'overview', labelKey: 'app.nav.overview', icon: LayoutDashboard },
  { id: 'calendar', labelKey: 'app.nav.calendar', icon: CalendarDays },
  { id: 'topics', labelKey: 'app.nav.topics', icon: ListChecks },
  { id: 'yks', labelKey: 'app.nav.yks', icon: GraduationCap },
  { id: 'pomodoro', labelKey: 'app.nav.pomodoro', icon: Timer },
  { id: 'schedule', labelKey: 'app.nav.schedule', icon: CalendarClock },
  { id: 'reports', labelKey: 'app.nav.reports', icon: FileText },
  { id: 'settings', labelKey: 'app.nav.settings', icon: Settings },
]

function getTodayLabel(language: Language) {
  return formatLongDateDisplay(new Date(), language)
}

function Sidebar({
  activePage,
  onNavigate,
}: {
  activePage: PageId
  onNavigate: (page: PageId) => void
}) {
  const { t } = useI18n()

  return (
    <aside className="app-sidebar fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col text-white lg:flex">
      <div className="flex items-center gap-3 px-6 py-7">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-[#d8e9dc] text-[#264b3a]">
          <BookOpen size={23} strokeWidth={1.9} />
        </div>

        <div>
          <p className="text-[17px] font-semibold tracking-tight">
            Çalışma Defteri
          </p>
        </div>
      </div>

      <div className="mx-5 h-px bg-white/10" />

      <nav className="flex-1 space-y-1 px-3 py-7" aria-label="Ana menü">

        {navigation.map((item) => {
          const Icon = item.icon
          const isActive = activePage === item.id

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              onMouseEnter={() => prefetchPage(item.id)}
              onFocus={() => prefetchPage(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-medium transition-colors ${
                isActive
                  ? 'app-sidebar-link-active'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{t(item.labelKey)}</span>

              {isActive && (
                <span className="ml-auto flex items-center gap-2">
                  <span className="app-sidebar-active-marker h-4 w-0.5 rounded-full" />
                  <ChevronRight size={16} />
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </aside>
  )
}

function MobileNavigation({
  activePage,
  onNavigate,
}: {
  activePage: PageId
  onNavigate: (page: PageId) => void
}) {
  const { t } = useI18n()
  return (
    <div className="app-mobile-header sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 pb-3 backdrop-blur lg:hidden">
      <div className="mb-3 flex items-center gap-2.5">
        <div className="app-sidebar-logo flex size-9 items-center justify-center rounded-xl text-[#d8e9dc]">
          <BookOpen size={19} />
        </div>
        <span className="font-semibold tracking-tight text-slate-900">
          Çalışma Defteri
        </span>
      </div>

      <nav
        className="flex gap-1 overflow-x-auto"
        aria-label="Mobil ana menü"
      >
        {navigation.map((item) => {
          const Icon = item.icon
          const isActive = activePage === item.id

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              onMouseEnter={() => prefetchPage(item.id)}
              onFocus={() => prefetchPage(item.id)}
              onTouchStart={() => prefetchPage(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                isActive
                  ? 'app-mobile-nav-active'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon size={15} />
              {t(item.labelKey)}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

function Overview({
  onNavigate,
}: {
  onNavigate: (page: PageId) => void
}) {
  return (
    <OverviewPage
      onNavigate={() => onNavigate('calendar')}
    />
  )
}

function PageView({
  page,
  onNavigate,
}: {
  page: Exclude<PageId, 'overview'>
  onNavigate: (page: PageId) => void
}) {
  if (page === 'calendar') return <CalendarPage />
  if (page === 'topics') return <TopicsPage />
  if (page === 'yks') return <YksPage />
  if (page === 'schedule') return <SchedulePage />
  if (page === 'pomodoro') return <PomodoroPage />
  if (page === 'settings') return <SettingsPage />
  return <ReportsPage onNavigate={() => onNavigate('calendar')} />
}

function App() {
  const { t, language } = useI18n()
  const [activePage, setActivePage] = useHashRoute<PageId>('overview', PAGE_IDS)
  const [curriculumReady, setCurriculumReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void seedDefaultYksCurriculum().catch(() => undefined).finally(() => {
      if (!cancelled) setCurriculumReady(true)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!event.altKey) return
      const index = Number(event.key)
      if (!Number.isInteger(index) || index < 1 || index > PAGE_IDS.length) return
      event.preventDefault()
      setActivePage(PAGE_IDS[index - 1])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setActivePage])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 })
  }, [activePage])

  const activeItem = navigation.find((item) => item.id === activePage)!

  if (!curriculumReady) {
    return <div className="flex min-h-screen items-center justify-center bg-[#f6f7f5] text-sm text-slate-500">Yükleniyor…</div>
  }

  return (
    <div className="app-main-shell min-h-screen bg-[#f6f7f5] text-slate-900">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <MobileNavigation
        activePage={activePage}
        onNavigate={setActivePage}
      />


      <main className="min-w-0 lg:pl-[264px]">
        <header className="app-topbar border-b border-slate-200/80 px-5 py-5 sm:px-8 lg:px-10">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                {getTodayLabel(language)}
              </p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                {t(activeItem.labelKey)}
              </h1>
            </div>


          </div>
        </header>

        <div key={activePage} className="app-page-enter mx-auto max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-9">
          <Suspense
            fallback={
              <div className="flex min-h-[240px] items-center justify-center text-sm text-slate-500">
                Yükleniyor…
              </div>
            }
          >
            {activePage === 'overview' ? (
              <Overview onNavigate={setActivePage} />
            ) : (
              <PageView
                page={activePage}
                onNavigate={setActivePage}
              />
            )}
          </Suspense>
        </div>
      </main>
    </div>
  )
}

export default App