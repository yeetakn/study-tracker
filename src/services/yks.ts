import { deleteSetting, getSettings, saveSetting } from '../db/database'

export type YksTest = 'TYT' | 'AYT' | 'YDT'

export interface YksSubjectDefinition {
  id: string
  test: YksTest
  groupTr: string
  groupEn: string
  labelTr: string
  labelEn: string
  questionCount: number
}

export interface YksAnswerCount {
  correct: number
  incorrect: number
}

export interface YksMockExam {
  id: string
  date: string
  name: string
  includedTests: YksTest[]
  results: Record<string, YksAnswerCount>
  createdAt: string
}

export const YKS_EXAM_DATE_SETTING = 'yks.examDate'
export const YKS_MOCK_EXAM_PREFIX = 'yks.mockExam.'
export const YKS_DEFAULT_TYT_DATE = '2027-06-19'

// Test areas and question counts follow the user's supplied 2027 YKS
// calculator snapshot. Nets use the ÖSYM raw-score formula: correct - wrong / 4.
export const YKS_SUBJECTS: YksSubjectDefinition[] = [
  { id: 'tyt-turkish', test: 'TYT', groupTr: 'TYT', groupEn: 'TYT', labelTr: 'Türkçe', labelEn: 'Turkish', questionCount: 40 },
  { id: 'tyt-social', test: 'TYT', groupTr: 'TYT', groupEn: 'TYT', labelTr: 'Sosyal Bilimler', labelEn: 'Social Sciences', questionCount: 20 },
  { id: 'tyt-math', test: 'TYT', groupTr: 'TYT', groupEn: 'TYT', labelTr: 'Temel Matematik', labelEn: 'Basic Mathematics', questionCount: 40 },
  { id: 'tyt-science', test: 'TYT', groupTr: 'TYT', groupEn: 'TYT', labelTr: 'Fen Bilimleri', labelEn: 'Science', questionCount: 20 },

  { id: 'ayt-literature', test: 'AYT', groupTr: 'Türk Dili ve Edebiyatı – Sosyal Bilimler-1', groupEn: 'Turkish Literature – Social Sciences-1', labelTr: 'Türk Dili ve Edebiyatı', labelEn: 'Turkish Language and Literature', questionCount: 24 },
  { id: 'ayt-history-1', test: 'AYT', groupTr: 'Türk Dili ve Edebiyatı – Sosyal Bilimler-1', groupEn: 'Turkish Literature – Social Sciences-1', labelTr: 'Tarih-1', labelEn: 'History-1', questionCount: 10 },
  { id: 'ayt-geography-1', test: 'AYT', groupTr: 'Türk Dili ve Edebiyatı – Sosyal Bilimler-1', groupEn: 'Turkish Literature – Social Sciences-1', labelTr: 'Coğrafya-1', labelEn: 'Geography-1', questionCount: 6 },
  { id: 'ayt-history-2', test: 'AYT', groupTr: 'Sosyal Bilimler-2', groupEn: 'Social Sciences-2', labelTr: 'Tarih-2', labelEn: 'History-2', questionCount: 11 },
  { id: 'ayt-geography-2', test: 'AYT', groupTr: 'Sosyal Bilimler-2', groupEn: 'Social Sciences-2', labelTr: 'Coğrafya-2', labelEn: 'Geography-2', questionCount: 11 },
  { id: 'ayt-philosophy', test: 'AYT', groupTr: 'Sosyal Bilimler-2', groupEn: 'Social Sciences-2', labelTr: 'Felsefe Grubu', labelEn: 'Philosophy Group', questionCount: 12 },
  { id: 'ayt-religion', test: 'AYT', groupTr: 'Sosyal Bilimler-2', groupEn: 'Social Sciences-2', labelTr: 'Din Kültürü / İlave Felsefe', labelEn: 'Religion / Additional Philosophy', questionCount: 6 },
  { id: 'ayt-math', test: 'AYT', groupTr: 'Matematik', groupEn: 'Mathematics', labelTr: 'Matematik', labelEn: 'Mathematics', questionCount: 40 },
  { id: 'ayt-physics', test: 'AYT', groupTr: 'Fen Bilimleri', groupEn: 'Science', labelTr: 'Fizik', labelEn: 'Physics', questionCount: 14 },
  { id: 'ayt-chemistry', test: 'AYT', groupTr: 'Fen Bilimleri', groupEn: 'Science', labelTr: 'Kimya', labelEn: 'Chemistry', questionCount: 13 },
  { id: 'ayt-biology', test: 'AYT', groupTr: 'Fen Bilimleri', groupEn: 'Science', labelTr: 'Biyoloji', labelEn: 'Biology', questionCount: 13 },

  { id: 'ydt-english', test: 'YDT', groupTr: 'YDT', groupEn: 'YDT', labelTr: 'Yabancı Dil (İngilizce)', labelEn: 'Foreign Language (English)', questionCount: 80 },
]

