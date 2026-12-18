/**
 * Lesson locks, shared by the student's course page and the tutor's My
 * Students view so both always agree on which lessons are open.
 *
 * A phase's first lesson is always open. Any other lesson opens once the
 * lesson before it in the same phase is complete: the student passed its quiz
 * and handed in its homework, or the tutor pressed "Unlock Lesson" (which
 * marks it complete). A lesson that is itself complete stays open.
 */

interface OrderedLesson {
  id: string
  position?: number | null
}

/** Teaching order within a phase. */
export function byLessonPosition(a: OrderedLesson, b: OrderedLesson) {
  return (a.position || 0) - (b.position || 0)
}

/** Whether the lesson at `index` of a phase's lessons (in teaching order) is open. */
export function isLessonUnlocked(
  lessons: readonly OrderedLesson[],
  index: number,
  completedIds: ReadonlySet<string | null>,
): boolean {
  if (index <= 0) return true
  const lesson = lessons.at(index)
  const previous = lessons.at(index - 1)
  if (!lesson || !previous) return false
  return completedIds.has(lesson.id) || completedIds.has(previous.id)
}
