import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronDown,
  Clock3,
  FileSpreadsheet,
  Plus,
  Save,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react'
import { useI18n } from '../localization/i18n'
import { getSettings, saveSetting } from '../db/database'
import {
  YKS_DEFAULT_TYT_DATE,
  YKS_EXAM_DATE_SETTING,
  YKS_SUBJECTS,
  calculateYksNet,
  deleteYksMockExam,
  getYksMockExams,
  getYksTestNet,
  saveYksMockExam,
  type YksAnswerCount,
  type YksMockExam,
  type YksSubjectDefinition,
  type YksTest,
} from '../services/yks'

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

type AnswerInputs = Record<string, { correct: string; incorrect: string }>

function todayKey() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function makeEmptyAnswers(): AnswerInputs {
  return Object.fromEntries(
    YKS_SUBJECTS.map((subject) => [subject.id, { correct: '', incorrect: '' }]),
  )
}

function dateFromKey(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = dateFromKey(value)
  return date.getFullYear() === Number(value.slice(0, 4)) &&
    date.getMonth() + 1 === Number(value.slice(5, 7)) &&
    date.getDate() === Number(value.slice(8, 10))
}

function formatDate(value: string, language: 'tr' | 'en') {
  return new Intl.DateTimeFormat(language === 'tr' ? 'tr-TR' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dateFromKey(value))
}