export function calculateYksNet(answer: YksAnswerCount): number {
  return answer.correct - answer.incorrect / 4
}

export function getYksTestNet(exam: YksMockExam, test: YksTest): number {
  if (!exam.includedTests.includes(test)) return 0
  return YKS_SUBJECTS.filter((subject) => subject.test === test).reduce(
    (sum, subject) => sum + calculateYksNet(exam.results[subject.id] ?? { correct: 0, incorrect: 0 }),
    0,
  )
}

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function isYksTest(value: unknown): value is YksTest {
  return value === 'TYT' || value === 'AYT' || value === 'YDT'
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day, 12)
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day
}

function parseMockExam(value: unknown): YksMockExam | null {
  if (!value || typeof value !== 'object') return null
  const exam = value as Partial<YksMockExam>
  if (
    typeof exam.id !== 'string' ||
    !isDateKey(exam.date) ||
    typeof exam.name !== 'string' ||
    !Array.isArray(exam.includedTests) ||
    !exam.includedTests.every(isYksTest) ||
    !exam.results || typeof exam.results !== 'object' ||
    typeof exam.createdAt !== 'string'
  ) return null

  const results: Record<string, YksAnswerCount> = {}
  for (const subject of YKS_SUBJECTS) {
    const raw = (exam.results as Record<string, unknown>)[subject.id]
    if (!raw || typeof raw !== 'object') return null
    const counts = raw as Partial<YksAnswerCount>
    if (
      !Number.isInteger(counts.correct) || (counts.correct as number) < 0 ||
      !Number.isInteger(counts.incorrect) || (counts.incorrect as number) < 0 ||
      (counts.correct as number) + (counts.incorrect as number) > subject.questionCount
    ) return null
    results[subject.id] = { correct: counts.correct as number, incorrect: counts.incorrect as number }
  }

  return {
    id: exam.id,
    date: exam.date,
    name: exam.name,
    includedTests: [...new Set(exam.includedTests)],
    results,
    createdAt: exam.createdAt,
  }
}

export async function getYksMockExams(): Promise<YksMockExam[]> {
  const settings = await getSettings()
  return settings
    .filter((setting) => setting.key.startsWith(YKS_MOCK_EXAM_PREFIX) && typeof setting.value === 'string')
    .flatMap((setting) => {
      try {
        const parsed = parseMockExam(JSON.parse(setting.value as string))
        return parsed ? [parsed] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}

export async function saveYksMockExam(
  input: Omit<YksMockExam, 'id' | 'createdAt'>,
): Promise<YksMockExam> {
  if (!isDateKey(input.date)) throw new Error('Geçerli bir deneme tarihi girilmelidir.')
  if (input.includedTests.length === 0 || !input.includedTests.every(isYksTest)) {
    throw new Error('En az bir geçerli sınav oturumu seçilmelidir.')
  }
  const results: Record<string, YksAnswerCount> = {}
  for (const subject of YKS_SUBJECTS) {
    const answer = input.results[subject.id] ?? { correct: 0, incorrect: 0 }
    if (
      !Number.isInteger(answer.correct) || answer.correct < 0 ||
      !Number.isInteger(answer.incorrect) || answer.incorrect < 0 ||
      answer.correct + answer.incorrect > subject.questionCount
    ) {
      throw new Error(`${subject.labelTr}: doğru ve yanlış sayılarının toplamı ${subject.questionCount} soruyu aşamaz.`)
    }
    results[subject.id] = { correct: answer.correct, incorrect: answer.incorrect }
  }

  const exam: YksMockExam = {
    ...input,
    id: createId(),
    createdAt: new Date().toISOString(),
    includedTests: [...new Set(input.includedTests)],
    results,
  }
  await saveSetting(`${YKS_MOCK_EXAM_PREFIX}${exam.id}`, JSON.stringify(exam))
  return exam
}

export async function deleteYksMockExam(id: string): Promise<void> {
  await deleteSetting(`${YKS_MOCK_EXAM_PREFIX}${id}`)
}
