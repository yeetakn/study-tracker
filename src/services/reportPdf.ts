import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Category, StudyRecord, Subject } from '../types/study'
import type { Resource } from '../types/resource'
import type { TranslationKey } from '../localization/i18n'
import { formatDateKeyDisplay, formatDateTimeDisplay, numberLocale } from '../utils/datetime'
import { formatNet } from '../utils/format'
import { saveStudyTrackerFile } from './fileSave'
import { registerReportFonts } from './pdfFonts'
import { getYksTestNet, type YksMockExam } from './yks'

export interface ReportPdfOptions {
  reportTitle: string
  rangeDescription: string
  startDate: string
  endDate: string
  language: 'tr' | 'en'
  records: StudyRecord[]
  subjects: Subject[]
  categories: Category[]
  resources: Resource[]
  yksExams: YksMockExam[]
  monthlyNote: string
  includeNotes: boolean
  t: (key: TranslationKey) => string
}

function dateLabel(value: string, language: 'tr' | 'en') {
  return formatDateKeyDisplay(value, language)
}

/**
 * Builds the report PDF (metrics, monthly reflection, subject summary, YKS
 * results and detailed records) and saves it via the shared file helper.
 * Returns the saved path on desktop, or null when the browser download flow
 * was used.
 */
export async function exportReportPdf(
  options: ReportPdfOptions,
): Promise<string | null> {
  const {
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
  } = options

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  await registerReportFonts(pdf)

  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 14
  const numberLocaleString = numberLocale(language)
  const generatedAt = formatDateTimeDisplay(new Date(), language)

  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]))
  const categoryNameById = new Map(
    categories.map((category) => [category.id, category.name]),
  )
  const resourceNameById = new Map(
    resources.map((resource) => [resource.id, resource.name]),
  )
  const categoryLabelForSubject = (subject?: Subject) =>
    subject?.categoryId
      ? categoryNameById.get(subject.categoryId) ?? t('reports.uncategorized')
      : t('reports.uncategorized')

  const activeStudyDayCount = new Set(records.map((record) => record.date)).size
  const totalQuestions = records.reduce(
    (sum, record) => sum + record.questionCount,
    0,
  )
  const subjectSummary = subjects
    .map((subject) => ({
      subject,
      questions: records
        .filter((record) => record.subjectId === subject.id)
        .reduce((sum, record) => sum + record.questionCount, 0),
    }))
    .filter((item) => item.questions > 0)
    .sort((a, b) => b.questions - a.questions)

  pdf.setProperties({
    title: reportTitle,
    subject: rangeDescription,
    author: 'Çalışma Defteri',
    creator: 'Çalışma Defteri',
  })

  pdf.setFont('Roboto', 'bold')
  pdf.setFontSize(19)
  pdf.setTextColor(23, 36, 56)
  pdf.text(reportTitle, margin, 17)

  pdf.setFont('Roboto', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(95, 106, 119)
  pdf.text(`${t('reports.dateRange')}: ${rangeDescription}`, margin, 24)
  pdf.text(`${t('reports.generatedDate')}: ${generatedAt}`, pageWidth - margin, 24, {
    align: 'right',
  })

  const metrics = [
    { label: t('reports.totalQuestions'), value: totalQuestions },
    { label: t('reports.subjectCount'), value: subjectSummary.length },
    { label: t('reports.recordCount'), value: records.length },
    { label: t('reports.studyDays'), value: activeStudyDayCount },
  ]

  const gap = 4
  const cardY = 30
  const cardHeight = 21
  const cardWidth = (pageWidth - margin * 2 - gap * 3) / 4

  metrics.forEach((metric, index) => {
    const x = margin + index * (cardWidth + gap)

    pdf.setDrawColor(225, 231, 226)
    pdf.setFillColor(246, 248, 246)
    pdf.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD')

    pdf.setFont('Roboto', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(95, 106, 119)
    pdf.text(metric.label, x + 4, cardY + 7)

    pdf.setFont('Roboto', 'bold')
    pdf.setFontSize(14)
    pdf.setTextColor(36, 75, 56)
    pdf.text(
      metric.value.toLocaleString(numberLocaleString),
      x + 4,
      cardY + 16,
    )
  })

  let contentStartY = 59
  if (monthlyNote.trim()) {
    const noteLines = pdf.splitTextToSize(monthlyNote.trim(), pageWidth - margin * 2 - 10) as string[]
    const noteBoxHeight = Math.max(17, noteLines.length * 4.2 + 10)
    if (contentStartY + noteBoxHeight > pageHeight - 20) {
      pdf.addPage()
      contentStartY = 18
    }
    pdf.setFont('Roboto', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(23, 36, 56)
    pdf.text(t('reports.monthlyReflection'), margin, contentStartY)
    pdf.setDrawColor(225, 231, 226)
    pdf.setFillColor(248, 250, 247)
    pdf.roundedRect(margin, contentStartY + 3, pageWidth - margin * 2, noteBoxHeight, 2, 2, 'FD')
    pdf.setFont('Roboto', 'normal')
    pdf.setFontSize(8.5)
    pdf.setTextColor(55, 65, 75)
    pdf.text(noteLines, margin + 5, contentStartY + 10)
    contentStartY += noteBoxHeight + 10
  }

  if (contentStartY > pageHeight - 35) {
    pdf.addPage()
    contentStartY = 18
  }
  pdf.setFont('Roboto', 'bold')
  pdf.setFontSize(11)
  pdf.setTextColor(23, 36, 56)
  pdf.text(t('reports.subjectSummary'), margin, contentStartY)

  autoTable(pdf, {
    startY: contentStartY + 4,
    margin: { left: margin, right: margin, bottom: 17 },
    tableWidth: 132,
    head: [[t('reports.subject'), t('reports.category'), t('reports.questions')]],
    body: subjectSummary.length
      ? subjectSummary.map(({ subject, questions }) => [
          subject.name,
          categoryLabelForSubject(subject),
          questions.toLocaleString(numberLocaleString),
        ])
      : [['—', '—', '0']],
    theme: 'grid',
    styles: {
      font: 'Roboto',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [45, 55, 65],
      lineColor: [225, 231, 226],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: {
      font: 'Roboto',
      fontStyle: 'bold',
      fillColor: [23, 36, 56],
      textColor: [255, 255, 255],
    },
    columnStyles: {
      0: { cellWidth: 64 },
      1: { cellWidth: 30 },
      2: { cellWidth: 30, halign: 'right' },
    },
  })

  const pdfWithTable = pdf as jsPDF & {
    lastAutoTable?: { finalY: number }
  }
  const summaryBottom = pdfWithTable.lastAutoTable?.finalY ?? contentStartY + 24
  let sectionBottom = summaryBottom

  if (yksExams.length > 0) {
    let yksHeadingY = sectionBottom + 9
    if (yksHeadingY > pageHeight - 28) {
      pdf.addPage()
      yksHeadingY = 18
    }
    pdf.setFont('Roboto', 'bold')
    pdf.setFontSize(11)
    pdf.setTextColor(23, 36, 56)
    pdf.text(t('reports.yksResults'), margin, yksHeadingY)
    autoTable(pdf, {
      startY: yksHeadingY + 4,
      margin: { left: margin, right: margin, bottom: 17 },
      head: [[t('reports.date'), t('reports.mockName'), t('reports.tytNet'), t('reports.aytNet'), t('reports.ydtNet')]],
      body: yksExams.map((exam) => [
        dateLabel(exam.date, language),
        exam.name,
        exam.includedTests.includes('TYT') ? formatNet(getYksTestNet(exam, 'TYT'), language) : '—',
        exam.includedTests.includes('AYT') ? formatNet(getYksTestNet(exam, 'AYT'), language) : '—',
        exam.includedTests.includes('YDT') ? formatNet(getYksTestNet(exam, 'YDT'), language) : '—',
      ]),
      theme: 'striped',
      styles: { font: 'Roboto', fontSize: 8, cellPadding: 2.5, textColor: [45, 55, 65], lineColor: [225, 231, 226], lineWidth: 0.15 },
      headStyles: { font: 'Roboto', fontStyle: 'bold', fillColor: [23, 36, 56], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [247, 249, 247] },
    })
    sectionBottom = pdfWithTable.lastAutoTable?.finalY ?? yksHeadingY + 22
  }

  let detailsHeadingY = sectionBottom + 10
  if (detailsHeadingY > pageHeight - 24) {
    pdf.addPage()
    detailsHeadingY = 18
  }
  pdf.setFont('Roboto', 'bold')
  pdf.setFontSize(11)
  pdf.setTextColor(23, 36, 56)
  pdf.text(t('reports.detailedRecords'), margin, detailsHeadingY)

  const detailHeaders = [
    t('reports.date'), t('reports.category'), t('reports.subject'), t('reports.topicSource'), t('reports.questions'), t('reports.correct'), t('reports.incorrect'), t('reports.blank'), t('reports.resource'),
  ]

  if (includeNotes) detailHeaders.push(t('reports.notes'))

  const detailRows = records.length
    ? records.map((record) => {
        const topicAndSource = record.source
          ? `${record.topic}\n${t('reports.source')}: ${record.source}`
          : record.topic

        const row = [
          dateLabel(record.date, language),
          categoryLabelForSubject(subjectById.get(record.subjectId)),
          subjectById.get(record.subjectId)?.name ?? t('reports.unknownSubject'),
          topicAndSource,
          record.questionCount.toLocaleString(numberLocaleString),
          record.correctCount === undefined
            ? '—'
            : String(record.correctCount),
          record.incorrectCount === undefined
            ? '—'
            : String(record.incorrectCount),
          record.blankCount === undefined
            ? '—'
            : String(record.blankCount),
          record.resourceId ? resourceNameById.get(record.resourceId) ?? '—' : '—',
        ]

        if (includeNotes) row.push(record.notes || '—')

        return row
      })
    : [
        [
          '—',
          '—',
          '—',
          t('reports.noRecordsInRange'),
          '0',
          '—',
          '—',
          '—',
          '—',
          ...(includeNotes ? ['—'] : []),
        ],
      ]

  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'right' }> = {
    0: { cellWidth: 24 },
    1: { cellWidth: 28 },
    2: { cellWidth: 32 },
    3: { cellWidth: includeNotes ? 44 : 84 },
    4: { cellWidth: 15, halign: 'right' },
    5: { cellWidth: 16, halign: 'right' },
    6: { cellWidth: 16, halign: 'right' },
    7: { cellWidth: 14, halign: 'right' },
    8: { cellWidth: includeNotes ? 30 : 40 },
  }

  if (includeNotes) columnStyles[9] = { cellWidth: 44 }

  autoTable(pdf, {
    startY: detailsHeadingY + 4,
    margin: { left: margin, right: margin, bottom: 17 },
    head: [detailHeaders],
    body: detailRows,
    theme: 'striped',
    showHead: 'everyPage',
    styles: {
      font: 'Roboto',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [45, 55, 65],
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      font: 'Roboto',
      fontStyle: 'bold',
      fillColor: [23, 36, 56],
      textColor: [255, 255, 255],
    },
    alternateRowStyles: {
      fillColor: [247, 249, 247],
    },
    columnStyles,
  })

  const pageCount = pdf.getNumberOfPages()

  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page)
    pdf.setFont('Roboto', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(125, 132, 140)
    pdf.text(
      `Çalışma Defteri · Rapor tarihi: ${generatedAt}`,
      margin,
      pageHeight - 7,
    )
    pdf.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 7, {
      align: 'right',
    })
  }

  const fileName = `${language === 'tr' ? 'calisma-raporu' : 'study-report'}-${startDate}-${endDate}.pdf`
  return saveStudyTrackerFile(pdf.output('blob'), fileName, 'Raporlar')
}
