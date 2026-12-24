export type PlannerTaskKind = 'task' | 'event'

export interface DailyPlannerTask {
  id: string
  date: string
  title: string
  notes: string
  time: string
  /** Optional end time used when the task is mirrored to Google Calendar. */
  endTime?: string
  completed: boolean
  completedAt?: string
  /** Whether this task should be mirrored to Google Calendar (opt-in per task). */
  calendarSync?: boolean
  createdAt: string
  updatedAt: string
}

export interface DailyPlanner {
  tasks: DailyPlannerTask[]
}

export interface WeeklyPlannerTask {
  id: string
  day: number
  kind: PlannerTaskKind
  title: string
  notes: string
  time: string
  completed: boolean
  completedAt?: string
  createdAt: string
  updatedAt: string
}

export interface WeeklyPlanner {
  tasks: WeeklyPlannerTask[]
}
