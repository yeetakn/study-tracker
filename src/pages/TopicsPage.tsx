import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  BookOpen,
  Check,
  Circle,
  ListChecks,
  Plus,
  Trash2,
} from 'lucide-react'
import { getCategories, getSubjects } from '../db/database'
import { getStudyTopics, saveStudyTopics } from '../services/topics'
import { useI18n } from '../localization/i18n'
import type { Category, StudyTopic, Subject } from '../types/study'
import { createId } from '../utils/id'
import { normalizeText } from '../utils/normalize'
import ResourcePanel from '../components/ResourcePanel'
import { useConfirm } from '../components/ConfirmDialog'
import './TopicsPage.css'

function progressFor(topics: StudyTopic[]) {
  const completed = topics.filter((topic) => topic.completed).length
  const total = topics.length
  return {
    completed,
    total,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  }
}

export default function TopicsPage() {
  const { t } = useI18n()
  const confirm = useConfirm()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [topics, setTopics] = useState<StudyTopic[]>([])
  const [selectedSubjectId, setSelectedSubjectId] = useState('')
  const [selectedTrack, setSelectedTrack] = useState<'TYT' | 'SAY' | 'EA' | 'SOZ' | 'DIL'>('TYT')
  const [animatedTopicId, setAnimatedTopicId] = useState<string | null>(null)
  const [newTopicName, setNewTopicName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeTab, setActiveTab] = useState<'topics' | 'resources'>('topics')

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [loadedSubjects, loadedCategories, loadedTopics] = await Promise.all([
          getSubjects(),
          getCategories(),
          getStudyTopics(),
        ])
        if (cancelled) return
        setSubjects(loadedSubjects)
        setCategories(loadedCategories)
        setTopics(loadedTopics)
        setSelectedSubjectId(loadedSubjects[0]?.id ?? '')
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : t('topics.loadError'))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [t])

  const visibleSubjects = useMemo(() => {
    const categoryNameById = new Map(categories.map((category) => [category.id, category.name.trim().toLocaleUpperCase('tr-TR')]))
    const normalized = normalizeText
    const numeric = new Set(['matematik', 'geometri', 'fizik', 'kimya', 'biyoloji'])
    const equalWeight = new Set(['matematik', 'geometri', 'türk dili ve edebiyatı', 'tarih-1', 'coğrafya-1'])
    const verbal = new Set(['türk dili ve edebiyatı', 'tarih-1', 'coğrafya-1', 'tarih-2', 'coğrafya-2', 'felsefe grubu', 'din kültürü / ilave felsefe'])

    return subjects.filter((subject) => {
      const exam = categoryNameById.get(subject.categoryId ?? '') ?? subject.examType ?? ''
      const examName = exam.toLocaleUpperCase('tr-TR')
      const name = normalized(subject.name.replace(/^(TYT|AYT|YDT)\s+/i, ''))
      if (selectedTrack === 'TYT') return examName === 'TYT'
      if (selectedTrack === 'DIL') return examName === 'YDT'
      if (examName !== 'AYT') return false
      if (selectedTrack === 'SAY') return numeric.has(name)
      if (selectedTrack === 'EA') return equalWeight.has(name)
      return verbal.has(name)
    })
  }, [subjects, categories, selectedTrack])
  const selectedSubject = subjects.find((subject) => subject.id === selectedSubjectId)
  const selectedTopics = useMemo(
    () => topics.filter((topic) => topic.subjectId === selectedSubjectId),
    [topics, selectedSubjectId],
  )
  const overall = useMemo(() => progressFor(topics), [topics])
  const selectedProgress = useMemo(() => progressFor(selectedTopics), [selectedTopics])
  const progressBySubject = useMemo(() => {
    const counts = new Map<string, { completed: number; total: number }>()
    for (const topic of topics) {
      const entry = counts.get(topic.subjectId) ?? { completed: 0, total: 0 }
      entry.total += 1
      if (topic.completed) entry.completed += 1
      counts.set(topic.subjectId, entry)
    }
    const result = new Map<string, ReturnType<typeof progressFor>>()
    for (const [subjectId, entry] of counts) {
      result.set(subjectId, {
        completed: entry.completed,
        total: entry.total,
        percent: entry.total === 0 ? 0 : Math.round((entry.completed / entry.total) * 100),
      })
    }
    return result
  }, [topics])

  useEffect(() => {
    if (visibleSubjects.some((subject) => subject.id === selectedSubjectId)) return
    // Keep the selected subject valid when the visible set changes (branch filter).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedSubjectId(visibleSubjects[0]?.id ?? '')
  }, [visibleSubjects, selectedSubjectId])

  useEffect(() => {
    if (!animatedTopicId) return
    const timeout = window.setTimeout(() => setAnimatedTopicId(null), 900)
    return () => window.clearTimeout(timeout)
  }, [animatedTopicId])

  const sortedTopics = useMemo(() => [...selectedTopics].sort((a, b) => {
    if ((a.priority === 'high') !== (b.priority === 'high')) return a.priority === 'high' ? -1 : 1
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed)
    return a.createdAt.localeCompare(b.createdAt)
  }), [selectedTopics])

  function subjectProgress(subjectId: string) {
    return progressBySubject.get(subjectId) ?? { completed: 0, total: 0, percent: 0 }
  }

  function categoryName(subject: Subject) {
    return categories.find((category) => category.id === subject.categoryId)?.name ?? t('topics.uncategorized')
  }

  async function persist(nextTopics: StudyTopic[], successMessage: string): Promise<boolean> {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await saveStudyTopics(nextTopics)
      setTopics(nextTopics)
      setNotice(successMessage)
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('topics.saveError'))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleAddTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSubjectId) return
    const name = newTopicName.trim()
    if (!name) return
    if (name.length > 150) {
      setError(t('topics.nameTooLong'))
      return
    }
    const normalized = name.toLocaleLowerCase('tr-TR')
    const duplicate = selectedTopics.some(
      (topic) => topic.name.trim().toLocaleLowerCase('tr-TR') === normalized,
    )
    if (duplicate) {
      setError(t('topics.duplicate'))
      return
    }

    const now = new Date().toISOString()
    const nextTopic: StudyTopic = {
      id: createId(),
      subjectId: selectedSubjectId,
      name,
      completed: false,
      createdAt: now,
      updatedAt: now,
    }
    const saved = await persist([...topics, nextTopic], t('topics.added'))
    if (saved) setNewTopicName('')
  }

  async function handleToggle(topic: StudyTopic) {
    const now = new Date().toISOString()
    const nextTopics = topics.map((item) =>
      item.id === topic.id
        ? {
            ...item,
            completed: !item.completed,
            completedAt: !item.completed ? now : undefined,
            updatedAt: now,
          }
        : item,
    )
    const saved = await persist(
      nextTopics,
      topic.completed ? t('topics.reopened') : t('topics.completedNotice'),
    )
    setAnimatedTopicId(saved && !topic.completed ? topic.id : null)
  }

  async function handleDelete(topic: StudyTopic) {
    const confirmed = await confirm({
      title: t('confirm.deleteTitle'),
      description: `${t('topics.deleteConfirmPrefix')}${topic.name}${t('topics.deleteConfirmSuffix')}`,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel'),
      danger: true,
    })
    if (!confirmed) return
    await persist(topics.filter((item) => item.id !== topic.id), t('topics.deleted'))
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.18em] text-[#78917d]">
            {t('topics.eyebrow')}
          </p>
          <h2 className="mt-1 text-base font-semibold text-slate-900">
            {t('topics.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            {t('topics.description')}
          </p>
          <p className="mt-1 max-w-3xl text-[10px] leading-4 text-slate-400">{t('topics.priorityNote')}</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[#dce8de] bg-[#f3f7f3] px-3 py-2 text-[11px] font-medium text-[#426b52]">
          <ListChecks size={16} />
          {t('topics.localNotice')}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-xs text-[#315b3d]">
          {notice}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">{t('topics.totalTopics')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{overall.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">{t('topics.completedTopics')}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#477455]">{overall.completed}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-medium text-slate-500">{t('topics.overallProgress')}</p>
            <span className="text-sm font-semibold tabular-nums text-slate-800">{overall.percent}%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full w-full origin-left rounded-full bg-[#71947b] transition-transform duration-700 ease-out"
              style={{ transform: `scaleX(${overall.percent / 100})` }}
            />
          </div>
          <p className="mt-2 text-[10px] text-slate-400">
            {overall.completed} / {overall.total} {t('topics.completedUnit')}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          {t('topics.loading')}
        </div>
      ) : subjects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <BookOpen className="mx-auto text-slate-400" size={28} />
          <h3 className="mt-3 text-sm font-semibold text-slate-800">{t('topics.noSubjects')}</h3>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">{t('topics.noSubjectsDescription')}</p>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(260px,0.78fr)_minmax(0,1.7fr)]">
          <aside className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{t('topics.subjects')}</h3>
              <span className="text-[10px] text-slate-400">{visibleSubjects.length}</span>
            </div>
            <div className="mb-3">
              <span className="mb-2 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">{t('topics.branch')}</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-2" role="group" aria-label={t('topics.branch')}>
                {([
                  ['TYT', t('topics.trackTYT')],
                  ['SAY', t('topics.trackNumeric')],
                  ['EA', t('topics.trackEqualWeight')],
                  ['SOZ', t('topics.trackVerbal')],
                  ['DIL', t('topics.trackLanguage')],
                ] as const).map(([track, label]) => (
                  <button
                    key={track}
                    type="button"
                    aria-pressed={selectedTrack === track}
                    onClick={() => setSelectedTrack(track)}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${selectedTrack === track ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]' : 'border-slate-200 bg-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1 lg:max-h-[60vh]">
              {visibleSubjects.map((subject) => {
                const progress = subjectProgress(subject.id)
                const active = selectedSubjectId === subject.id
                return (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => {
                      setSelectedSubjectId(subject.id)
                      setError('')
                      setNotice('')
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition-all duration-200 ${
                      active
                        ? 'border-[#b8cfbc] bg-[#f0f6f1] shadow-[0_2px_8px_rgba(50,90,60,0.05)]'
                        : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`truncate text-xs font-semibold ${active ? 'text-[#315b3d]' : 'text-slate-800'}`}>
                          {subject.name}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-400">{categoryName(subject)}</p>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold tabular-nums text-slate-500">
                        {progress.percent}%
                      </span>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full w-full origin-left rounded-full bg-[#789b81] transition-transform duration-700 ease-out"
                        style={{ transform: `scaleX(${progress.percent / 100})` }}
                      />
                    </div>
                    <p className="mt-2 text-[10px] text-slate-400">
                      {progress.completed}/{progress.total} {t('topics.completedUnit')}
                    </p>
                  </button>
                )
              })}
            </div>
          </aside>

          <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400">{t('topics.selectedSubject')}</p>
                <h3 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
                  {selectedSubject?.name ?? t('topics.subjects')}
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  {selectedTopics.length === 0
                    ? t('topics.noTopicsYet')
                    : `${selectedProgress.completed} / ${selectedTopics.length} ${t('topics.completedUnit')}`}
                </p>
              </div>
              <div className="rounded-xl bg-[#f3f7f3] px-3 py-2 text-right">
                <p className="text-xl font-semibold tabular-nums text-[#426b52]">{selectedProgress.percent}%</p>
                <p className="text-[9px] font-semibold tracking-wide text-[#78917d]">{t('topics.progress')}</p>
              </div>
            </div>

            <div className="mt-4 inline-flex rounded-xl bg-slate-100 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'topics'}
                onClick={() => setActiveTab('topics')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${activeTab === 'topics' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {t('topics.tabTopics')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'resources'}
                onClick={() => setActiveTab('resources')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${activeTab === 'resources' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {t('topics.tabResources')}
              </button>
            </div>

            {activeTab === 'resources' ? (
              <ResourcePanel subjectId={selectedSubjectId} />
            ) : (
              <>
            <form onSubmit={handleAddTopic} className="mt-5 flex flex-col gap-2 sm:flex-row">
              <input
                value={newTopicName}
                onChange={(event) => setNewTopicName(event.target.value)}
                placeholder={t('topics.addPlaceholder')}
                maxLength={150}
                aria-label={t('topics.addPlaceholder')}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15"
              />
              <button
                type="submit"
                disabled={saving || !newTopicName.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#244b38] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={15} />
                {t('topics.addTopic')}
              </button>
            </form>

            {selectedTopics.length === 0 ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center px-4 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-[#f1f5f1] text-[#78917d]">
                  <ListChecks size={22} />
                </div>
                <p className="mt-4 text-sm font-semibold text-slate-800">{t('topics.emptyTitle')}</p>
                <p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">{t('topics.emptyDescription')}</p>
              </div>
            ) : (
              <div className="mt-5 space-y-2">
                {sortedTopics.map((topic) => (
                  <article
                    key={topic.id}
                    className={`topic-row group flex items-center gap-3 rounded-xl border px-3 py-3 ${
                      topic.completed
                        ? 'topic-row-completed border-rose-100 bg-rose-50/80'
                        : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/70'
                    } ${animatedTopicId === topic.id ? 'topic-row-just-completed' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggle(topic)}
                      disabled={saving}
                      aria-pressed={topic.completed}
                      aria-label={topic.completed ? t('topics.markIncomplete') : t('topics.markComplete')}
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full border transition-all duration-700 ease-out disabled:opacity-60 motion-reduce:transition-none ${
                        topic.completed
                          ? 'scale-100 border-rose-300 bg-rose-100 text-rose-600'
                          : 'border-slate-300 bg-white text-transparent hover:border-[#789b81] hover:bg-[#f3f7f3]'
                      }`}
                    >
                      {topic.completed ? <Check size={15} strokeWidth={2.5} /> : <Circle size={16} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={`break-words text-xs font-medium transition-all duration-700 ease-out motion-reduce:transition-none ${
                        topic.completed
                          ? 'text-rose-500'
                          : 'text-slate-800'
                      }`}>
                        <span className={`topic-complete-text relative inline-block max-w-full ${topic.completed ? 'is-complete' : ''} ${animatedTopicId === topic.id ? 'animate-strike' : ''}`}>
                          {topic.name}
                        </span>
                      </p>
                      {topic.priority === 'high' && !topic.completed && (
                        <span className="rounded-md bg-[#fff5e5] px-1.5 py-0.5 text-[9px] font-semibold text-[#9a682e]">{t('topics.priorityLabel')}</span>
                      )}
                      </div>
                      {topic.completed && (
                        <p className="mt-1 text-[9px] font-medium text-rose-400">{t('topics.done')}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(topic)}
                      disabled={saving}
                      aria-label={`${t('topics.delete')} ${topic.name}`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-300 opacity-100 transition-colors hover:bg-rose-100 hover:text-rose-600 disabled:opacity-50 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  </article>
                ))}
              </div>
            )}
              </>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
