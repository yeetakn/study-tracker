import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarDays, Check, Clock3, MoveRight, Pencil, Plus, Trash2, X } from 'lucide-react'
import { getSettings, saveSetting } from '../db/database'
import { REMOTE_DATA_APPLIED_EVENT } from '../db/changeBus'
import { useI18n } from '../localization/i18n'
import {
  DAILY_PLAN_SETTING_KEY,
  EMPTY_DAILY_PLAN,
  createDailyTask,
  moveDailyTask,
  parseDailyPlanner,
  serializeDailyPlanner,
} from '../services/planner'
import type { DailyPlanner, DailyPlannerTask } from '../types/planner'
import { dateKey } from '../utils/datetime'
import TurkishDateInput from './TurkishDateInput'
import { useConfirm } from './ConfirmDialog'

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

interface DailyDraft {
  id?: string
  title: string
  time: string
  endTime: string
  notes: string
  calendarSync: boolean
}

function emptyDraft(): DailyDraft {
  return { title: '', time: '', endTime: '', notes: '', calendarSync: true }
}

function sortTasks(tasks: DailyPlannerTask[]) {
  return [...tasks].sort((a, b) => {
    const aTime = a.time || '99:99'
    const bTime = b.time || '99:99'
    return aTime.localeCompare(bTime) || a.createdAt.localeCompare(b.createdAt)
  })
}

