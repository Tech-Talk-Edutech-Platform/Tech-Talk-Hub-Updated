/**
 * Each tutor's colour on the calendars: the same tutor is the same colour on
 * the tutor calendar (/calendar) and in the sales booking area.
 */
const TUTOR_COLORS = [
  '#eab308',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#ee692c',
  '#f472b6',
] as const

export function tutorColor(id: string | null): string {
  return id
    ? TUTOR_COLORS[
        id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) %
          TUTOR_COLORS.length
      ]
    : TUTOR_COLORS[0]
}
