import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarDays, Check, Clock3, Pencil, Plus, Trash2, X } from 'lucide-react'
import { getSettings, saveSetting } from '../db/database'
import { useI18n } from '../localization/i18n'
import {
  EMPTY_WEEKLY_PLAN,
  WEEKLY_PLAN_SETTING_KEY,
  createWeeklyTask,
  parseWeeklyPlanner,
  serializeWeeklyPlanner,
} from '../services/planner'
import { WEEKDAYS } from '../services/schedule'
import type { PlannerTaskKind, WeeklyPlanner, WeeklyPlannerTask } from '../types/planner'
import { useConfirm } from './ConfirmDialog'

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

interface WeeklyDraft {
  id?: string
  kind: PlannerTaskKind
  title: string
  time: string
  notes: string
}

function emptyDraft(): WeeklyDraft {
  return { kind: 'task', title: '', time: '', notes: '' }
}

function sortTasks(tasks: WeeklyPlannerTask[]) {
  return [...tasks].sort((a, b) => {
    const aTime = a.time || '99:99'
    const bTime = b.time || '99:99'
    return aTime.localeCompare(bTime) || a.createdAt.localeCompare(b.createdAt)
  })
}

function todayWeekday() {
  return (new Date().getDay() + 6) % 7
}

export default function WeeklyProgramPanel() {
  const { t } = useI18n()
  const confirm = useConfirm()
  const [plan, setPlan] = useState<WeeklyPlanner>(EMPTY_WEEKLY_PLAN)
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [selectedDay, setSelectedDay] = useState(todayWeekday)
  const [draft, setDraft] = useState<WeeklyDraft>(emptyDraft)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const settings = await getSettings()
        if (cancelled) return
        const stored = settings.find((setting) => setting.key === WEEKLY_PLAN_SETTING_KEY)?.value
        if (typeof stored === 'string') {
          const parsed = parseWeeklyPlanner(stored)
          if (parsed) setPlan(parsed)
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : t('planner.loadError'))
        }
      } finally {
        if (!cancelled) setLoaded(true)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [t])

  useEffect(() => {
    if (!loaded || !dirty) return
    void saveSetting(WEEKLY_PLAN_SETTING_KEY, serializeWeeklyPlanner(plan)).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : t('planner.saveError'))
    })
  }, [loaded, dirty, plan, t])

  const dayTasks = useMemo(
    () => sortTasks(plan.tasks.filter((task) => task.day === selectedDay)),
    [plan.tasks, selectedDay],
  )
  const completedCount = dayTasks.filter((task) => task.completed).length

  function dayCount(day: number) {
    return plan.tasks.filter((task) => task.day === day).length
  }

  function commit(updater: (current: WeeklyPlanner) => WeeklyPlanner) {
    setPlan(updater)
    setDirty(true)
    setError('')
    setNotice('')
  }

  function changeDay(day: number) {
    setSelectedDay(day)
    setDraft(emptyDraft())
    setError('')
    setNotice('')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = draft.title.trim()
    if (!title) {
      setError(t('planner.titleRequired'))
      return
    }
    const now = new Date().toISOString()
    if (draft.id) {
      commit((current) => ({
        ...current,
        tasks: current.tasks.map((task) => task.id === draft.id
          ? {
              ...task,
              kind: draft.kind,
              title,
              time: draft.time,
              notes: draft.notes.trim(),
              updatedAt: now,
            }
          : task),
      }))
      setNotice(draft.kind === 'event' ? t('planner.eventSaved') : t('planner.taskSaved'))
    } else {
      const task = createWeeklyTask(selectedDay, draft.kind, title, draft.time, draft.notes)
      commit((current) => ({ ...current, tasks: [...current.tasks, task] }))
      setNotice(draft.kind === 'event' ? t('planner.eventAdded') : t('planner.taskAdded'))
    }
    setDraft(emptyDraft())
  }

  function beginEdit(task: WeeklyPlannerTask) {
    setDraft({ id: task.id, kind: task.kind, title: task.title, time: task.time, notes: task.notes })
    setError('')
    setNotice('')
  }

  function toggleTask(task: WeeklyPlannerTask) {
    const now = new Date().toISOString()
    const completed = !task.completed
    commit((current) => ({
      ...current,
      tasks: current.tasks.map((item) => item.id === task.id
        ? {
            ...item,
            completed,
            ...(completed ? { completedAt: now } : { completedAt: undefined }),
            updatedAt: now,
          }
        : item),
    }))
  }

  async function deleteTask(task: WeeklyPlannerTask) {
    const confirmed = await confirm({
      title: t('confirm.deleteTitle'),
      description: `${t('planner.deleteConfirmPrefix')}${task.title}${t('planner.deleteConfirmSuffix')}`,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel'),
      danger: true,
    })
    if (!confirmed) return
    commit((current) => ({
      ...current,
      tasks: current.tasks.filter((item) => item.id !== task.id),
    }))
    if (draft.id === task.id) setDraft(emptyDraft())
    setNotice(task.kind === 'event' ? t('planner.eventDeleted') : t('planner.taskDeleted'))
  }

  return (
    <div className="space-y-4 p-5">
      {(error || notice) && (
        <div className="space-y-2">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>}
          {notice && <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">{notice}</div>}
        </div>
      )}

      <div>
        <p className="mb-2 text-[11px] font-semibold text-slate-700">{t('planner.weekDays')}</p>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {WEEKDAYS.map((day, index) => {
            const active = selectedDay === index
            const count = dayCount(index)
            return (
              <button
                key={day.code}
                type="button"
                onClick={() => changeDay(index)}
                aria-pressed={active}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[#789f82] bg-[#315b43] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{day.shortTr}</span>
                <span className={`text-[10px] font-medium ${active ? 'text-white/80' : 'text-slate-400'}`}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-800">{WEEKDAYS[selectedDay].tr}</p>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <span className="rounded-full bg-[#edf4ee] px-2.5 py-1 font-semibold text-[#315b3d]">
            {dayTasks.length} {t('planner.itemCount')}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
            {completedCount} {t('planner.completedCount')}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-[#fafbf9] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-700">{t('planner.kind')}</span>
          {(['task', 'event'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setDraft((current) => ({ ...current, kind }))}
              aria-pressed={draft.kind === kind}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                draft.kind === kind
                  ? 'border-[#789f82] bg-[#edf4ee] text-[#315b3d]'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              {kind === 'task' ? t('planner.kindTask') : t('planner.kindEvent')}
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1.5fr)_140px_minmax(0,1fr)]">
          <label className="text-[11px] font-semibold text-slate-700">
            {draft.kind === 'event' ? t('planner.eventTitle') : t('planner.taskTitle')} <span className="text-red-500">*</span>
            <input
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder={draft.kind === 'event' ? t('planner.eventTitlePlaceholder') : t('planner.taskTitlePlaceholder')}
              className={inputClass}
              maxLength={120}
              autoFocus={draft.id !== undefined}
            />
          </label>
          <label className="text-[11px] font-semibold text-slate-700">
            {t('planner.time')}
            <input
              type="time"
              value={draft.time}
              onChange={(event) => setDraft((current) => ({ ...current, time: event.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="text-[11px] font-semibold text-slate-700">
            {t('planner.notes')}
            <input
              value={draft.notes}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
              placeholder={t('planner.notesPlaceholder')}
              className={inputClass}
              maxLength={200}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#315b43] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#244b38]"
          >
            {draft.id ? <Check size={14} /> : <Plus size={14} />}
            {draft.id
              ? t('planner.saveChanges')
              : draft.kind === 'event'
                ? t('planner.addEvent')
                : t('planner.addTask')}
          </button>
          {draft.id && (
            <button
              type="button"
              onClick={() => { setDraft(emptyDraft()); setError('') }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <X size={14} />{t('planner.cancel')}
            </button>
          )}
        </div>
      </form>

      {dayTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-[#fafbf9] px-4 py-8 text-center">
          <div className="mx-auto flex size-10 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200">
            <CalendarDays size={19} />
          </div>
          <p className="mt-3 text-xs font-semibold text-slate-700">{t('planner.weeklyEmptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-[300px] text-[11px] leading-5 text-slate-500">
            {t('planner.weeklyEmptyDescription')}
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {dayTasks.map((task) => (
            <li
              key={task.id}
              className={`flex items-start gap-3 rounded-xl border p-3.5 transition ${
                task.completed ? 'border-slate-200/70 bg-[#fafbf9]' : 'border-slate-200 bg-white'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleTask(task)}
                aria-label={task.completed ? t('planner.markIncomplete') : t('planner.markComplete')}
                aria-pressed={task.completed}
                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition ${
                  task.completed
                    ? 'border-[#789f82] bg-[#315b43] text-white'
                    : 'border-slate-300 bg-white text-transparent hover:border-[#789f82]'
                }`}
              >
                <Check size={13} strokeWidth={3} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    task.kind === 'event'
                      ? 'bg-[#fff5e5] text-[#9a682e]'
                      : 'bg-[#edf4ee] text-[#426b52]'
                  }`}>
                    {task.kind === 'event' ? t('planner.kindEvent') : t('planner.kindTask')}
                  </span>
                  <p className={`text-xs font-semibold ${task.completed ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                    {task.title}
                  </p>
                  {task.time && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      <Clock3 size={10} />{task.time}
                    </span>
                  )}
                </div>
                {task.notes && (
                  <p className={`mt-1 whitespace-pre-line text-[11px] leading-5 ${task.completed ? 'text-slate-400' : 'text-slate-500'}`}>
                    {task.notes}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => beginEdit(task)}
                  aria-label={`${t('planner.edit')} ${task.title}`}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => void deleteTask(task)}
                  aria-label={`${t('planner.delete')} ${task.title}`}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
