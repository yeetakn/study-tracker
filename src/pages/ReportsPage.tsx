
import { useEffect, useMemo, useState } from 'react'
import {
  endOfMonth,
  endOfWeek,
  startOfMonth,
  startOfWeek,
  subDays,
} from 'date-fns'
import { useI18n } from '../localization/i18n'
import { FileText, Printer, Save } from 'lucide-react'
import {
  getStudyRecordsForDateRange,
  getCategories,
  getResources,
  getSubjects,
  getSettings,
  saveSetting,
} from '../db/database'
import type { Category, Subject, StudyRecord } from '../types/study'
import type { Resource } from '../types/resource'
import { summarizeRecords } from '../services/analytics'
import { getYksMockExams, getYksTestNet, type YksMockExam } from '../services/yks'
import { errorMessage } from '../utils/errors'
import { dateKey, formatDateKeyDisplay } from '../utils/datetime'
import { formatNet as formatNetScore } from '../utils/format'
import TurkishDateInput from '../components/TurkishDateInput'

type ReportType = 'daily' | 'weekly' | 'fortnightly' | 'monthly' | 'custom'

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#789f82] focus:ring-2 focus:ring-[#789f82]/15'

function dateLabel(value: string, language: 'tr' | 'en') {
  return formatDateKeyDisplay(value, language)
}

function getPresetRange(type: ReportType, today = new Date()) {
  switch (type) {
    case 'daily':
      return { start: today, end: today }

    case 'weekly':
      return {
        start: startOfWeek(today, { weekStartsOn: 1 }),
        end: endOfWeek(today, { weekStartsOn: 1 }),
      }

    case 'fortnightly':
      return {
        start: startOfWeek(subDays(today, 7), { weekStartsOn: 1 }),
        end: endOfWeek(today, { weekStartsOn: 1 }),
      }

    case 'monthly':
      return {
        start: startOfMonth(today),
        end: endOfMonth(today),
      }

    case 'custom':
      return {
        start: startOfMonth(today),
        end: today,
      }
  }
}

function getReportTitle(type: ReportType, t: (key: import('../localization/i18n').TranslationKey) => string) {
  const titles: Record<ReportType, import('../localization/i18n').TranslationKey> = {
    daily: 'reports.titleDaily', weekly: 'reports.titleWeekly',
    fortnightly: 'reports.titleFortnightly', monthly: 'reports.titleMonthly', custom: 'reports.titleCustom',
  }
  return t(titles[type])
}

interface ReportsPageProps {
  onNavigate?: (page: 'calendar') => void
}

