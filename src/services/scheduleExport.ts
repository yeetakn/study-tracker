import { jsPDF } from 'jspdf'
import type { WeeklySchedule } from '../types/schedule'
import { saveStudyTrackerFile } from './fileSave'
import { registerScheduleFonts } from './pdfFonts'
import {
  SCHEDULE_PALETTE,
  WEEKDAYS,
  formatScheduleTime,
  meetingsForDay,
  timeToMinutes,
  visibleDays,
} from './schedule'

function safeFileName(value: string): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return cleaned || 'haftalik-program'
}

function rgb(hex: string): [number, number, number] {
  const normalized = hex.replace('#', '')
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ]
}

function titleFor(schedule: WeeklySchedule, language: 'tr' | 'en'): string {
  const fallback = language === 'tr' ? 'Haftalık Çalışma Programı' : 'Weekly Study Schedule'
  return schedule.studentName.trim()
    ? `${schedule.studentName.trim()} — ${schedule.title.trim() || fallback}`
    : schedule.title.trim() || fallback
}

export async function exportSchedulePdf(
  schedule: WeeklySchedule,
  language: 'tr' | 'en',
): Promise<string | null> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  await registerScheduleFonts(pdf)

  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 9
  const timeGutter = 13
  const headerHeight = 8
  const chartX = margin + timeGutter
  const chartWidth = pageWidth - margin * 2 - timeGutter
  const dayWidth = chartWidth / visibleDays(schedule).length
  const chartTop = 28
  const plotTop = chartTop + headerHeight
  const plotHeight = pageHeight - plotTop - 12
  const start = timeToMinutes(schedule.startTime)
  const end = timeToMinutes(schedule.endTime)
  const totalMinutes = Math.max(60, end - start)
  const days = visibleDays(schedule)

  pdf.setProperties({
    title: titleFor(schedule, language),
    subject: schedule.term || (language === 'tr' ? 'Haftalık çalışma programı' : 'Weekly study schedule'),
    author: 'Çalışma Defteri',
    creator: 'Çalışma Defteri',
  })

  pdf.setFont('ScheduleHelvetica', 'bold')
  pdf.setFontSize(15)
  pdf.setTextColor(35, 45, 39)
  pdf.text(titleFor(schedule, language), margin, 13)

  if (schedule.term.trim()) {
    pdf.setFont('ScheduleHelvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(105, 113, 107)
    pdf.text(schedule.term.trim(), margin, 19)
  }

  const headerLabels = days.map((day) =>
    language === 'tr' ? WEEKDAYS[day].tr : WEEKDAYS[day].en,
  )
  pdf.setFillColor(244, 245, 243)
  pdf.rect(chartX, chartTop, chartWidth, headerHeight, 'F')
  pdf.setFont('ScheduleHelvetica', 'bold')
  pdf.setFontSize(7.3)
  pdf.setTextColor(65, 74, 68)
  headerLabels.forEach((label, index) => {
    pdf.text(label, chartX + dayWidth * index + dayWidth / 2, chartTop + 5.2, { align: 'center' })
  })

  pdf.setFont('ScheduleHelvetica', 'normal')
  pdf.setFontSize(6.2)
  pdf.setTextColor(119, 126, 120)
  for (let minute = start; minute <= end; minute += 60) {
    const y = plotTop + ((minute - start) / totalMinutes) * plotHeight
    pdf.setDrawColor(220, 223, 220)
    pdf.setLineWidth(0.15)
    pdf.line(chartX, y, chartX + chartWidth, y)
    const hh = Math.floor(minute / 60)
    const mm = minute % 60
    const tick = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    pdf.text(formatScheduleTime(tick, false, language), margin + timeGutter - 2, y + 1.8, { align: 'right' })
  }

  pdf.setDrawColor(216, 220, 216)
  pdf.setLineWidth(0.16)
  for (let index = 0; index <= days.length; index += 1) {
    const x = chartX + dayWidth * index
    pdf.line(x, chartTop, x, plotTop + plotHeight)
  }
  pdf.line(chartX, chartTop, chartX + chartWidth, chartTop)
  pdf.line(chartX, plotTop + plotHeight, chartX + chartWidth, plotTop + plotHeight)

  for (let dayPosition = 0; dayPosition < days.length; dayPosition += 1) {
    const day = days[dayPosition]
    const events = meetingsForDay(schedule.classes, day, start, end)
    events.forEach((event) => {
      const x = chartX + dayPosition * dayWidth + (dayWidth * event.lane) / event.laneCount + 0.8
      const width = dayWidth / event.laneCount - 1.6
      const y = plotTop + ((event.start - start) / totalMinutes) * plotHeight + 0.55
      const height = Math.max(1.8, ((event.end - event.start) / totalMinutes) * plotHeight - 1.1)
      const palette = SCHEDULE_PALETTE.find((item) => item.background === event.classItem.color) ?? SCHEDULE_PALETTE[0]
      const [r, g, b] = rgb(palette.background)
      const [ar, ag, ab] = rgb(palette.accent)

      pdf.setFillColor(r, g, b)
      pdf.setDrawColor(r, g, b)
      pdf.roundedRect(x, y, width, height, 1, 1, 'FD')
      pdf.setFillColor(ar, ag, ab)
      pdf.roundedRect(x, y, Math.min(1.2, width), height, 0.7, 0.7, 'F')

      if (height >= 3.5 && width >= 8) {
        const innerWidth = Math.max(4, width - 3)
        const maxNameLines = Math.max(1, Math.min(3, Math.floor((height - 2.5) / 2.35)))
        pdf.setFont('ScheduleHelvetica', 'bold')
        pdf.setFontSize(width < 22 ? 5.3 : 6.1)
        pdf.setTextColor(51, 61, 54)
        const lines = pdf.splitTextToSize(event.classItem.name, innerWidth).slice(0, maxNameLines)
        pdf.text(lines, x + 2, y + 2.4)

        // Keep a clear visual gap between the class name and its time range.
        // jsPDF positions text by its baseline, so the extra 1.2 mm is intentional.
        const timeY = y + 2.4 + lines.length * 2.7 + 1.2
        if (height >= timeY - y + 1.8) {
          pdf.setFont('ScheduleHelvetica', 'normal')
          pdf.setFontSize(4.9)
          pdf.setTextColor(75, 85, 78)
          const timeText = `${formatScheduleTime(event.meeting.startTime, false, language)}–${formatScheduleTime(event.meeting.endTime, false, language)}`
          pdf.text(timeText, x + 2, timeY, { maxWidth: innerWidth })
        }
      } else {
        pdf.setFont('ScheduleHelvetica', 'bold')
        pdf.setFontSize(4.5)
        pdf.setTextColor(51, 61, 54)
        pdf.text(event.classItem.name, x + 1.3, y + Math.min(height - 0.35, 1.45), { maxWidth: width - 2.2 })
      }
    })
  }

  pdf.setFont('ScheduleHelvetica', 'normal')
  pdf.setFontSize(5.5)
  pdf.setTextColor(145, 150, 145)
  pdf.text(language === 'tr' ? 'Çalışma Defteri' : 'Study Tracker', pageWidth - margin, pageHeight - 5, { align: 'right' })

  const fileDate = new Date().toISOString().slice(0, 10)
  const fileName = `${safeFileName(titleFor(schedule, language))}-${fileDate}.pdf`
  return saveStudyTrackerFile(pdf.output('blob'), fileName, 'Raporlar')
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + width, y, x + width, y + height, r)
  context.arcTo(x + width, y + height, x, y + height, r)
  context.arcTo(x, y + height, x, y, r)
  context.arcTo(x, y, x + width, y, r)
  context.closePath()
}

