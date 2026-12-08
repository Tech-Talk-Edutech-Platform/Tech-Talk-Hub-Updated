import type { Student } from '../../types/classroom'

/** The class this student is in, for "Copy class details". */
export type ClassCopyInfo = {
  title: string
  tutor: string
  /** ISO start time, or null for a class with no set time. */
  scheduledAt: string | null
  durationMinutes: number | null
  roomCode: string
}

/** "Mon, 8 Dec 2026, 4:00 pm EAT" in the given zone (the viewer's by default). */
function classTime(iso: string, timeZone?: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone,
      timeZoneName: 'short',
    }).format(new Date(iso))
  } catch {
    return new Date(iso).toLocaleString()
  }
}

/**
 * Everything a tutor pastes into Need help › Submit PTM / Doubt / Makeup class
 * to ask for a reschedule: who, which class, when (both clocks) and the room.
 * Contact details stay out.
 */
export function classCopyText(student: Student, info?: ClassCopyInfo) {
  const location = [student.city, student.country].filter(Boolean).join(', ')
  const when = info?.scheduledAt
  const zone =
    student.timeZone && student.timeZone !== 'UTC' ? student.timeZone : ''
  const name = student.grade
    ? `${student.name} (${student.grade})`
    : student.name
  return [
    `Student: ${name}`,
    student.studentId && `Student ID: ${student.studentId}`,
    info?.title && `Class: ${info.title}`,
    info?.tutor && `Tutor: ${info.tutor}`,
    when && `Scheduled: ${classTime(when)}`,
    when && zone && `Student’s time: ${classTime(when, zone)}`,
    info?.durationMinutes && `Length: ${info.durationMinutes} minutes`,
    zone && `Student time zone: ${zone.replaceAll('_', ' ')}`,
    location && `Location: ${location}`,
    student.language && `Language: ${student.language}`,
    student.specialRequirement &&
      `Special requirement: ${student.specialRequirement}`,
    info?.roomCode && `Room code: ${info.roomCode}`,
  ]
    .filter(Boolean)
    .join('\n')
}