export default function ReportsPage({ onNavigate }: ReportsPageProps) {
  const { language, t } = useI18n()
  const today = new Date()
  const initialRange = getPresetRange('monthly', today)

  const [reportType, setReportType] = useState<ReportType>('monthly')
  const [startDate, setStartDate] = useState(dateKey(initialRange.start))
  const [endDate, setEndDate] = useState(dateKey(initialRange.end))
  const [includeNotes, setIncludeNotes] = useState(false)

  const [records, setRecords] = useState<StudyRecord[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [resources, setResources] = useState<Resource[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const validRange =
    Boolean(startDate && endDate) && startDate <= endDate
  const isSingleMonthRange = validRange && startDate.slice(0, 7) === endDate.slice(0, 7)
  const noteMonthKey = isSingleMonthRange ? `reports.monthlyNote.${startDate.slice(0, 7)}` : ''

  const [monthlyNote, setMonthlyNote] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [yksExams, setYksExams] = useState<YksMockExam[]>([])

  useEffect(() => {
    let cancelled = false

    async function loadReportData() {
      setLoading(true)
      setError('')
      setSuccess('')

      if (!validRange) {
        setRecords([])
        setYksExams([])
        setMonthlyNote('')
        setLoading(false)
        setError(t('reports.invalidRange'))
        return
      }

      try {
        const [loadedRecords, loadedSubjects, loadedCategories, loadedYksExams, loadedResources, settings] = await Promise.all([
          getStudyRecordsForDateRange(startDate, endDate),
          getSubjects(),
          getCategories(),
          getYksMockExams(),
          getResources(),
          getSettings(),
        ])

        if (cancelled) return

        loadedRecords.sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.createdAt.localeCompare(b.createdAt),
        )

        setRecords(loadedRecords)
        setSubjects(loadedSubjects)
        setCategories(loadedCategories)
        setResources(loadedResources)
        setYksExams(loadedYksExams.filter((exam) => exam.date >= startDate && exam.date <= endDate).sort((a, b) => a.date.localeCompare(b.date)))
        const savedNote = noteMonthKey ? settings.find((setting) => setting.key === noteMonthKey)?.value : ''
        setMonthlyNote(typeof savedNote === 'string' ? savedNote : '')
      } catch (caught) {
        if (!cancelled) setError(errorMessage(caught, t('reports.genericError')))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadReportData()

    return () => {
      cancelled = true
    }
  }, [startDate, endDate, validRange, noteMonthKey, t])

  function selectReportType(nextType: ReportType) {
    setReportType(nextType)
    setSuccess('')
    setError('')

    if (nextType !== 'custom') {
      const range = getPresetRange(nextType)
      setStartDate(dateKey(range.start))
      setEndDate(dateKey(range.end))
    }
  }

  function editStartDate(value: string) {
    setStartDate(value)
    setReportType('custom')
  }

  function editEndDate(value: string) {
    setEndDate(value)
    setReportType('custom')
  }

  async function saveMonthlyNote() {
    if (!noteMonthKey) return
    setNoteSaving(true)
    setError('')
    setSuccess('')
    try {
      await saveSetting(noteMonthKey, monthlyNote.trim())
      setSuccess(t('reports.reflectionSaved'))
    } catch {
      setError(t('reports.reflectionSaveError'))
    } finally {
      setNoteSaving(false)
    }
  }

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  )
  const categoryNameById = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  )
  const resourceNameById = useMemo(
    () => new Map(resources.map((resource) => [resource.id, resource.name])),
    [resources],
  )
  const categoryLabelForSubject = (subject?: Subject) =>
    subject?.categoryId ? categoryNameById.get(subject.categoryId) ?? t('reports.uncategorized') : t('reports.uncategorized')
  const recordMetrics = useMemo(() => summarizeRecords(records), [records])
  const activeStudyDayCount = recordMetrics.studyDays
  const totalQuestions = recordMetrics.totalQuestions

  const subjectSummary = useMemo(() => {
    const totals = new Map<string, number>()
    for (const record of records) {
      totals.set(record.subjectId, (totals.get(record.subjectId) ?? 0) + record.questionCount)
    }
    return subjects
      .map((subject) => ({ subject, questions: totals.get(subject.id) ?? 0 }))
      .filter((item) => item.questions > 0)
      .sort((a, b) => b.questions - a.questions)
  }, [records, subjects])

  const reportTitle = getReportTitle(reportType, t)
  const rangeDescription =
    validRange
      ? `${dateLabel(startDate, language)} – ${dateLabel(endDate, language)}`
      : t('reports.invalidDateRange')

  async function downloadPdf() {
    if (!validRange) {
      setError(t('reports.selectValidRange'))
      return
    }

    setGenerating(true)
    setError('')
    setSuccess('')

    try {
      const { exportReportPdf } = await import('../services/reportPdf')
      const savedPath = await exportReportPdf({
        reportTitle,
        rangeDescription,
        startDate,
        endDate,
        language,
        records,
        subjects,
        categories,
        resources,
        yksExams,
        monthlyNote,
        includeNotes,
        t,
      })
      setSuccess(savedPath ? `${t('reports.pdfSuccess')}\n${savedPath}` : t('reports.pdfSuccess'))
    } catch (caught) {
      setError(errorMessage(caught, t('reports.genericError')))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-7">
      <section>
        <h2 className="text-base font-semibold text-slate-900">
          {t('reports.pageTitle')}
        </h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {t('reports.pageDescription')}
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="whitespace-pre-line break-all rounded-xl border border-[#d5e5d8] bg-[#eef5ef] px-4 py-3 text-sm text-[#315b3d]"
        >
          {success}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4ee] text-[#426b52]">
            <FileText size={19} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {t('reports.settingsTitle')}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {t('reports.settingsDescription')}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="report-type" className="text-xs font-medium text-slate-700">
              {t('reports.reportType')}
            </label>
            <select
              id="report-type"
              value={reportType}
              onChange={(event) =>
                selectReportType(event.target.value as ReportType)
              }
              className={`${inputClass} mt-1.5`}
            >
              <option value="daily">{t('reports.daily')}</option>
              <option value="weekly">{t('reports.weekly')}</option>
              <option value="fortnightly">{t('reports.fortnightly')}</option>
              <option value="monthly">{t('reports.monthly')}</option>
              <option value="custom">{t('reports.custom')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="report-start" className="text-xs font-medium text-slate-700">
              {t('reports.startDate')}
            </label>
            <TurkishDateInput
              id="report-start"
              value={startDate}
              onChange={editStartDate}
              className={`${inputClass} mt-1.5`}
              required
            />
          </div>

          <div>
            <label htmlFor="report-end" className="text-xs font-medium text-slate-700">
              {t('reports.endDate')}
            </label>
            <TurkishDateInput
              id="report-end"
              value={endDate}
              onChange={editEndDate}
              className={`${inputClass} mt-1.5`}
              required
            />
          </div>
        </div>

        <label className="mt-5 flex items-start gap-2.5 text-xs leading-5 text-slate-600">
          <input
            type="checkbox"
            checked={includeNotes}
            onChange={(event) => setIncludeNotes(event.target.checked)}
            className="mt-0.5 accent-[#315b3d]"
          />
          {t('reports.includeNotes')}
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => void downloadPdf()}
            disabled={loading || generating || !validRange}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#244b38] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save size={16} />
            {generating ? t('reports.generating') : t('reports.downloadPdf')}
          </button>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer size={15} />
              {t('reports.backToCalendar')}
            </button>
          )}

          <span className="text-xs text-slate-500">
            {loading ? t('reports.loadingRecords') : `${records.length} ${t('reports.recordsFound')}`}
          </span>
        </div>
      </section>

      {noteMonthKey && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f4eee8] text-[#9a7058]">
              <FileText size={19} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{t('reports.monthlyReflection')}</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">{t('reports.monthlyReflectionDescription')}</p>
            </div>
          </div>
          <textarea
            value={monthlyNote}
            onChange={(event) => setMonthlyNote(event.target.value)}
            maxLength={3000}
            rows={5}
            placeholder={t('reports.monthlyReflectionPlaceholder')}
            className={`${inputClass} mt-4 min-h-[120px] resize-y leading-6`}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-400">{t('reports.reflectionIncluded')} · {monthlyNote.length}/3000</p>
            <button type="button" onClick={() => void saveMonthlyNote()} disabled={noteSaving || loading} className="inline-flex items-center gap-2 rounded-xl bg-[#244b38] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#193b2a] disabled:cursor-not-allowed disabled:opacity-50">
              <Save size={14} />{noteSaving ? t('reports.savingReflection') : t('reports.saveReflection')}
            </button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <p className="text-[10px] font-semibold tracking-[0.15em] text-slate-400">
            {t('reports.preview')}
          </p>
          <h3 className="mt-1.5 text-base font-semibold text-slate-900">
            {reportTitle}
          </h3>
          <p className="mt-1 text-xs text-slate-500">{rangeDescription}</p>
        </div>

        {monthlyNote.trim() && (
          <div className="mx-4 mt-4 rounded-xl border border-[#e7e0d8] bg-[#fbf8f4] p-4 sm:mx-6">
            <h4 className="text-xs font-semibold text-slate-800">{t('reports.monthlyReflection')}</h4>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-600">{monthlyNote}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-6">
          {[
            { label: t('reports.totalQuestions'), value: totalQuestions },
            { label: t('reports.subjectCount'), value: subjectSummary.length },
            { label: t('reports.recordCount'), value: records.length },
            { label: t('reports.studyDays'), value: activeStudyDayCount },
          ].map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl border border-slate-200/80 bg-[#fafbf9] p-4"
            >
              <p className="text-[11px] text-slate-500">{metric.label}</p>
              <p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">
                {loading ? '…' : metric.value.toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
              </p>
            </div>
          ))}
        </div>

        <div className="px-4 pb-6 sm:px-6">
          <h4 className="text-sm font-semibold text-slate-900">
            {t('reports.subjectTotals')}
          </h4>

          {subjectSummary.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              {loading
                ? t('reports.loadingRecords')
                : t('reports.noRecordsInRange')}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[360px] text-left text-xs">
                <thead className="bg-[#172438] text-white">
                  <tr>
                    <th className="px-4 py-3 font-medium">{t('reports.subject')}</th>
                    <th className="px-4 py-3 font-medium">{t('reports.category')}</th>
                    <th className="px-4 py-3 text-right font-medium">{t('reports.questions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjectSummary.map(({ subject, questions }) => (
                    <tr key={subject.id}>
                      <td className="px-4 py-3 text-slate-800">{subject.name}</td>
                      <td className="px-4 py-3 text-slate-600">{categoryLabelForSubject(subject)}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-800">
                        {questions.toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-7">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900">{t('reports.yksResults')}</h4>
              <span className="text-[11px] text-slate-400">{yksExams.length} {t('yks.mockCountUnit')}</span>
            </div>
            {yksExams.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">{t('reports.noYksResults')}</p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="bg-[#172438] text-white">
                    <tr>
                      <th className="px-4 py-3 font-medium">{t('reports.date')}</th>
                      <th className="px-4 py-3 font-medium">{t('reports.mockName')}</th>
                      <th className="px-4 py-3 text-right font-medium">{t('reports.tytNet')}</th>
                      <th className="px-4 py-3 text-right font-medium">{t('reports.aytNet')}</th>
                      <th className="px-4 py-3 text-right font-medium">{t('reports.ydtNet')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {yksExams.map((exam) => (
                      <tr key={exam.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{dateLabel(exam.date, language)}</td>
                        <td className="px-4 py-3 font-medium text-slate-800">{exam.name}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{exam.includedTests.includes('TYT') ? formatNetScore(getYksTestNet(exam, 'TYT'), language) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{exam.includedTests.includes('AYT') ? formatNetScore(getYksTestNet(exam, 'AYT'), language) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{exam.includedTests.includes('YDT') ? formatNetScore(getYksTestNet(exam, 'YDT'), language) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                {t('reports.detailedRecords')}
              </h4>
              <p className="mt-1 text-xs text-slate-500">
                {t('reports.detailDescription')}
                {includeNotes ? ', notlar' : ''}.
              </p>
            </div>
            <span className="text-[11px] text-slate-400">
              {records.length} {t('reports.rows')}
            </span>
          </div>

          {records.length === 0 && !loading ? (
            <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              {t('reports.noDetailedRecords')}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[1000px] text-left text-xs">
                <thead className="bg-[#172438] text-white">
                  <tr>
                    <th className="px-3 py-3 font-medium">{t('reports.date')}</th>
                    <th className="px-3 py-3 font-medium">{t('reports.category')}</th>
                    <th className="px-3 py-3 font-medium">{t('reports.subject')}</th>
                    <th className="px-3 py-3 font-medium">{t('reports.topicSource')}</th>
                    <th className="px-3 py-3 text-right font-medium">{t('reports.questions')}</th>
                    <th className="px-3 py-3 text-right font-medium">{t('reports.correct')}</th>
                    <th className="px-3 py-3 text-right font-medium">{t('reports.incorrect')}</th>
                    <th className="px-3 py-3 text-right font-medium">{t('reports.blank')}</th>
                    <th className="px-3 py-3 font-medium">{t('reports.resource')}</th>
                    {includeNotes && (
                      <th className="px-3 py-3 font-medium">{t('reports.notes')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                        {record.date}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{categoryLabelForSubject(subjectById.get(record.subjectId))}</td>
                      <td className="px-3 py-3 text-slate-700">
                        {subjectById.get(record.subjectId)?.name ?? t('reports.unknownSubject')}
                      </td>
                      <td className="max-w-[260px] whitespace-pre-wrap px-3 py-3 text-slate-700">
                        {record.topic}
                        {record.source && (
                          <span className="mt-1 block text-[10px] text-slate-400">
                            {record.source}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-800">
                        {record.questionCount}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {record.correctCount ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {record.incorrectCount ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {record.blankCount ?? '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {record.resourceId ? resourceNameById.get(record.resourceId) ?? '—' : '—'}
                      </td>
                      {includeNotes && (
                        <td className="max-w-[220px] whitespace-pre-wrap px-3 py-3 text-slate-600">
                          {record.notes || '—'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-4 text-[10px] leading-5 text-slate-400">
            {t('reports.previewNotice1')}
            {t('reports.previewNotice2')}
          </p>
        </div>
      </section>
    </div>
  )
}