function formatNet(value: number, language: 'tr' | 'en') {
  return new Intl.NumberFormat(language === 'tr' ? 'tr-TR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function dateDifferenceInDays(target: string) {
  if (!isValidDateKey(target)) return 0
  const [year, month, day] = target.split('-').map(Number)
  const targetDate = new Date(year, month - 1, day)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.max(0, Math.ceil((targetDate.getTime() - today.getTime()) / 86_400_000))
}


function NetPill({ value, language }: { value: number; language: 'tr' | 'en' }) {
  return (
    <span className="inline-flex min-w-[58px] items-center justify-center rounded-lg bg-[#edf4ee] px-2 py-1 text-xs font-semibold tabular-nums text-[#315b3d]">
      {formatNet(value, language)}
    </span>
  )
}

function SubjectInputRow({
  subject,
  answer,
  onChange,
  language,
  labels,
}: {
  subject: YksSubjectDefinition
  answer: { correct: string; incorrect: string }
  onChange: (field: 'correct' | 'incorrect', value: string) => void
  language: 'tr' | 'en'
  labels: { correct: string; incorrect: string; questions: string }
}) {
  const correct = answer.correct === '' ? 0 : Number(answer.correct)
  const incorrect = answer.incorrect === '' ? 0 : Number(answer.incorrect)
  const net = calculateYksNet({ correct, incorrect })
  const totalOver = correct + incorrect > subject.questionCount

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_72px_72px_72px] items-center gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_88px_88px_82px] ${totalOver ? 'bg-red-50/70' : ''}`}>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-700">
          {language === 'tr' ? subject.labelTr : subject.labelEn}
        </p>
        <p className="mt-0.5 text-[10px] text-slate-400">
          {subject.questionCount} {labels.questions}
        </p>
      </div>
      <label className="block">
        <span className="sr-only">{labels.correct}</span>
        <input
          aria-label={`${language === 'tr' ? subject.labelTr : subject.labelEn} ${labels.correct}`}
          type="number"
          min="0"
          max={subject.questionCount}
          step="1"
          inputMode="numeric"
          value={answer.correct}
          onChange={(event) => onChange('correct', event.target.value)}
          className={`${inputClass} px-2 py-2 text-center text-xs tabular-nums`}
          placeholder="0"
        />
      </label>
      <label className="block">
        <span className="sr-only">{labels.incorrect}</span>
        <input
          aria-label={`${language === 'tr' ? subject.labelTr : subject.labelEn} ${labels.incorrect}`}
          type="number"
          min="0"
          max={subject.questionCount}
          step="1"
          inputMode="numeric"
          value={answer.incorrect}
          onChange={(event) => onChange('incorrect', event.target.value)}
          className={`${inputClass} px-2 py-2 text-center text-xs tabular-nums`}
          placeholder="0"
        />
      </label>
      <div className="flex justify-end">
        <NetPill value={net} language={language} />
      </div>
    </div>
  )
}

export default function YksPage() {
  const { language, t } = useI18n()
  const [targetDate, setTargetDate] = useState(YKS_DEFAULT_TYT_DATE)
  const [dateSaving, setDateSaving] = useState(false)
  const [examDate, setExamDate] = useState(todayKey())
  const [examName, setExamName] = useState('')
  const [answers, setAnswers] = useState<AnswerInputs>(makeEmptyAnswers)
  const [includedTests, setIncludedTests] = useState<YksTest[]>(['TYT', 'AYT'])
  const [activeTest, setActiveTest] = useState<YksTest>('TYT')
  const [exams, setExams] = useState<YksMockExam[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [settings, savedExams] = await Promise.all([getSettings(), getYksMockExams()])
        if (cancelled) return
        const storedTarget = settings.find((setting) => setting.key === YKS_EXAM_DATE_SETTING)?.value
        if (typeof storedTarget === 'string' && isValidDateKey(storedTarget)) {
          setTargetDate(storedTarget)
        }
        setExams(savedExams)
      } catch {
        if (!cancelled) setError(t('yks.loadError'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [t])

  const currentTotals = useMemo(() => {
    const totals: Record<YksTest, number> = { TYT: 0, AYT: 0, YDT: 0 }
    for (const subject of YKS_SUBJECTS) {
      const answer = answers[subject.id]
      totals[subject.test] += calculateYksNet({
        correct: answer.correct === '' ? 0 : Number(answer.correct),
        incorrect: answer.incorrect === '' ? 0 : Number(answer.incorrect),
      })
    }
    return totals
  }, [answers])

  const invalidSubjects = useMemo(() => YKS_SUBJECTS.filter((subject) => {
    if (!includedTests.includes(subject.test)) return false
    const answer = answers[subject.id]
    const correct = answer.correct === '' ? 0 : Number(answer.correct)
    const incorrect = answer.incorrect === '' ? 0 : Number(answer.incorrect)
    return !Number.isInteger(correct) || !Number.isInteger(incorrect) || correct < 0 || incorrect < 0 || correct + incorrect > subject.questionCount
  }), [answers, includedTests])

  const daysRemaining = dateDifferenceInDays(targetDate)
  const groupedSubjects = YKS_SUBJECTS.filter((subject) => subject.test === activeTest).reduce<Record<string, YksSubjectDefinition[]>>((groups, subject) => {
    const group = language === 'tr' ? subject.groupTr : subject.groupEn
    groups[group] = [...(groups[group] ?? []), subject]
    return groups
  }, {})

  function updateAnswer(subjectId: string, field: 'correct' | 'incorrect', value: string) {
    const normalized = value.replace(/[^0-9]/g, '')
    setAnswers((current) => ({
      ...current,
      [subjectId]: { ...current[subjectId], [field]: normalized },
    }))
    setError('')
    setSuccess('')
  }

  function toggleIncludedTest(test: YksTest) {
    setIncludedTests((current) => current.includes(test)
      ? current.filter((item) => item !== test)
      : [...current, test])
    setError('')
  }

  async function saveTargetDate() {
    if (!isValidDateKey(targetDate)) {
      setError(t('yks.invalidExamDate'))
      return
    }
    setDateSaving(true)
    setError('')
    try {
      await saveSetting(YKS_EXAM_DATE_SETTING, targetDate)
      setSuccess(t('yks.examDateSaved'))
    } catch {
      setError(t('yks.saveError'))
    } finally {
      setDateSaving(false)
    }
  }

  async function saveExam() {
    setError('')
    setSuccess('')
    if (!isValidDateKey(examDate)) {
      setError(t('yks.invalidMockDate'))
      return
    }
    if (includedTests.length === 0) {
      setError(t('yks.chooseAtLeastOneTest'))
      return
    }
    if (invalidSubjects.length > 0) {
      const subject = invalidSubjects[0]
      setError(t('yks.questionLimitError').replace('{subject}', language === 'tr' ? subject.labelTr : subject.labelEn).replace('{count}', String(subject.questionCount)))
      setActiveTest(subject.test)
      return
    }

    setSaving(true)
    try {
      const results: Record<string, YksAnswerCount> = Object.fromEntries(
        YKS_SUBJECTS.map((subject) => {
          const answer = answers[subject.id]
          return [subject.id, {
            correct: answer.correct === '' ? 0 : Number(answer.correct),
            incorrect: answer.incorrect === '' ? 0 : Number(answer.incorrect),
          }]
        }),
      )
      const saved = await saveYksMockExam({
        date: examDate,
        name: examName.trim() || t('yks.defaultMockName'),
        includedTests,
        results,
      })
      setExams((current) => [saved, ...current].sort((a, b) => b.date.localeCompare(a.date)))
      setAnswers(makeEmptyAnswers())
      setExamName('')
      setExamDate(todayKey())
      setIncludedTests(['TYT', 'AYT'])
      setActiveTest('TYT')
      setSuccess(t('yks.mockSaved'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('yks.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function removeExam(exam: YksMockExam) {
    if (!window.confirm(`${exam.name} — ${formatDate(exam.date, language)}\n${t('yks.deleteConfirm')}`)) return
    try {
      await deleteYksMockExam(exam.id)
      setExams((current) => current.filter((item) => item.id !== exam.id))
    } catch {
      setError(t('yks.deleteError'))
    }
  }

  const activeMockCount = exams.length
  const tytResults = exams.filter((exam) => exam.includedTests.includes('TYT')).map((exam) => getYksTestNet(exam, 'TYT'))
  const aytResults = exams.filter((exam) => exam.includedTests.includes('AYT')).map((exam) => getYksTestNet(exam, 'AYT'))
  const bestTyt = tytResults.length ? Math.max(...tytResults) : null
  const bestAyt = aytResults.length ? Math.max(...aytResults) : null

  return (
    <div className="space-y-7">
      <section className="overflow-hidden rounded-3xl bg-[#172438] text-white shadow-sm">
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-center lg:p-8">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.2em] text-[#b7cbbd]">{t('yks.eyebrow')}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{t('yks.title')}</h2>
            <p className="mt-2 max-w-xl text-xs leading-6 text-slate-300">{t('yks.description')}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2"><CalendarDays size={13} />{t('yks.officialDate')}: {t('yks.dateRange')}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2"><Clock3 size={13} />{t('yks.tytFirstDay')}</span>
            </div>
          </div>
          <div className="min-w-[220px] rounded-2xl border border-white/15 bg-white/[0.07] p-5 text-center">
            <p className="text-[10px] font-semibold tracking-[0.18em] text-[#c3d6c8]">{t('yks.countdown')}</p>
            <div className="mt-1 flex items-baseline justify-center gap-2">
              <span className="text-6xl font-semibold leading-none tabular-nums tracking-tight">{daysRemaining}</span>
              <span className="text-sm text-slate-300">{t('yks.days')}</span>
            </div>
            <p className="mt-2 text-xs text-slate-300">{isValidDateKey(targetDate) ? formatDate(targetDate, language) : '—'}</p>
            <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 text-left">
              <input
                aria-label={t('yks.countdownTarget')}
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#22344d] px-2 py-2 text-xs text-white outline-none focus:border-[#b7cbbd]"
              />
              <button type="button" onClick={() => void saveTargetDate()} disabled={dateSaving} title={t('yks.saveTarget')} className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#dcebe0] text-[#244b38] transition hover:bg-white disabled:opacity-60">
                {dateSaving ? <span className="text-xs">…</span> : <Save size={15} />}
              </button>
            </div>
          </div>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {success && <div role="status" className="rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-sm text-[#315b3d]">{success}</div>}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center gap-2 text-slate-500"><FileSpreadsheet size={16} /><span className="text-xs">{t('yks.mockCount')}</span></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{activeMockCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center gap-2 text-slate-500"><Trophy size={16} /><span className="text-xs">{t('yks.bestTyt')}</span></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{bestTyt === null ? '—' : formatNet(bestTyt, language)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center gap-2 text-slate-500"><Target size={16} /><span className="text-xs">{t('yks.bestAyt')}</span></div>
          <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{bestAyt === null ? '—' : formatNet(bestAyt, language)}</p>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400">{t('yks.scoreEntryEyebrow')}</p>
              <h3 className="mt-1 text-base font-semibold text-slate-900">{t('yks.newMock')}</h3>
              <p className="mt-1 text-xs text-slate-500">{t('yks.scoreFormula')}</p>
            </div>
            <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-[10px] font-medium text-[#426b52]">{t('yks.localSave')}</span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr]">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700">{t('yks.mockName')}</span>
              <input value={examName} onChange={(event) => setExamName(event.target.value)} maxLength={100} className={inputClass} placeholder={t('yks.mockNamePlaceholder')} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700">{t('yks.mockDate')}</span>
              <input type="date" value={examDate} onChange={(event) => setExamDate(event.target.value)} className={inputClass} />
            </label>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          <div className="grid grid-cols-3 gap-2">
            {(['TYT', 'AYT', 'YDT'] as YksTest[]).map((test) => {
              const active = activeTest === test
              const included = includedTests.includes(test)
              return (
                <button key={test} type="button" onClick={() => setActiveTest(test)} className={`rounded-xl border px-3 py-3 text-left transition ${active ? 'border-[#7f9c87] bg-[#edf4ee]' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                  <span className={`block text-sm font-semibold ${active ? 'text-[#315b3d]' : 'text-slate-700'}`}>{test}</span>
                  <span className={`mt-1 block text-[10px] ${included ? 'text-[#426b52]' : 'text-slate-400'}`}>{included ? t('yks.included') : t('yks.notIncluded')}</span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f9f6] px-3 py-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={includedTests.includes(activeTest)} onChange={() => toggleIncludedTest(activeTest)} className="size-4 accent-[#315b3d]" />
              {t('yks.includeThisTest')}
            </label>
            <div className="text-right">
              <span className="text-[10px] text-slate-500">{t('yks.totalNet')}</span>
              <p className="text-lg font-semibold tabular-nums text-[#315b3d]">{formatNet(currentTotals[activeTest], language)}</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between px-3 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            <span>{t('yks.testArea')}</span>
            <div className="grid grid-cols-3 gap-2 text-center">
              <span className="w-[72px] sm:w-[88px]">{t('yks.correct')}</span>
              <span className="w-[72px] sm:w-[88px]">{t('yks.incorrect')}</span>
              <span className="w-[72px] sm:w-[82px]">{t('yks.net')}</span>
            </div>
          </div>

          <div className="mt-2 space-y-3">
            {Object.entries(groupedSubjects).map(([group, subjects]) => (
              <div key={group} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="bg-[#f7f9f6] px-3 py-2.5 text-xs font-semibold text-slate-700">{group}</div>
                {subjects.map((subject) => (
                  <SubjectInputRow
                    key={subject.id}
                    subject={subject}
                    answer={answers[subject.id]}
                    onChange={(field, value) => updateAnswer(subject.id, field, value)}
                    language={language}
                    labels={{ correct: t('yks.correct'), incorrect: t('yks.incorrect'), questions: t('yks.questions') }}
                  />
                ))}
              </div>
            ))}
          </div>

          {invalidSubjects.some((subject) => subject.test === activeTest) && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{t('yks.answerLimitHint')}</p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <p className="max-w-xl text-[11px] leading-5 text-slate-500">{t('yks.netExplanation')}</p>
            <button type="button" onClick={() => void saveExam()} disabled={saving || loading || invalidSubjects.length > 0 || includedTests.length === 0} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#244b38] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50">
              <Plus size={15} />{saving ? t('yks.saving') : t('yks.saveMock')}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400">{t('yks.historyEyebrow')}</p>
            <h3 className="mt-1 text-base font-semibold text-slate-900">{t('yks.mockHistory')}</h3>
          </div>
          <span className="text-xs text-slate-500">{exams.length} {t('yks.mockCountUnit')}</span>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">{t('yks.loading')}</div>
        ) : exams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-[#edf4ee] text-[#426b52]"><FileSpreadsheet size={20} /></div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{t('yks.emptyTitle')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('yks.emptyDescription')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {exams.map((exam) => (
              <details key={exam.id} className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]"><FileSpreadsheet size={18} /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{exam.name}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{formatDate(exam.date, language)} · {exam.includedTests.join(' / ')}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-right">
                    {(['TYT', 'AYT', 'YDT'] as YksTest[]).map((test) => (
                      <div key={test}>
                        <p className="text-[9px] font-semibold text-slate-400">{test}</p>
                        <p className="mt-0.5 text-xs font-semibold tabular-nums text-slate-800">{exam.includedTests.includes(test) ? formatNet(getYksTestNet(exam, test), language) : '—'}</p>
                      </div>
                    ))}
                  </div>
                  <ChevronDown size={16} className="ml-1 text-slate-400 transition group-open:rotate-180" />
                </summary>
                <div className="border-t border-slate-100 bg-[#fbfcfa] p-4 sm:p-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(['TYT', 'AYT', 'YDT'] as YksTest[]).filter((test) => exam.includedTests.includes(test)).map((test) => (
                      <div key={test} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <div className="flex items-center justify-between bg-[#f2f6f1] px-3 py-2.5">
                          <span className="text-xs font-semibold text-slate-800">{test}</span>
                          <NetPill value={getYksTestNet(exam, test)} language={language} />
                        </div>
                        <div className="divide-y divide-slate-100">
                          {YKS_SUBJECTS.filter((subject) => subject.test === test).map((subject) => {
                            const result = exam.results[subject.id] ?? { correct: 0, incorrect: 0 }
                            return (
                              <div key={subject.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                                <span className="min-w-0 truncate text-slate-600">{language === 'tr' ? subject.labelTr : subject.labelEn}</span>
                                <span className="shrink-0 tabular-nums text-slate-500">{result.correct}D · {result.incorrect}Y</span>
                                <span className="w-12 shrink-0 text-right font-semibold tabular-nums text-slate-800">{formatNet(calculateYksNet(result), language)}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex justify-end">
                    <button type="button" onClick={() => void removeExam(exam)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50"><Trash2 size={14} />{t('yks.deleteMock')}</button>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <p className="text-[11px] leading-5 text-slate-400">{t('yks.methodNotice')}</p>
    </div>
  )
}
