/** A resource itself (book, question bank, video series...). Central record
 * that can be assigned to multiple subjects. */
export interface Resource {
  id: string
  name: string
  publisher?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

/** Assignment of a resource to one subject, plus the completion state that is
 * tracked per subject (completing in one subject must not affect another). */
export interface CourseResource {
  id: string
  resourceId: string
  subjectId: string
  completed: boolean
  completedAt?: string
  createdAt: string
  updatedAt: string
}

export type ResourceDraft = Pick<Resource, 'name' | 'publisher' | 'notes'>