function wrapCanvasText(
  context: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
): string[] {
  const words = value.split(/\s+/)
  const lines: string[] = []
  let current = ''
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word
    if (current && context.measureText(next).width > maxWidth) {
      lines.push(current)
      current = word
    } else {
      current = next
    }
  })
  if (current) lines.push(current)
  return lines
}

export async function exportSchedulePng(
  schedule: WeeklySchedule,
  language: 'tr' | 'en',
): Promise<string | null> {
  await document.fonts.ready
  await Promise.all([document.fonts.load('400 20px Helvetica'), document.fonts.load('700 20px Helvetica')])
  const canvas = document.createElement('canvas')
  canvas.width = 2480
  canvas.height = 1754
  const context = canvas.getContext('2d')
  if (!context) throw new Error('PNG dışa aktarma için canvas oluşturulamadı.')

  const pageWidth = canvas.width
  const pageHeight = canvas.height
  const margin = 82
  const timeGutter = 100
  const headerHeight = 78
  const chartTop = 230
  const plotTop = chartTop + headerHeight
  const plotHeight = pageHeight - plotTop - 90
  const start = timeToMinutes(schedule.startTime)
  const end = timeToMinutes(schedule.endTime)
  const totalMinutes = Math.max(60, end - start)
  const days = visibleDays(schedule)
  const chartX = margin + timeGutter
  const chartWidth = pageWidth - margin * 2 - timeGutter
  const dayWidth = chartWidth / days.length

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, pageWidth, pageHeight)
  context.fillStyle = '#27342c'
  context.font = '700 48px Helvetica, Arial, sans-serif'
  context.fillText(titleFor(schedule, language), margin, 92)
  if (schedule.term.trim()) {
    context.fillStyle = '#737c75'
    context.font = '400 27px Helvetica, Arial, sans-serif'
    context.fillText(schedule.term.trim(), margin, 143)
  }

  context.fillStyle = '#f3f5f3'
  context.fillRect(chartX, chartTop, chartWidth, headerHeight)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#465149'
  context.font = '700 24px Helvetica, Arial, sans-serif'
  days.forEach((day, index) => {
    const label = language === 'tr' ? WEEKDAYS[day].tr : WEEKDAYS[day].en
    context.fillText(label, chartX + dayWidth * (index + 0.5), chartTop + headerHeight / 2)
  })

  context.textAlign = 'right'
  context.textBaseline = 'middle'
  context.fillStyle = '#838b84'
  context.font = '400 19px Helvetica, Arial, sans-serif'
  for (let minute = start; minute <= end; minute += 60) {
    const y = plotTop + ((minute - start) / totalMinutes) * plotHeight
    const tick = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
    context.fillText(formatScheduleTime(tick, false, language), chartX - 18, y)
    context.strokeStyle = '#dce1dc'
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(chartX, y)
    context.lineTo(chartX + chartWidth, y)
    context.stroke()
  }

  context.strokeStyle = '#d7ddd7'
  context.lineWidth = 2
  for (let index = 0; index <= days.length; index += 1) {
    const x = chartX + dayWidth * index
    context.beginPath()
    context.moveTo(x, chartTop)
    context.lineTo(x, plotTop + plotHeight)
    context.stroke()
  }
  context.beginPath()
  context.moveTo(chartX, chartTop)
  context.lineTo(chartX + chartWidth, chartTop)
  context.moveTo(chartX, plotTop + plotHeight)
  context.lineTo(chartX + chartWidth, plotTop + plotHeight)
  context.stroke()

  days.forEach((day, dayPosition) => {
    meetingsForDay(schedule.classes, day, start, end).forEach((event) => {
      const x = chartX + dayPosition * dayWidth + (dayWidth * event.lane) / event.laneCount + 7
      const width = dayWidth / event.laneCount - 14
      const y = plotTop + ((event.start - start) / totalMinutes) * plotHeight + 4
      const height = Math.max(17, ((event.end - event.start) / totalMinutes) * plotHeight - 8)
      const palette = SCHEDULE_PALETTE.find((item) => item.background === event.classItem.color) ?? SCHEDULE_PALETTE[0]

      roundedRect(context, x, y, width, height, 12)
      context.fillStyle = palette.background
      context.fill()
      context.fillStyle = palette.accent
      roundedRect(context, x, y, 10, height, 5)
      context.fill()

      const padding = 18
      const availableHeight = height - padding
      const titleFontSize = Math.max(14, Math.min(23, dayWidth * 0.065))
      context.font = `700 ${titleFontSize}px Helvetica, Arial, sans-serif`
      context.textAlign = 'left'
      context.textBaseline = 'top'
      context.fillStyle = '#344139'
      const lines = wrapCanvasText(context, event.classItem.name, width - padding * 2)
      const lineHeight = titleFontSize * 1.18
      const maxLines = Math.max(1, Math.floor((availableHeight - 26) / lineHeight))
      lines.slice(0, maxLines).forEach((line, lineIndex) => {
        context.fillText(line, x + padding, y + 11 + lineIndex * lineHeight, width - padding * 2)
      })

      const renderedLineCount = Math.min(lines.length, maxLines)
      const timeTop = y + 22 + renderedLineCount * lineHeight
      // Preserve a noticeable gap after the title and enough room below the time.
      if (height > timeTop - y + 26) {
        context.font = '400 16px Helvetica, Arial, sans-serif'
        context.fillStyle = '#566259'
        context.fillText(
          `${formatScheduleTime(event.meeting.startTime, false, language)}–${formatScheduleTime(event.meeting.endTime, false, language)}`,
          x + padding,
          timeTop,
          width - padding * 2,
        )
      }
    })
  })

  context.fillStyle = '#929a93'
  context.font = '400 16px Helvetica, Arial, sans-serif'
  context.textAlign = 'right'
  context.textBaseline = 'alphabetic'
  context.fillText(language === 'tr' ? 'Çalışma Defteri' : 'Study Tracker', pageWidth - margin, pageHeight - 30)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result)
      else reject(new Error('PNG dosyası oluşturulamadı.'))
    }, 'image/png')
  })
  const fileName = `${safeFileName(titleFor(schedule, language))}-${new Date().toISOString().slice(0, 10)}.png`
  return saveStudyTrackerFile(blob, fileName, 'Raporlar')
}
