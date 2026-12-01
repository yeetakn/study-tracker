import { getSettings, saveSetting } from '../db/database'
import type { StudyTopic } from '../types/study'

const TOPICS_SETTING_KEY = 'study.topics'

/** Topics are stored as an app setting so existing JSON backups include them automatically. */
export async function getStudyTopics(): Promise<StudyTopic[]> {
  const settings = await getSettings()
  const value = settings.find((setting) => setting.key === TOPICS_SETTING_KEY)?.value
  if (typeof value !== 'string' || value.length === 0) return []

  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []

    return parsed.filter((item): item is StudyTopic => {
      if (!item || typeof item !== 'object') return false
      const candidate = item as Partial<StudyTopic>
      return (
        typeof candidate.id === 'string' &&
        typeof candidate.subjectId === 'string' &&
        typeof candidate.name === 'string' &&
        typeof candidate.completed === 'boolean' &&
        typeof candidate.createdAt === 'string' &&
        typeof candidate.updatedAt === 'string'
      )
    })
  } catch {
    return []
  }
}

export async function saveStudyTopics(topics: StudyTopic[]): Promise<void> {
  await saveSetting(TOPICS_SETTING_KEY, JSON.stringify(topics))
}