export default function DailyProgramPanel() {
  const { t } = useI18n()
  const confirm = useConfirm()
  const [plan, setPlan] = useState<DailyPlanner>(EMPTY_DAILY_PLAN)
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const [draft, setDraft] = useState<DailyDraft>(emptyDraft)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [movingId, setMovingId] = useState<string | null>(null)
  const [moveDate, setMoveDate] = useState('')

  const todayKey = dateKey(new Date())

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const settings = await getSettings()
        if (cancelled) return
        const stored = settings.find((setting) => setting.key === DAILY_PLAN_SETTING_KEY)?.value
        if (typeof stored === 'string') {
          const parsed = parseDailyPlanner(stored)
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
    void saveSetting(DAILY_PLAN_SETTING_KEY, serializeDailyPlanner(plan)).catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : t('planner.saveError'))
    })
  }, [loaded, dirty, plan, t])

  useEffect(() => {
    function onRemoteApplied() {
      if (!loaded) return
      void getSettings().then((settings) => {
        const stored = settings.find((setting) => setting.key === DAILY_PLAN_SETTING_KEY)?.value
        if (typeof stored !== 'string') return
        const parsed = parseDailyPlanner(stored)
        if (parsed) {
          setPlan(parsed)
          setDirty(false)
        }
      }).catch(() => undefined)
    }
    window.addEventListener(REMOTE_DATA_APPLIED_EVENT, onRemoteApplied)
    return () => window.removeEventListener(REMOTE_DATA_APPLIED_EVENT, onRemoteApplied)
  }, [loaded])

  const dayTasks = useMemo(
    () => sortTasks(plan.tasks.filter((task) => task.date === selectedDate)),
    [plan.tasks, selectedDate],
  )
  const completedCount = dayTasks.filter((task) => task.completed).length

  function commit(updater: (current: DailyPlanner) => DailyPlanner) {
    setPlan(updater)
    setDirty(true)
    setError('')
    setNotice('')
  }

  function changeDate(nextDate: string) {
    if (!nextDate) return
    setSelectedDate(nextDate)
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
              title,
              time: draft.time,
              ...(draft.endTime ? { endTime: draft.endTime } : { endTime: undefined }),
              notes: draft.notes.trim(),
              calendarSync: draft.calendarSync,
              updatedAt: now,
            }
          : task),
      }))
      setNotice(t('planner.taskSaved'))
    } else {
      const task = createDailyTask(selectedDate, title, draft.time, draft.notes, draft.endTime, draft.calendarSync)
      commit((current) => ({ ...current, tasks: [...current.tasks, task] }))
      setNotice(t('planner.taskAdded'))
    }
    setDraft(emptyDraft())
  }

  function beginEdit(task: DailyPlannerTask) {
    setDraft({
      id: task.id,
      title: task.title,
      time: task.time,
      endTime: task.endTime ?? '',
      notes: task.notes,
      calendarSync: task.calendarSync === true,
    })
    setError('')
    setNotice('')
  }

  function beginMove(task: DailyPlannerTask) {
    setMovingId(task.id)
    setMoveDate('')
    setError('')
    setNotice('')
  }

  function confirmMove(task: DailyPlannerTask) {
    if (!moveDate || moveDate === task.date) return
    commit((current) => ({
      ...current,
      tasks: moveDailyTask(current.tasks, task.id, moveDate),
    }))
    if (draft.id === task.id) setDraft(emptyDraft())
    setMovingId(null)
    setMoveDate('')
    setNotice(t('planner.taskMoved'))
  }

  function toggleTask(task: DailyPlannerTask) {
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

  async function deleteTask(task: DailyPlannerTask) {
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
    setNotice(t('planner.taskDeleted'))
  }

  return (
    <div className="space-y-4 p-5">
      {(error || notice) && (
        <div className="space-y-2">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>}
          {notice && <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">{notice}</div>}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] font-semibold text-slate-700">
            {t('planner.dailyDate')}
            <TurkishDateInput
              value={selectedDate}
              onChange={changeDate}
              className={`${inputClass} sm:w-48`}
            />
          </label>
          <button
            type="button"
            onClick={() => changeDate(todayKey)}
            disabled={selectedDate === todayKey}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('planner.today')}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <span className="rounded-full bg-[#edf4ee] px-2.5 py-1 font-semibold text-[#315b3d]">
            {dayTasks.length} {t('planner.taskCount')}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
            {completedCount} {t('planner.completedCount')}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-[#fafbf9] p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_140px_140px_minmax(0,1fr)]">
          <label className="text-[11px] font-semibold text-slate-700">
            {t('planner.taskTitle')} <span className="text-red-500">*</span>
            <input
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder={t('planner.taskTitlePlaceholder')}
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
            {t('planner.endTime')}
            <input
              type="time"
              value={draft.endTime}
              onChange={(event) => setDraft((current) => ({ ...current, endTime: event.target.value }))}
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
          <label className="mr-auto flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 sm:w-auto">
            <input
              type="checkbox"
              checked={draft.calendarSync}
              onChange={(event) => setDraft((current) => ({ ...current, calendarSync: event.target.checked }))}
              className="mt-0.5 size-3.5 accent-[var(--accent-color)]"
            />
            <span>
              <span className="font-semibold text-slate-700">{t('planner.calendarSync')}</span>
              <span className="block text-[10px] leading-4 text-slate-400">{t('planner.calendarSyncHint')}</span>
            </span>
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#315b43] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#244b38]"
          >
            {draft.id ? <Check size={14} /> : <Plus size={14} />}
            {draft.id ? t('planner.saveChanges') : t('planner.addTask')}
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
          <p className="mt-3 text-xs font-semibold text-slate-700">{t('planner.dailyEmptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-[280px] text-[11px] leading-5 text-slate-500">
            {t('planner.dailyEmptyDescription')}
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
                  <p className={`text-xs font-semibold ${task.completed ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                    {task.title}
                  </p>
                  {task.time && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#edf4ee] px-2 py-0.5 text-[10px] font-semibold text-[#426b52]">
                      <Clock3 size={10} />{task.time}{task.endTime ? `–${task.endTime}` : ''}
                    </span>
                  )}
                  {task.calendarSync === true && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      <CalendarDays size={10} />{t('google.calendarBadge')}
                    </span>
                  )}
                </div>
                {task.notes && (
                  <p className={`mt-1 whitespace-pre-line text-[11px] leading-5 ${task.completed ? 'text-slate-400' : 'text-slate-500'}`}>
                    {task.notes}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => beginMove(task)}
                    aria-label={`${t('planner.move')} ${task.title}`}
                    title={t('planner.move')}
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
                  >
                    <MoveRight size={13} />
                  </button>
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
                {movingId === task.id && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <TurkishDateInput
                      value={moveDate}
                      aria-label={t('planner.moveTo')}
                      onChange={setMoveDate}
                      className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-[#789f82]"
                    />
                    <button
                      type="button"
                      onClick={() => confirmMove(task)}
                      disabled={!moveDate || moveDate === task.date}
                      className="rounded-lg bg-[#315b43] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#244b38] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {t('planner.moveConfirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMovingId(null); setMoveDate('') }}
                      aria-label={t('planner.cancel')}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
