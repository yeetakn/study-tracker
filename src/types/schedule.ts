export interface ScheduleMeeting {
  id: string
  days: number[]
  startTime: string
  endTime: string
}

export interface ScheduleClass {
  id: string
  name: string
  teacher: string
  room: string
  color: string
  meetings: ScheduleMeeting[]
}

export interface WeeklySchedule {
  studentName: string
  title: string
  term: string
  startTime: string
  endTime: string
  use12Hour: boolean
  showWeekends: boolean
  classes: ScheduleClass[]
}
