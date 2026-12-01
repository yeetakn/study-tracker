import {
  useI18n,
  type Language,
  type TranslationKey,
} from './localization/i18n'
import { useEffect, useState } from 'react'
import { seedDefaultYksCurriculum } from './services/yksCurriculum'
import type { LucideIcon } from 'lucide-react'
import ReportsPage from './pages/ReportsPage'
import SettingsPage from './pages/SettingsPage'
import OverviewPage from './pages/OverviewPage'
import CalendarPage from './pages/CalendarPage'
import SchedulePage from './pages/SchedulePage'
import PomodoroPage from './pages/PomodoroPage'
import TopicsPage from './pages/TopicsPage'
import YksPage from './pages/YksPage'
import {
  ArrowRight,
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

const pageDescriptions: Record<PageId, TranslationKey> = {
  overview: 'app.desc.overview',
  calendar: 'app.desc.calendar',
  topics: 'app.desc.topics',
  yks: 'app.desc.yks',
  pomodoro: 'app.desc.pomodoro',
  schedule: 'app.desc.schedule',
  reports: 'app.desc.reports',
  settings: 'app.desc.settings',
}

function getTodayLabel(language: Language) {
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'

  const formatted = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  return formatted.charAt(0).toLocaleUpperCase(locale) + formatted.slice(1)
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

      <div className="mx-5 h-px bg-white/10" />
      <div className="px-6 py-4 text-[10px] text-slate-500">v1.0.0</div>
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
    <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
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

function EmptyState({
  title,
  description,
  icon: Icon,
  action,
}: {
  title: string
  description: string
  icon: LucideIcon
  action?: {
    label: string
    onClick: () => void
  }
}) {
  return (
    <div className="flex min-h-[230px] flex-col items-center justify-center px-5 py-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-500">
        <Icon size={22} strokeWidth={1.6} />
      </div>

      <h3 className="mt-4 text-sm font-semibold text-slate-800">
        {title}
      </h3>

      <p className="mt-2 max-w-sm text-xs leading-6 text-slate-500">
        {description}
      </p>

      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          {action.label}
          <ArrowRight size={15} />
        </button>
      )}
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

function PlaceholderPage({
  page,
  onNavigate,
}: {
  page: Exclude<PageId, 'overview'>
  onNavigate: (page: PageId) => void
}) {
  const { t } = useI18n()
  if (page === 'calendar') {
    return <CalendarPage />
  }
  if (page === 'topics') {
    return <TopicsPage />
  }
  if (page === 'yks') {
    return <YksPage />
  }
  if (page === 'schedule') {
    return <SchedulePage />
  }
  if (page === 'pomodoro') {
    return <PomodoroPage />
  }
  if (page === 'settings') {
  return <SettingsPage />
  }
  if (page === 'reports') {
  return (
    <ReportsPage
      onNavigate={() => onNavigate('calendar')}
    />
  )
}

  const item = navigation.find((entry) => entry.id === page)!
  const Icon = item.icon

  const details: Record<Exclude<PageId, 'overview'>, string> = {
    calendar:
      'Aylık takvim, tarih seçimi ve seçilen güne ait çalışma kayıtlarını bir sonraki aşamada burada oluşturacağız.',
    topics: 'Derslerine ait konuları ekle, tamamladıklarını işaretle ve ilerlemeni takip et.',
    yks: 'YKS denemelerini kaydet ve netlerini takip et.',
    pomodoro: 'Odaklanma ve mola sürelerini yönet.',
    schedule: 'Haftalık ders programını oluştur, düzenle ve dışa aktar.',
    reports:
      'Günlük, haftalık, aylık ve özel tarih aralıklı raporları burada hazırlayacağız.',
    settings:
      'Ders yönetimi, JSON yedekleme ve yedekten geri yükleme seçeneklerini burada toplayacağız.',
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-8">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-5">
        <div className="flex size-11 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
          <Icon size={20} />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {t(item.labelKey)}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {t(pageDescriptions[page])}
          </p>
        </div>
      </div>

      <EmptyState
        icon={Icon}
        title="Bu alanı sıradaki aşamada oluşturacağız"
        description={details[page]}
        action={{
          label: 'Genel bakışa dön',
          onClick: () => onNavigate('overview'),
        }}
      />
    </section>
  )
}

function App() {
  const { t, language } = useI18n()
  const [activePage, setActivePage] = useState<PageId>('overview')
  const [curriculumReady, setCurriculumReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void seedDefaultYksCurriculum().catch(() => undefined).finally(() => {
      if (!cancelled) setCurriculumReady(true)
    })
    return () => { cancelled = true }
  }, [])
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
        <header className="border-b border-slate-200/80 bg-white/80 px-5 py-5 sm:px-8 lg:px-10">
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

        <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-9">
          {activePage === 'overview' ? (
            <Overview onNavigate={setActivePage} />
          ) : (
            <PlaceholderPage
              page={activePage}
              onNavigate={setActivePage}
            />
          )}

          {activePage !== 'pomodoro' && (
            <div className="hidden" aria-hidden="true">
              <PomodoroPage />
            </div>
          )}


        </div>
      </main>
    </div>
  )
}

export default App