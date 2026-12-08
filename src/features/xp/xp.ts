import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../supabase'

/** Level names; past the last, the number keeps climbing as a Legend. */
const LEVEL_NAMES = [
  'Explorer',
  'Builder',
  'Coder',
  'Maker',
  'Inventor',
  'Engineer',
  'Architect',
  'Innovator',
  'Master',
  'Legend',
]

/** XP needed to reach a level: 0, 100, 300, 600, 1000, … (each step +100). */
export const levelStart = (level: number) => 50 * level * (level - 1)

export type Level = {
  level: number
  name: string
  /** XP into this level, and the XP this level spans. */
  into: number
  span: number
  /** XP still needed for the next level. */
  toNext: number
}

export function levelFor(xp: number): Level {
  let level = 1
  while (xp >= levelStart(level + 1)) level += 1
  const start = levelStart(level)
  const span = levelStart(level + 1) - start
  return {
    level,
    name: LEVEL_NAMES[Math.min(level, LEVEL_NAMES.length) - 1] ?? 'Legend',
    into: xp - start,
    span,
    toNext: start + span - xp,
  }
}

/** How each kind of work earns XP (mirrors migration 20261208180000). */
export const XP_SOURCES = [
  { id: 'classes', label: 'Classes attended', each: '20 XP each' },
  { id: 'badges', label: 'Badges earned', each: '50 XP each' },
  { id: 'projects', label: 'Projects submitted', each: '30 XP each' },
  { id: 'lessons', label: 'Lessons finished', each: '10 XP each' },
  { id: 'quizzes', label: 'Quizzes passed', each: '25 XP each' },
  { id: 'exams', label: 'Exams marked', each: 'Up to 100 XP each' },
] as const

export type StudentXp = {
  total: number
  bySource: Record<string, { items: number; xp: number }>
}

/** A student's XP, or null before migration 20261208180000 is applied. */
export function useStudentXp(studentId: string | null | undefined) {
  return useQuery({
    queryKey: ['student-xp', studentId],
    enabled: Boolean(studentId),
    queryFn: async (): Promise<StudentXp | null> => {
      if (!studentId) return null
      const { data, error } = await supabase.rpc('student_xp', {
        p_student_id: studentId,
      })
      if (error) {
        if (error.code === 'PGRST202') return null
        throw error
      }
      const bySource: StudentXp['bySource'] = {}
      let total = 0
      for (const row of data) {
        bySource[row.source] = { items: row.items, xp: row.xp }
        total += row.xp
      }
      return { total, bySource }
    },
  })
}
