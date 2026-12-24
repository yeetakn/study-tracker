import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Save,
  Image as ImageIcon,
  ListChecks,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react'
import { getSettings, getSubjects, saveSetting } from '../db/database'
import { useI18n } from '../localization/i18n'
import type { Subject } from '../types/study'
import type { ScheduleClass, ScheduleMeeting, WeeklySchedule } from '../types/schedule'
import { createId } from '../utils/id'
import {
  DEFAULT_SCHEDULE,
  SCHEDULE_PALETTE,
  SCHEDULE_SETTING_KEY,
  WEEKDAYS,
  createMeeting,
  formatScheduleTime,
  isTime,
  parseSchedule,
  serializeSchedule,
  timeToMinutes,
} from '../services/schedule'
import './SchedulePage.css'
import { useConfirm } from '../components/ConfirmDialog'
import DailyProgramPanel from '../components/DailyProgramPanel'
import WeeklyProgramPanel from '../components/WeeklyProgramPanel'

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

interface ClassDraft {
  id?: string
  name: string
  teacher: string
  room: string
  color: string
  meetings: ScheduleMeeting[]
}

function createEmptyDraft(): ClassDraft {
  return {
    name: '',
    teacher: '',
    room: '',
    color: SCHEDULE_PALETTE[0].background,
    meetings: [createMeeting()],
  }
}

function shortDayLabel(day: number, language: 'tr' | 'en') {
  return language === 'tr' ? WEEKDAYS[day].shortTr : WEEKDAYS[day].shortEn
}

function fullDayLabel(day: number, language: 'tr' | 'en') {
  return language === 'tr' ? WEEKDAYS[day].tr : WEEKDAYS[day].en
}

function cloneDraft(item: ScheduleClass): ClassDraft {
  return {
    ...item,
    meetings: item.meetings.map((meeting) => ({ ...meeting, days: [...meeting.days] })),
  }
}

function getTimeRangeLabel(startTime: string, endTime: string, use12Hour: boolean, language: 'tr' | 'en') {
  return `${formatScheduleTime(startTime, use12Hour, language)} – ${formatScheduleTime(endTime, use12Hour, language)}`
}

export default function SchedulePage() {
  const { language, t } = useI18n()
  const confirm = useConfirm()
  const [schedule, setSchedule] = useState<WeeklySchedule>(DEFAULT_SCHEDULE)
  const [loaded, setLoaded] = useState(false)
  const [hasScheduleData, setHasScheduleData] = useState(false)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [draft, setDraft] = useState<ClassDraft | null>(null)
  const [exporting, setExporting] = useState<'pdf' | 'png' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [openPanels, setOpenPanels] = useState({ daily: false, weekly: false })

  const visibleDays = useMemo(
    () => schedule.showWeekends ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4],
    [schedule.showWeekends],
  )
  const startMinutes = timeToMinutes(schedule.startTime)
  const endMinutes = timeToMinutes(schedule.endTime)
  const totalMinutes = Math.max(60, endMinutes - startMinutes)
  const hourHeight = 56
  const gridHeight = (totalMinutes / 60) * hourHeight
  const timeTicks = useMemo(() => {
    const ticks: number[] = []
    for (let minute = startMinutes; minute <= endMinutes; minute += 60) ticks.push(minute)
    if (ticks[ticks.length - 1] !== endMinutes) ticks.push(endMinutes)
    return ticks
  }, [startMinutes, endMinutes])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [settings, loadedSubjects] = await Promise.all([getSettings(), getSubjects()])
        if (cancelled) return
        const stored = settings.find((setting) => setting.key === SCHEDULE_SETTING_KEY)?.value
        if (typeof stored === 'string') {
          const parsed = parseSchedule(stored)
          if (parsed) {
            setSchedule(parsed)
            setHasScheduleData(true)
          }
        }
        setSubjects(loadedSubjects)
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : t('schedule.loadError'))
        }
      } finally {
        if (!cancelled) setLoaded(true)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [t])

  useEffect(() => {
    if (!loaded || !hasScheduleData) return
    void saveSetting(SCHEDULE_SETTING_KEY, serializeSchedule(schedule)).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : t('schedule.saveError'))
    })
  }, [loaded, hasScheduleData, schedule, t])

  function updateSchedule<K extends keyof WeeklySchedule>(key: K, value: WeeklySchedule[K]) {
    setSchedule((current) => ({ ...current, [key]: value }))
    setNotice('')
    setError('')
    setHasScheduleData(true)
  }

  function updateDraft<K extends keyof ClassDraft>(key: K, value: ClassDraft[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current)
    setError('')
  }

  function updateMeeting(meetingId: string, patch: Partial<ScheduleMeeting>) {
    setDraft((current) => current ? {
      ...current,
      meetings: current.meetings.map((meeting) =>
        meeting.id === meetingId ? { ...meeting, ...patch } : meeting,
      ),
    } : current)
    setError('')
  }

  function toggleMeetingDay(meetingId: string, day: number) {
    const meeting = draft?.meetings.find((item) => item.id === meetingId)
    if (!meeting) return
    const days = meeting.days.includes(day)
      ? meeting.days.filter((item) => item !== day)
      : [...meeting.days, day].sort((a, b) => a - b)
    updateMeeting(meetingId, { days })
  }

  function addMeeting() {
    if (!draft) return
    const previous = draft.meetings[draft.meetings.length - 1]
    const suggestedStart = previous ? timeToMinutes(previous.endTime) + 10 : 10 * 60
    const start = Math.min(22 * 60, suggestedStart)
    const end = Math.min(23 * 60, start + 60)
    setDraft((current) => current ? {
      ...current,
      meetings: [...current.meetings, createMeeting(
        previous?.days.length ? [...previous.days] : [0, 2, 4],
        `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
        `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`,
      )],
    } : current)
    setError('')
  }

  function beginAddClass() {
    setDraft(createEmptyDraft())
    setError('')
    setNotice('')
  }

  function beginEditClass(item: ScheduleClass) {
    setDraft(cloneDraft(item))
    setError('')
    setNotice('')
  }

  function saveClass() {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) {
      setError(t('schedule.classNameRequired'))
      return
    }
    if (draft.meetings.length === 0 || draft.meetings.some((meeting) =>
      meeting.days.length === 0 ||
      !isTime(meeting.startTime) ||
      !isTime(meeting.endTime) ||
      timeToMinutes(meeting.endTime) <= timeToMinutes(meeting.startTime),
    )) {
      setError(t('schedule.invalidMeeting'))
      return
    }

    const saved: ScheduleClass = {
      id: draft.id ?? createId(),
      name,
      teacher: draft.teacher.trim(),
      room: draft.room.trim(),
      color: draft.color,
      meetings: draft.meetings.map((meeting) => ({
        ...meeting,
        days: [...meeting.days].sort((a, b) => a - b),
      })),
    }
    setSchedule((current) => ({
      ...current,
      classes: draft.id
        ? current.classes.map((item) => item.id === draft.id ? saved : item)
        : [...current.classes, saved],
    }))
    setDraft(null)
    setError('')
    setNotice(t('schedule.classSaved'))
    setHasScheduleData(true)
  }

  async function deleteClass(item: ScheduleClass) {
    const confirmed = await confirm({
      title: t('confirm.deleteTitle'),
      description: `${t('schedule.deleteConfirmPrefix')}${item.name}${t('schedule.deleteConfirmSuffix')}`,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel'),
      danger: true,
    })
    if (!confirmed) return
    setSchedule((current) => ({
      ...current,
      classes: current.classes.filter((entry) => entry.id !== item.id),
    }))
    if (draft?.id === item.id) setDraft(null)
    setNotice(t('schedule.classDeleted'))
    setHasScheduleData(true)
  }

  async function handleExport(format: 'pdf' | 'png') {
    if (endMinutes <= startMinutes) {
      setError(t('schedule.invalidVisibleRange'))
      return
    }
    setExporting(format)
    setError('')
    setNotice('')
    try {
      const { exportSchedulePdf, exportSchedulePng } = await import('../services/scheduleExport')
      const savedPath = format === 'pdf'
        ? await exportSchedulePdf(schedule, language)
        : await exportSchedulePng(schedule, language)
      const readyMessage = format === 'pdf' ? t('schedule.pdfReady') : t('schedule.pngReady')
      setNotice(savedPath ? `${readyMessage}\n${savedPath}` : readyMessage)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('schedule.exportError'))
    } finally {
      setExporting(null)
    }
  }

  function handlePrint() {
    window.print()
  }

  function togglePanel(panel: 'daily' | 'weekly') {
    setOpenPanels((current) => ({ ...current, [panel]: !current[panel] }))
  }

  const title = schedule.studentName.trim()
    ? `${schedule.studentName.trim()} — ${schedule.title.trim() || t('schedule.defaultTitle')}`
    : schedule.title.trim() || t('schedule.defaultTitle')

  const outOfRange = schedule.classes.some((classItem) =>
    classItem.meetings.some((meeting) =>
      timeToMinutes(meeting.startTime) < startMinutes || timeToMinutes(meeting.endTime) > endMinutes,
    ),
  )

  return (
    <div className="schedule-page space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#587b64]">
            <CalendarClock size={17} />
            <span className="text-[10px] font-semibold tracking-[0.16em]">{t('schedule.eyebrow')}</span>
          </div>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-900">
            {t('schedule.pageTitle')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            {t('schedule.pageDescription')}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-[#dce8df] bg-[#f4f8f4] px-3 py-2 text-[11px] font-medium text-[#496b55]">
          <span className="size-2 rounded-full bg-[#78a585]" />
          {t('schedule.localSaved')}
        </div>
      </section>

      {(error || notice || outOfRange) && (
        <div className="space-y-2">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>}
          {notice && <div role="status" className="whitespace-pre-line break-all rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">{notice}</div>}
          {outOfRange && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">{t('schedule.outOfRangeNotice')}</div>}
        </div>
      )}

      <div className="space-y-3">
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(22,34,28,0.025)]">
          <button
            type="button"
            onClick={() => togglePanel('daily')}
            aria-expanded={openPanels.daily}
            aria-controls="daily-program-panel"
            title={openPanels.daily ? t('planner.collapse') : t('planner.expand')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
                <ListChecks size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900">{t('planner.dailyTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">{t('planner.dailyDescription')}</p>
              </div>
            </div>
            <ChevronDown
              size={18}
              className={`shrink-0 text-slate-400 transition-transform ${openPanels.daily ? 'rotate-180' : ''}`}
            />
          </button>
          <div id="daily-program-panel" hidden={!openPanels.daily} className="border-t border-slate-100">
            <DailyProgramPanel />
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(22,34,28,0.025)]">
          <button
            type="button"
            onClick={() => togglePanel('weekly')}
            aria-expanded={openPanels.weekly}
            aria-controls="weekly-program-panel"
            title={openPanels.weekly ? t('planner.collapse') : t('planner.expand')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
                <CalendarDays size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900">{t('planner.weeklyTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">{t('planner.weeklyDescription')}</p>
              </div>
            </div>
            <ChevronDown
              size={18}
              className={`shrink-0 text-slate-400 transition-transform ${openPanels.weekly ? 'rotate-180' : ''}`}
            />
          </button>
          <div id="weekly-program-panel" hidden={!openPanels.weekly} className="border-t border-slate-100">
            <WeeklyProgramPanel />
          </div>
        </section>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[350px_minmax(0,1fr)]">
        <aside className="schedule-editor space-y-4">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(22,34,28,0.025)]">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
              <div className="flex size-9 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
                <CalendarClock size={18} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('schedule.settingsTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">{t('schedule.settingsDescription')}</p>
              </div>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="schedule-student" className="text-[11px] font-semibold text-slate-700">{t('schedule.studentName')}</label>
                <input id="schedule-student" value={schedule.studentName} onChange={(event) => updateSchedule('studentName', event.target.value)} placeholder={t('schedule.studentNamePlaceholder')} className={inputClass} maxLength={40} />
              </div>
              <div>
                <label htmlFor="schedule-title" className="text-[11px] font-semibold text-slate-700">{t('schedule.scheduleTitle')}</label>
                <input id="schedule-title" value={schedule.title} onChange={(event) => updateSchedule('title', event.target.value)} placeholder={t('schedule.titlePlaceholder')} className={inputClass} maxLength={70} />
              </div>
              <div>
                <label htmlFor="schedule-term" className="text-[11px] font-semibold text-slate-700">{t('schedule.term')}</label>
                <input id="schedule-term" value={schedule.term} onChange={(event) => updateSchedule('term', event.target.value)} placeholder={t('schedule.termPlaceholder')} className={inputClass} maxLength={50} />
              </div>

              <div className="border-t border-dashed border-slate-200 pt-3.5">
                <p className="mb-2 text-[11px] font-semibold text-slate-700">{t('schedule.visibleHours')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-[10px] font-medium text-slate-500">
                    {t('schedule.starts')}
                    <input type="time" value={schedule.startTime} onChange={(event) => updateSchedule('startTime', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-[10px] font-medium text-slate-500">
                    {t('schedule.ends')}
                    <input type="time" value={schedule.endTime} onChange={(event) => updateSchedule('endTime', event.target.value)} className={inputClass} />
                  </label>
                </div>
                {endMinutes <= startMinutes && <p className="mt-2 text-[11px] text-red-600">{t('schedule.invalidVisibleRange')}</p>}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-dashed border-slate-200 pt-3.5">
                <button type="button" onClick={() => updateSchedule('showWeekends', !schedule.showWeekends)} aria-pressed={schedule.showWeekends} className={`rounded-full border px-3 py-2 text-[11px] font-semibold transition ${schedule.showWeekends ? 'border-[#b8cbbd] bg-[#edf4ee] text-[#315b3d]' : 'border-slate-200 bg-white text-slate-500'}`}>
                  {schedule.showWeekends ? <Check className="mr-1 inline" size={12} /> : null}{t('schedule.showWeekends')}
                </button>
                <span className="rounded-full border border-[#b8cbbd] bg-[#edf4ee] px-3 py-2 text-[11px] font-semibold text-[#315b3d]">24h</span>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(22,34,28,0.025)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{t('schedule.classesTitle')}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">{schedule.classes.length} {schedule.classes.length === 1 ? t('schedule.classSingle') : t('schedule.classCount')}</p>
              </div>
              <button type="button" onClick={beginAddClass} className="inline-flex items-center gap-1.5 rounded-lg bg-[#315b43] px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-[#244b38]">
                <Plus size={14} />{t('schedule.addClass')}
              </button>
            </div>

            {schedule.classes.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#fafbf9] px-4 py-7 text-center">
                <div className="mx-auto flex size-10 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200">
                  <Clock3 size={19} />
                </div>
                <p className="mt-3 text-xs font-semibold text-slate-700">{t('schedule.emptyTitle')}</p>
                <p className="mx-auto mt-1 max-w-[230px] text-[11px] leading-5 text-slate-500">{t('schedule.emptyDescription')}</p>
                <button type="button" onClick={beginAddClass} className="mt-4 text-[11px] font-semibold text-[#416a50] hover:underline">{t('schedule.addFirstClass')}</button>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {schedule.classes.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white p-3">
                    <span className="mt-0.5 h-[42px] w-1.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--accent-color)' }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{item.name}</p>
                      {item.teacher && <p className="mt-0.5 truncate text-[10px] text-slate-500">{item.teacher}{item.room ? ` · ${item.room}` : ''}</p>}
                      {item.meetings.map((meeting) => (
                        <p key={meeting.id} className="mt-1 text-[10px] leading-4 text-slate-500">
                          {meeting.days.length ? meeting.days.map((day) => shortDayLabel(day, language)).join(' / ') : '—'} · {getTimeRangeLabel(meeting.startTime, meeting.endTime, false, language)}
                        </p>
                      ))}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => beginEditClass(item)} aria-label={`${t('schedule.edit')} ${item.name}`} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"><Pencil size={13} /></button>
                      <button type="button" onClick={() => void deleteClass(item)} aria-label={`${t('schedule.delete')} ${item.name}`} className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"><Trash2 size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-4 border-t border-dashed border-slate-200 pt-3 text-[10px] leading-4 text-slate-400">{t('schedule.backupNotice')}</p>
          </section>

          {draft && (
            <section className="rounded-2xl border border-[#b8cbbd] bg-[#fbfdfb] p-4 shadow-[0_5px_22px_rgba(47,83,58,0.08)]">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">{draft.id ? t('schedule.editClass') : t('schedule.newClass')}</h3>
                <button type="button" onClick={() => setDraft(null)} aria-label={t('schedule.cancel')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={16} /></button>
              </div>

              <div className="mt-3 space-y-3">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {t('schedule.className')} <span className="text-red-500">*</span>
                  <input list="schedule-subject-options" value={draft.name} onChange={(event) => updateDraft('name', event.target.value)} placeholder={t('schedule.classNamePlaceholder')} className={inputClass} maxLength={70} autoFocus />
                  <datalist id="schedule-subject-options">
                    {subjects.map((subject) => <option key={subject.id} value={subject.name} />)}
                  </datalist>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-[11px] font-semibold text-slate-700">
                    {t('schedule.teacher')}
                    <input value={draft.teacher} onChange={(event) => updateDraft('teacher', event.target.value)} placeholder={t('schedule.teacherPlaceholder')} className={inputClass} maxLength={45} />
                  </label>
                  <label className="text-[11px] font-semibold text-slate-700">
                    {t('schedule.room')}
                    <input value={draft.room} onChange={(event) => updateDraft('room', event.target.value)} placeholder={t('schedule.roomPlaceholder')} className={inputClass} maxLength={25} />
                  </label>
                </div>

                <div>
                  <p className="text-[11px] font-semibold text-slate-700">{t('schedule.color')}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {SCHEDULE_PALETTE.map((color) => (
                      <button key={color.background} type="button" onClick={() => updateDraft('color', color.background)} aria-label={`${t('schedule.color')} ${color.background}`} aria-pressed={draft.color === color.background} className={`flex size-8 items-center justify-center rounded-lg border-2 transition ${draft.color === color.background ? 'border-[#365b45] ring-2 ring-[#365b45]/15' : 'border-white hover:border-slate-300'}`} style={{ backgroundColor: color.background }}>
                        {draft.color === color.background && <Check size={15} className="text-slate-700" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-dashed border-slate-200 pt-3">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[11px] font-semibold text-slate-700">{t('schedule.meetingTimes')}</p>
                    <span className="text-[10px] text-slate-400">{draft.meetings.length}</span>
                  </div>
                  <div className="space-y-3">
                    {draft.meetings.map((meeting, meetingIndex) => (
                      <div key={meeting.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[10px] font-semibold text-slate-500">{t('schedule.meeting')} {meetingIndex + 1}</span>
                          {draft.meetings.length > 1 && <button type="button" onClick={() => updateDraft('meetings', draft.meetings.filter((item) => item.id !== meeting.id))} className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={t('schedule.removeMeeting')}><X size={13} /></button>}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {WEEKDAYS.map((day, dayIndex) => {
                            const active = meeting.days.includes(dayIndex)
                            return (
                              <button key={day.code} type="button" onClick={() => toggleMeetingDay(meeting.id, dayIndex)} aria-pressed={active} title={fullDayLabel(dayIndex, language)} className={`rounded-md border py-2 text-[10px] font-semibold transition ${active ? 'border-[#6c8875] bg-[#6c8875] text-white' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}>
                                {shortDayLabel(dayIndex, language)}
                              </button>
                            )
                          })}
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 items-end gap-2">
                          <label className="text-[10px] font-medium text-slate-500">
                            {t('schedule.starts')}
                            <input type="time" value={meeting.startTime} onChange={(event) => updateMeeting(meeting.id, { startTime: event.target.value })} className={`${inputClass} mt-1 py-2 text-xs`} />
                          </label>
                          <label className="text-[10px] font-medium text-slate-500">
                            {t('schedule.ends')}
                            <input type="time" value={meeting.endTime} onChange={(event) => updateMeeting(meeting.id, { endTime: event.target.value })} className={`${inputClass} mt-1 py-2 text-xs`} />
                          </label>
                        </div>
                        {meeting.days.length === 0 && <p className="mt-2 text-[10px] text-red-600">{t('schedule.chooseDay')}</p>}
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={addMeeting} className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold text-[#416a50] transition hover:bg-[#edf4ee]">
                    <Plus size={13} />{t('schedule.addMeetingTime')}
                  </button>
                </div>

                <div className="flex gap-2 border-t border-slate-200 pt-3">
                  <button type="button" onClick={saveClass} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315b43] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#244b38] disabled:opacity-50">
                    <Check size={14} />{t('schedule.saveClass')}
                  </button>
                  <button type="button" onClick={() => setDraft(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">{t('schedule.cancel')}</button>
                </div>
              </div>
            </section>
          )}
        </aside>

        <section className="schedule-preview-panel min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(22,34,28,0.025)]">
          <div className="schedule-export-actions flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">{t('schedule.previewTitle')}</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">{t('schedule.previewDescription')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void handleExport('pdf')} disabled={!loaded || exporting !== null || endMinutes <= startMinutes} className="inline-flex items-center gap-1.5 rounded-lg bg-[#315b43] px-3 py-2.5 text-[11px] font-semibold text-white transition hover:bg-[#244b38] disabled:cursor-not-allowed disabled:opacity-50">
                <Save size={14} />{exporting === 'pdf' ? t('schedule.exportingPdf') : t('schedule.downloadPdf')}
              </button>
              <button type="button" onClick={() => void handleExport('png')} disabled={!loaded || exporting !== null || endMinutes <= startMinutes} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <ImageIcon size={14} />{exporting === 'png' ? t('schedule.exportingPng') : t('schedule.downloadPng')}
              </button>
              <button type="button" onClick={handlePrint} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50">
                <Printer size={14} />{t('schedule.print')}
              </button>
            </div>
          </div>

          <div className="schedule-print-root">
            <div className="schedule-print-heading px-5 pb-1 pt-4 sm:px-6">
              <h4 className="text-base font-semibold tracking-tight text-slate-800">{title}</h4>
              {schedule.term && <p className="mt-1 text-xs text-slate-500">{schedule.term}</p>}
            </div>

            <div className="schedule-print-scroll overflow-x-auto px-4 pb-5 pt-3 sm:px-5">
              <div className="schedule-print-grid min-w-[790px]" style={{ gridTemplateColumns: `58px repeat(${visibleDays.length}, minmax(0, 1fr))` }}>
                <div className="schedule-day-heading schedule-time-heading" />
                {visibleDays.map((day) => (
                  <div key={day} className="schedule-day-heading">{fullDayLabel(day, language)}</div>
                ))}

                <div className="schedule-time-axis" style={{ height: `${gridHeight}px` }}>
                  {timeTicks.map((minute) => {
                    const position = ((minute - startMinutes) / totalMinutes) * gridHeight
                    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
                    return <span key={minute} className="schedule-time-label" style={{ top: `${position}px` }}>{formatScheduleTime(time, false, language)}</span>
                  })}
                </div>

                {visibleDays.map((day) => {
                  const items = schedule.classes.flatMap((classItem) => classItem.meetings
                    .filter((meeting) => meeting.days.includes(day))
                    .map((meeting) => ({ classItem, meeting }))
                    .filter(({ meeting }) => timeToMinutes(meeting.endTime) > startMinutes && timeToMinutes(meeting.startTime) < endMinutes),
                  ).sort((a, b) => timeToMinutes(a.meeting.startTime) - timeToMinutes(b.meeting.startTime))

                  const laneEnds: number[] = []
                  const positioned = items.map((item) => {
                    const eventStart = Math.max(timeToMinutes(item.meeting.startTime), startMinutes)
                    const eventEnd = Math.min(timeToMinutes(item.meeting.endTime), endMinutes)
                    let lane = laneEnds.findIndex((end) => end <= eventStart)
                    if (lane === -1) lane = laneEnds.length
                    laneEnds[lane] = eventEnd
                    return { ...item, eventStart, eventEnd, lane }
                  })
                  const laneCount = Math.max(1, laneEnds.length)

                  return (
                    <div key={day} className="schedule-day-track" style={{ height: `${gridHeight}px` }}>
                      {timeTicks.map((minute) => {
                        const position = ((minute - startMinutes) / totalMinutes) * gridHeight
                        return <span key={minute} className="schedule-hour-line" style={{ top: `${position}px` }} />
                      })}
                      {positioned.map(({ classItem, meeting, eventStart, eventEnd, lane }) => {
                        const top = ((eventStart - startMinutes) / totalMinutes) * gridHeight
                        const height = ((eventEnd - eventStart) / totalMinutes) * gridHeight
                        const palette = SCHEDULE_PALETTE.find((color) => color.background === classItem.color) ?? SCHEDULE_PALETTE[0]
                        const tooltip = [classItem.name, classItem.teacher, classItem.room, getTimeRangeLabel(meeting.startTime, meeting.endTime, false, language)].filter(Boolean).join(' · ')
                        return (
                          <div key={`${classItem.id}-${meeting.id}-${day}`} title={tooltip} className="schedule-event" style={{ top: `${top + 2}px`, height: `${Math.max(15, height - 4)}px`, left: `calc(${(lane / laneCount) * 100}% + 3px)`, width: `calc(${100 / laneCount}% - 6px)`, backgroundColor: palette.background, borderLeftColor: 'var(--accent-color)' }}>
                            <span className="schedule-event-name">{classItem.name}</span>
                            <span className="schedule-event-time">{formatScheduleTime(meeting.startTime, false, language)}–{formatScheduleTime(meeting.endTime, false, language)}</span>
                            {classItem.room && <span className="schedule-event-room">{classItem.room}</span>}
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
              {schedule.classes.length === 0 && (
                <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-[#fafbf9] px-4 py-4 text-center text-[11px] text-slate-500">
                  {t('schedule.previewEmpty')}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
